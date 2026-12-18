// Audio Router — popup
const api = globalThis.browser ?? globalThis.chrome;
const store = api.storage.session ?? api.storage.local;
const key = (tabId) => `tab:${tabId}`;
const DEFAULTS = { label: '', gain: 1, muted: false };
const SEEK = 10; // seconds for ⏪ / ⏩
const $ = (id) => document.getElementById(id);

let devices = [];      // device labels, e.g. "MacBook Pro Speakers", "Echo Dot-4XY"
let currentTab = null;
const cache = new Map();

// ---------- storage ----------
async function getSettings(tabId) {
  if (cache.has(tabId)) return cache.get(tabId);
  const r = await store.get(key(tabId));
  const s = { ...DEFAULTS, ...(r[key(tabId)] || {}) };
  cache.set(tabId, s);
  return s;
}

async function saveSettings(tabId, s) {
  cache.set(tabId, s);
  await store.set({ [key(tabId)]: { label: s.label, gain: s.gain, muted: s.muted } });
}

// ---------- messaging ----------
async function send(tabId, type, payload, topOnly = false, timeoutMs = 0) {
  const call = (async () => {
    try {
      const r = await api.tabs.sendMessage(tabId, { target: 'audio-router', type, payload, topOnly });
      return r ?? { status: 'no-content-script' };
    } catch (err) {
      return { status: 'no-content-script', error: String((err && err.message) || err) };
    }
  })();
  if (!timeoutMs) return call;
  return Promise.race([call, new Promise((r) => setTimeout(() => r({ status: 'timeout' }), timeoutMs))]);
}

// ---------- helpers ----------
function statusText(r, label) {
  switch (r && r.status) {
    case 'ok': return label ? `Playing on ${label}` : 'Using the system default output';
    case 'needs-permission': return 'Allow device access on this site to use this device.';
    case 'not-found': return 'That device isn’t available. Is it connected?';
    case 'unsupported': return 'This Safari can’t choose output devices (needs Safari 18.4 or later).';
    case 'denied': return 'Permission denied. Change it in Safari ▸ Settings ▸ Websites ▸ Microphone.';
    case 'blocked': return 'This site blocked the extension’s script.';
    case 'no-content-script': return 'Can’t control this page. Reload it, or allow Audio Router on this site.';
    case 'error': return `Error: ${r.error || 'unknown'}`;
    default: return '';
  }
}

function setStatus(el, r, label) {
  el.textContent = statusText(r, label);
  el.classList.toggle('warn', !!r && r.status !== 'ok');
}

function fillSelect(select, label) {
  select.textContent = '';
  const add = (value, text) => {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = text;
    select.appendChild(o);
  };
  add('', 'System default');
  for (const d of devices) add(d, d);
  if (label && !devices.includes(label)) add(label, `${label} (not available)`);
  select.value = label || '';
}

async function loadDevices(info) {
  const saved = (await api.storage.local.get('knownDevices')).knownDevices || [];
  if (info && info.hasLabels && info.devices && info.devices.length) {
    devices = info.devices;
    await api.storage.local.set({ knownDevices: devices });
  } else {
    devices = saved;
  }
}

async function applyRoute(tabId, s) {
  await saveSettings(tabId, s);
  return send(tabId, 'setRoute', { label: s.label, gain: s.gain, muted: s.muted });
}

// Playback buttons: toggle / back / fwd / mute.
async function runControl(tabId, action, s) {
  if (action === 'mute') {
    s.muted = !s.muted;
    await saveSettings(tabId, s);
    return send(tabId, 'control', { action: 'mute', muted: s.muted });
  }
  if (action === 'back') return send(tabId, 'control', { action: 'seek', delta: -SEEK });
  if (action === 'fwd') return send(tabId, 'control', { action: 'seek', delta: SEEK });
  return send(tabId, 'control', { action: 'toggle' });
}

