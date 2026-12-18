// Audio Router — page-world script
// Runs inside the page so it can reach every <audio>/<video> element (including ones
// created with `new Audio()` that never enter the DOM), route them to the chosen
// output device with setSinkId(), and apply a per-tab volume multiplier.
(() => {
  if (window.__audioRouterInstalled) return;
  window.__audioRouterInstalled = true;

  const TO_PAGE = 'audio-router:to-page';
  const TO_CONTENT = 'audio-router:to-content';
  const proto = HTMLMediaElement.prototype;
  const canSink = typeof proto.setSinkId === 'function';
  const volDesc = Object.getOwnPropertyDescriptor(proto, 'volume');

  const state = {
    label: '',        // device label chosen in the popup ('' = system default)
    deviceId: '',     // that device's id for THIS site ('' = system default)
    gain: 1,          // per-tab volume multiplier, 0..1
    muted: false,     // per-tab mute (independent of the site's own mute)
    status: 'ok',
    error: undefined,
    autoGrant: false, // ask for permission on next playback (sticky route after reload)
  };
  const media = new Set();
  const intended = new WeakMap(); // element -> volume the site itself asked for
  const contexts = new Set();     // AudioContexts (only if they support setSinkId)
  let granting = null;
  let lastActive = null;          // media element that most recently started playing
  let pausedByUs = new Set();     // what our pause button paused, so resume restarts it
  const effGain = () => (state.muted ? 0 : state.gain);

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const realVol = (el) => volDesc.get.call(el);
  const setRealVol = (el, v) => { try { volDesc.set.call(el, clamp(v)); } catch { /* ignore */ } };

  // The site keeps seeing (and setting) its own volume; we scale what actually plays.
  Object.defineProperty(proto, 'volume', {
    configurable: true,
    enumerable: volDesc.enumerable,
    get() { return intended.has(this) ? intended.get(this) : realVol(this); },
    set(v) {
      const n = Number(v);
      if (!(n >= 0 && n <= 1)) { volDesc.set.call(this, v); return; } // native error
      intended.set(this, n);
      track(this);
      setRealVol(this, n * effGain());
    },
  });

  function applySink(target) {
    if (!canSink || typeof target.setSinkId !== 'function') return;
    const current = typeof target.sinkId === 'string' ? target.sinkId : '';
    if (current === state.deviceId) return;
    target.setSinkId(state.deviceId).catch((err) => {
      state.status = 'error';
      state.error = String((err && err.message) || err);
    });
  }

  function apply(el) {
    const base = intended.has(el) ? intended.get(el) : realVol(el);
    setRealVol(el, base * effGain());
    applySink(el);
  }

  function track(el) {
    if (!(el instanceof HTMLMediaElement)) return;
    if (!media.has(el)) {
      media.add(el);
      if (!intended.has(el)) intended.set(el, realVol(el));
    }
    apply(el);
  }

  function applyAll() {
    for (const el of media) apply(el);
    for (const ctx of contexts) applySink(ctx);
  }

  function onPlay(el) {
    track(el);
    if (el instanceof HTMLMediaElement) lastActive = el;
    if (state.autoGrant && state.status === 'needs-permission' && !granting) {
      state.autoGrant = false;
      grant().catch(() => {});
    }
  }

  // Catch media that plays without being in the DOM.
  const origPlay = proto.play;
  proto.play = function (...args) {
    try { onPlay(this); } catch { /* ignore */ }
    return origPlay.apply(this, args);
  };
  document.addEventListener('play', (e) => onPlay(e.target), true);

  // Catch media elements in the DOM.
  const scan = (root) => {
    if (root && root.querySelectorAll) root.querySelectorAll('audio, video').forEach(track);
  };
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node instanceof HTMLMediaElement) track(node);
        else if (node.firstElementChild) scan(node);
      }
    }
  }).observe(document, { childList: true, subtree: true });
  scan(document);

  // Web Audio (best effort): route new AudioContexts too, where the browser supports it.
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const Orig = window[name];
    if (!Orig || typeof Orig.prototype.setSinkId !== 'function') continue;
    const Wrapped = class extends Orig {
      constructor(...args) {
        super(...args);
        contexts.add(this);
        if (state.deviceId) applySink(this);
      }
    };
    Object.defineProperty(Wrapped, 'name', { value: Orig.name });
    window[name] = Wrapped;
  }

  // Safari may only list speakers while the mic is open, so remember what we saw then.
  let cachedOutputs = [];

  async function rawOutputs() {
    const md = navigator.mediaDevices;
    if (!md || !md.enumerateDevices) return [];
    const all = await md.enumerateDevices();
    return all
      .filter((d) => d.kind === 'audiooutput'
        && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d) => ({ deviceId: d.deviceId, label: d.label }));
  }

  async function outputs() {
    const live = await rawOutputs();
    if (live.some((o) => o.label)) { cachedOutputs = live; return live; }
    return cachedOutputs.length ? cachedOutputs : live;
  }

  // Map the chosen label to this site's device id (ids differ per site).
  async function resolve() {
    state.error = undefined;
    if (!state.label) {
      state.deviceId = '';
      state.status = 'ok';
      applyAll();
      return;
    }
    if (!canSink) { state.status = 'unsupported'; return; }
    const outs = await outputs();
    const hit = outs.find((o) => o.label === state.label);
    if (hit) {
      state.deviceId = hit.deviceId;
      state.status = 'ok';
    } else {
      const hasLabels = outs.some((o) => o.label);
      state.status = hasLabels ? 'not-found' : 'needs-permission';
      if (!hasLabels) state.autoGrant = true;
      state.deviceId = ''; // fall back to system default until it can be resolved
    }
    applyAll();
  }

  async function info() {
    const outs = await outputs();
    const labels = outs.map((o) => o.label).filter(Boolean);
    return {
      supported: canSink,
      hasLabels: labels.length > 0,
      devices: [...new Set(labels)],
      label: state.label,
      gain: state.gain,
      muted: state.muted,
      playing: [...media].some((m) => !m.paused && !m.ended),
      hasMedia: media.size > 0,
      status: state.status,
      error: state.error,
      mediaCount: media.size,
      rawCount: outs.length,
    };
  }

  // One mic request just to unlock device names/ids; the mic is closed immediately.
  function grant() {
    if (granting) return granting;
    granting = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        try {
          const live = await rawOutputs();
          if (live.some((o) => o.label)) cachedOutputs = live;
        } finally {
          stream.getTracks().forEach((t) => t.stop());
        }
      } finally {
        granting = null;
      }
      await resolve();
      return info();
    })();
    return granting;
  }

  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', () => {
      if (state.label) resolve().catch(() => {});
    });
  }

  function control(p = {}) {
    const list = [...media];
    const playing = list.filter((m) => !m.paused && !m.ended);
    switch (p.action) {
      case 'toggle':
        if (playing.length) {
          pausedByUs = new Set(playing);
          playing.forEach((m) => m.pause());
        } else {
          const targets = pausedByUs.size ? [...pausedByUs] : (lastActive ? [lastActive] : []);
          pausedByUs = new Set();
          targets.forEach((m) => { const r = m.play(); if (r && r.catch) r.catch(() => {}); });
        }
        break;
      case 'seek': {
        const target = playing[0] || lastActive;
        if (target) {
          try { target.currentTime = Math.max(0, target.currentTime + Number(p.delta || 0)); } catch { /* live stream */ }
        }
        break;
      }
      case 'mute':
        state.muted = !!p.muted;
        applyAll();
        break;
      default:
        break;
    }
  }

  const handlers = {
    listDevices: () => info(),
    async control(p) {
      control(p);
      await new Promise((r) => setTimeout(r, 120)); // let play/pause settle
      return info();
    },
    async grant() {
      try {
        return await grant();
      } catch (err) {
        return { ...(await info()), status: 'denied', error: String((err && err.message) || err) };
      }
    },
    async setRoute(p = {}) {
      if (typeof p.gain === 'number') state.gain = clamp(p.gain);
      if (typeof p.muted === 'boolean') state.muted = p.muted;
      if ('label' in p) state.label = p.label || '';
      await resolve();
      applyAll();
      return info();
    },
  };

  const reply = (id, res) => document.dispatchEvent(new CustomEvent(TO_CONTENT, {
    detail: JSON.stringify({ id, res }),
  }));

  document.addEventListener(TO_PAGE, async (event) => {
    let msg;
    try { msg = JSON.parse(event.detail); } catch { return; }
    if (msg && msg.type === 'ping') { announce(); return; }
    if (!msg || !handlers[msg.type]) return;
    let res;
    try { res = await handlers[msg.type](msg.payload); } catch (err) {
      res = { status: 'error', error: String((err && err.message) || err) };
    }
    reply(msg.id, res);
  });

  function announce() {
    document.dispatchEvent(new CustomEvent(TO_CONTENT, {
      detail: JSON.stringify({ type: 'ready' }),
    }));
  }
  announce();
})();
