// Audio Router — background
// Keeps each tab's chosen output device + volume for as long as the tab is open,
// so the choice survives reloads and navigation within the tab.
const api = globalThis.browser ?? globalThis.chrome;
const store = api.storage.session ?? api.storage.local;
const key = (tabId) => `tab:${tabId}`;

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== 'audio-router-bg') return false;

  if (msg.type === 'getTabSettings' && sender.tab) {
    const k = key(sender.tab.id);
    store.get(k)
      .then((r) => sendResponse(r[k] ?? null))
      .catch(() => sendResponse(null));
    return true; // async response
  }
  return false;
});

// Forget a tab's setting when the tab closes.
api.tabs.onRemoved.addListener((tabId) => {
  store.remove(key(tabId)).catch(() => {});
});

// If we had to fall back to storage.local, clear stale tab entries on browser start
// (tab ids are not reused meaningfully across launches).
api.runtime.onStartup.addListener(async () => {
  if (store !== api.storage.local) return;
  const all = await store.get(null);
  const stale = Object.keys(all).filter((k) => k.startsWith('tab:'));
  if (stale.length) await store.remove(stale);
});

// Run page.js inside the page itself (MAIN world). This is Safari's supported way
// and isn't blocked by a site's Content-Security-Policy like an injected <script> tag.
async function registerPageScript() {
  if (!api.scripting || !api.scripting.registerContentScripts) return;
  try {
    const existing = await api.scripting.getRegisteredContentScripts({ ids: ['audio-router-page'] });
    if (existing && existing.length) return;
  } catch { /* older API: fall through */ }
  try {
    await api.scripting.registerContentScripts([{
      id: 'audio-router-page',
      js: ['page.js'],
      matches: ['<all_urls>'],
      runAt: 'document_start',
      allFrames: true,
      world: 'MAIN',
      persistAcrossSessions: true,
    }]);
  } catch (err) {
    console.warn('Audio Router: could not register page script', err);
  }
}
api.runtime.onInstalled.addListener(registerPageScript);
api.runtime.onStartup.addListener(registerPageScript);
registerPageScript();