// Make a set of ⏪ ⏯ ⏩ 🔈 buttons reflect a tab's state.
function paintButtons(buttons, info, s) {
  const reachable = info && !['no-content-script', 'blocked', 'timeout'].includes(info.status);
  for (const b of buttons) {
    const a = b.dataset.action;
    b.disabled = !reachable || (a !== 'mute' && !info.hasMedia);
    if (a === 'toggle') b.textContent = info && info.playing ? '⏸' : '▶';
    if (a === 'mute') {
      b.textContent = s.muted ? '🔇' : '🔈';
      b.classList.toggle('on', !!s.muted);
      b.title = s.muted ? 'Unmute this tab' : 'Mute this tab';
    }
  }
}

function makeButtons(className) {
  const wrap = document.createElement('div');
  wrap.className = className;
  const spec = [
    ['back', '⏪', `Back ${SEEK} seconds`],
    ['toggle', '▶', 'Pause / resume'],
    ['fwd', '⏩', `Forward ${SEEK} seconds`],
    ['mute', '🔈', 'Mute this tab'],
  ];
  for (const [action, text, title] of spec) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ctl';
    b.dataset.action = action;
    b.textContent = text;
    b.title = title;
    wrap.appendChild(b);
  }
  return wrap;
}

// ---------- current tab ----------
async function renderCurrent() {
  [currentTab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!currentTab) return;
  const s = await getSettings(currentTab.id);
  $('cur-title').textContent = currentTab.title || currentTab.url || 'Current tab';

  const info = await send(currentTab.id, 'listDevices', null, true);
  await loadDevices(info);

  fillSelect($('cur-device'), s.label);
  const pct = Math.round(s.gain * 100);
  $('cur-gain').value = pct;
  $('cur-gain-val').textContent = `${pct}%`;

  const reachable = info.status !== 'no-content-script' && info.status !== 'blocked';
  const supported = info.supported !== false;
  $('cur-device').disabled = !reachable || !supported;
  $('cur-gain').disabled = !reachable;
  paintButtons($('cur-controls').querySelectorAll('.ctl'), info, s);

  const needGrant = reachable && supported && !info.hasLabels;
  $('grant').hidden = !needGrant;
  $('grant-hint').hidden = !needGrant;

  let shown = info;
  if (reachable && !supported) shown = { status: 'unsupported' };
  else if (reachable && !s.label && info.status === 'ok') shown = { status: 'ok' };
  setStatus($('cur-status'), shown, s.label);
  if (reachable && supported && !devices.length) {
    $('cur-status').textContent += ` (Safari listed ${info.rawCount ?? 0} output device(s), names hidden: ${!info.hasLabels})`;
  }
}

// ---------- all tabs ----------
const isInternal = (url) => /^(about|favorites|bookmarks|history|safari-web-extension|webkit|file):/i.test(url || '');

