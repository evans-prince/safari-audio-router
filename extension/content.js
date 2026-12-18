// Audio Router — content script (isolated world)
// Injects page.js into the page so it can hook the page's own media elements,
// and relays messages between the popup/background and page.js.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const TO_PAGE = 'audio-router:to-page';
  const TO_CONTENT = 'audio-router:to-content';
  const isTop = window === window.top;

  let markReady;
  const ready = new Promise((resolve) => { markReady = resolve; });
  const pending = new Map();
  let seq = 0;

  document.addEventListener(TO_CONTENT, (event) => {
    let msg;
    try { msg = JSON.parse(event.detail); } catch { return; }
    if (!msg) return;
    if (msg.type === 'ready') { markReady(); return; }
    const resolve = pending.get(msg.id);
    if (resolve) { pending.delete(msg.id); resolve(msg.res); }
  });

  const ping = () => document.dispatchEvent(new CustomEvent(TO_PAGE, {
    detail: JSON.stringify({ type: 'ping' }),
  }));

  // page.js normally runs via scripting.registerContentScripts (MAIN world).
  // Ask it to announce itself; if it doesn't answer soon, inject it as a fallback.
  ping();
  let found = false;
  ready.then(() => { found = true; });
  setTimeout(() => {
    if (found) return;
    try {
      const s = document.createElement('script');
      s.src = api.runtime.getURL('page.js');
      s.onload = () => { s.remove(); ping(); };
      (document.head || document.documentElement).appendChild(s);
    } catch { /* ignore */ }
  }, 300);
  document.addEventListener('DOMContentLoaded', ping, { once: true });

  function callPage(type, payload, timeoutMs = 5000) {
    const call = ready.then(() => new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      document.dispatchEvent(new CustomEvent(TO_PAGE, {
        detail: JSON.stringify({ id, type, payload }),
      }));
    }));
    const timeout = new Promise((resolve) => setTimeout(() => resolve({
      status: 'blocked',
      error: 'The page script did not respond (the site may block extension scripts).',
    }), timeoutMs));
    return Promise.race([call, timeout]);
  }

  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.target !== 'audio-router') return false;
    if (msg.topOnly && !isTop) return false;
    const timeout = msg.type === 'grant' ? 120000 : 5000;
    callPage(msg.type, msg.payload, timeout).then(sendResponse);
    return true; // async response
  });

  // Re-apply this tab's saved route after a reload / navigation.
  (async () => {
    try {
      const saved = await api.runtime.sendMessage({ target: 'audio-router-bg', type: 'getTabSettings' });
      if (saved && (saved.label || saved.muted || (typeof saved.gain === 'number' && saved.gain !== 1))) {
        await callPage('setRoute', saved);
      }
    } catch { /* extension context gone, ignore */ }
  })();
})();