async function renderList() {
  const list = $('tab-list');
  // Tabs without site access have no url/title; keep them so they're still listed.
  const tabs = (await api.tabs.query({})).filter((t) => !isInternal(t.url));
  list.textContent = '';
  if (!tabs.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'No web tabs open.';
    list.appendChild(li);
    return;
  }

  const rows = await Promise.all(tabs.map(async (t) => ({
    tab: t,
    s: await getSettings(t.id),
    info: await send(t.id, 'listDevices', null, true, 1500),
  })));
  const score = ({ s, info }) => (info.playing ? 4 : 0) + (s.label ? 2 : 0) + (s.muted || s.gain !== 1 ? 1 : 0);
  rows.sort((a, b) => score(b) - score(a)
    || a.tab.windowId - b.tab.windowId || a.tab.index - b.tab.index);

  for (const { tab, s, info: firstInfo } of rows) {
    let info = firstInfo;
    const li = document.createElement('li');
    if (currentTab && tab.id === currentTab.id) li.className = 'is-current';
    const noAccess = !tab.url && !tab.title;

    const title = document.createElement('button');
    title.className = 'row-title';
    title.type = 'button';
    title.textContent = (info.playing ? '♪ ' : '') + (tab.title || tab.url || 'Tab (no site access)');
    title.title = 'Go to this tab';
    title.addEventListener('click', async () => {
      await api.tabs.update(tab.id, { active: true });
      try { await api.windows.update(tab.windowId, { focused: true }); } catch { /* ignore */ }
      window.close();
    });

    const controls = document.createElement('div');
    controls.className = 'row-controls';
    const select = document.createElement('select');
    fillSelect(select, s.label);
    const range = document.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.value = String(Math.round(s.gain * 100));
    const out = document.createElement('output');
    out.textContent = `${range.value}%`;
    controls.append(select, range, out);

    const buttons = makeButtons('row-buttons');
    const btnList = buttons.querySelectorAll('.ctl');
    paintButtons(btnList, info, s);

    const status = document.createElement('div');
    status.className = 'row-status';
    const note = document.createElement('div');
    note.className = 'row-note';
    if (noAccess) note.textContent = 'Allow Audio Router on this site (Safari ▸ Settings ▸ Extensions ▸ Edit Websites), then reload it.';
    else if (['no-content-script', 'blocked', 'timeout'].includes(info.status)) note.textContent = 'Reload this tab to control it.';

    const after = async (r) => {
      if (r && r.status && 'playing' in r) info = r;
      paintButtons(btnList, info, s);
      status.textContent = r && r.status && r.status !== 'ok' ? statusText(r, s.label) : '';
      title.textContent = (info.playing ? '♪ ' : '') + (tab.title || tab.url || 'Tab (no site access)');
      if (currentTab && tab.id === currentTab.id) await renderCurrent();
    };
    select.addEventListener('change', async () => {
      s.label = select.value;
      after(await applyRoute(tab.id, s));
    });
    range.addEventListener('input', () => {
      out.textContent = `${range.value}%`;
      s.gain = Number(range.value) / 100;
      applyRoute(tab.id, s);
    });
    range.addEventListener('change', async () => after(await applyRoute(tab.id, s)));
    btnList.forEach((b) => b.addEventListener('click', async () => {
      after(await runControl(tab.id, b.dataset.action, s));
    }));

    li.append(title, controls, buttons, status, note);
    list.appendChild(li);
  }
}

// ---------- wire up current-tab controls ----------
$('cur-device').addEventListener('change', async (e) => {
  const s = await getSettings(currentTab.id);
  s.label = e.target.value;
  const r = await applyRoute(currentTab.id, s);
  setStatus($('cur-status'), r, s.label);
  if (r && r.status === 'needs-permission') {
    $('grant').hidden = false;
    $('grant-hint').hidden = false;
  }
  renderList();
});

$('cur-gain').addEventListener('input', async (e) => {
  const v = Number(e.target.value);
  $('cur-gain-val').textContent = `${v}%`;
  const s = await getSettings(currentTab.id);
  s.gain = v / 100;
  applyRoute(currentTab.id, s);
});
$('cur-gain').addEventListener('change', () => renderList());

$('cur-controls').querySelectorAll('.ctl').forEach((b) => b.addEventListener('click', async () => {
  const s = await getSettings(currentTab.id);
  const r = await runControl(currentTab.id, b.dataset.action, s);
  paintButtons($('cur-controls').querySelectorAll('.ctl'), r, s);
  renderList();
}));

$('grant').addEventListener('click', async () => {
  $('cur-status').textContent = 'Waiting for permission in the page…';
  $('cur-status').classList.remove('warn');
  const r = await send(currentTab.id, 'grant', null, true);
  await renderCurrent();
  if (r && r.status === 'denied') setStatus($('cur-status'), r, '');
  renderList();
});

(async () => {
  await renderCurrent();
  await renderList();
})();
