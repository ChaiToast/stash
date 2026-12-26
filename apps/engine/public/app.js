/* STASH, on phones and computers. No framework, no build. */

import { KINDS, inkOn, labelSvg } from './labels.js';

const $ = (id) => document.getElementById(id);
const PAGE = 40;
const view = { kind: 'ALL', q: '', status: 'ACTIVE', offset: 0 };
let session = { phone: false, connected: true };
let stats = null;
let plan = null;
let offline = false;
let request = 0;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'kind') n.innerHTML = labelSvg(v, props.used); // static drawings only, see labels.js
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return n;
}
const label = (kind, used) => el('i', { kind, used }).firstChild;
const kindOf = (p) => KINDS[p.category] || KINDS.PENDING;
const webLink = (url) => (/^https?:\/\//i.test(url || '') ? url : null);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

class Unreachable extends Error {}

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    setOffline(true);
    throw new Unreachable(session.phone ? 'Your computer is not answering. Check that it is awake and on the same Wi-Fi.' : 'STASH is not running on this computer.');
  }
  setOffline(res.headers.get('x-stash-copy') === '1');
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && session.phone) { showPair(); throw new Error('This phone is not connected.'); }
  if (!res.ok || data.ok === false) throw new Error(data.error || `STASH answered ${res.status}.`);
  return data;
}

function setOffline(on) {
  offline = on;
  renderNotice();
}

const SOURCES = [['instagram', 'Instagram'], ['x', 'X']];

function renderNotice() {
  const waiting = outbox().length;
  const parts = [];
  if (offline) parts.push(session.phone ? 'Your computer is not answering, so this may be out of date.' : 'STASH is not running on this computer.');
  if (waiting) parts.push(`${plural(waiting, 'save')} waiting on this phone.`);
  for (const [id, name] of SOURCES) {
    const s = stats?.sync?.[id];
    if (s?.on && s.status === 'signed-out') parts.push(`${name} is signed out in Chrome${session.phone ? ' on your computer' : ''}, so new saves aren't coming in.`);
  }
  $('notice').textContent = parts.join(' ');
  $('notice').hidden = !parts.length;
}

function keepFocus(draw) {
  const key = document.activeElement?.dataset?.key;
  draw();
  if (key) document.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
}

let toastTimer;
function toast(text, action, run) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(el('span', {}, text), action ? el('button', { type: 'button', onclick: () => { $('toast').hidden = true; run(); } }, action) : '');
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

const attempt = (fn) => async (...args) => { try { return await fn(...args); } catch (err) { toast(err.message); return null; } };

// ---------------------------------------------------------------------------
// This week
// ---------------------------------------------------------------------------

function match(used) {
  const n = el('i');
  n.innerHTML = `<svg viewBox="0 0 18 52" aria-hidden="true">${used
    ? '<path fill="#8c7364" d="M7 24h4v28H7z"/><path fill="#1d1614" d="M6 11c0-6 6-6 6 0l-1 14H7z"/><path class="flame" fill="#ffc31f" stroke="#c91f2c" stroke-width="2" d="M9 -5c7 7 7 15 0 15S2 2 9 -5z"/>'
    : '<path fill="#e0b27a" d="M7 14h4v38H7z"/><ellipse fill="#c91f2c" cx="9" cy="9" rx="5" ry="8"/>'}</svg>`;
  return n.firstChild;
}

function renderWeek(struckId) {
  const actions = plan?.actions || [];
  $('matches').replaceChildren(...actions.map((a, i) => el('button', {
    type: 'button', 'data-key': `m${i}`, 'aria-label': `Save ${i + 1} of ${actions.length}${a.done ? ', used' : ''}`, onclick: () => showBox(i),
  }, match(a.done))));

  if (!actions.length) {
    const sorting = stats?.pending > 0;
    $('deck').replaceChildren(el('div', { class: 'empty' },
      el('h3', {}, sorting ? 'Sorting your saves' : stats?.total ? 'Nothing to bring back yet' : 'Nothing saved yet'),
      el('p', {}, sorting ? 'Your first three will be here once they are sorted. Allow about four seconds for each save.'
        : stats?.total ? 'None of your saves has a clear next step yet. Save a recipe, a job or a tool you want to try.'
          : 'Save one thing you want to use this week. A recipe is a good start.'),
      el('button', { class: 'primary', type: 'button', onclick: () => openSave() }, 'Save something')));
    return;
  }

  const at = Math.round($('deck').scrollLeft / Math.max(1, $('deck').clientWidth));
  $('deck').replaceChildren(...actions.map((a) => box(a, a.id === struckId)));
  $('deck').scrollLeft = at * ($('deck').clientWidth);
  markBox();
}

function box(a, now) {
  const post = a.post || {};
  const kind = KINDS[post.category] ? post.category : 'UNCATEGORIZED';
  const step = post.data?.next_step;
  const why = step ? (a.why || '').replace(/^Start here: .*?\.\s(?=(Saved|You saved|One of) )/s, '') : a.why;
  return el('article', { class: `box${a.done ? ' struck' : ''}${now ? ' now' : ''}` },
    el('div', { class: 'sleeve', style: `background:${KINDS[kind].ground};color:${inkOn(kind)}` },
      label(kind, a.done), el('div', {}, el('h2', {}, post.title || a.text), el('p', {}, KINDS[kind].one))),
    el('div', { class: 'tray' },
      step ? el('h3', {}, 'Start here') : null,
      step ? el('p', { class: 'step' }, step) : null,
      why ? el('p', { class: 'why' }, why) : null,
      webLink(post.url) ? el('a', { class: 'open', 'data-key': `o${a.id}`, href: post.url, target: '_blank', rel: 'noopener noreferrer' }, `Open on ${post.site || 'the web'}`) : null),
    el('button', { class: 'striker', type: 'button', 'data-key': `s${a.id}`, 'aria-pressed': String(Boolean(a.done)), onclick: () => strike(a) },
      match(a.done), el('span', {}, a.done ? 'Used' : 'I used this')));
}

const strike = attempt(async (a) => {
  await api(`/api/actions/${a.id}/toggle`, {});
  plan = await api('/api/plan');
  renderWeek(a.done ? null : a.id);
  const again = plan.actions.findIndex((x) => x.id === a.id);
  $('deck').querySelectorAll('.striker')[again]?.focus({ preventScroll: true });
  $('said').textContent = a.done ? 'Not used yet.' : 'Marked as used.'; // the match shows it; this says it
  await loadLibrary();
});

function showBox(i) {
  $('deck').children[i]?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest', inline: 'center' });
}
function markBox() {
  const i = Math.round($('deck').scrollLeft / Math.max(1, $('deck').clientWidth));
  [...$('matches').children].forEach((b, n) => b.setAttribute('aria-current', String(n === i)));
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

function renderKinds() {
  const pick = (kind, text, count) => el('button', { type: 'button', 'data-key': `k${kind}`, 'aria-pressed': String(view.kind === kind), onclick: () => { view.kind = kind; renderKinds(); attempt(loadLibrary)(); } },
    kind === 'ALL' ? null : label(kind), text, el('b', {}, String(count)));
  const left = $('kinds').scrollLeft;
  $('kinds').replaceChildren(pick('ALL', 'All', stats?.total || 0),
    ...(stats?.categories || []).filter((c) => KINDS[c.category]).map((c) => pick(c.category, KINDS[c.category].name, c.count)),
    ...(stats?.pending ? [pick('PENDING', KINDS.PENDING.name, stats.pending)] : []));
  $('kinds').scrollLeft = left;
}

function row(p) {
  const waiting = p.category === 'PENDING';
  const title = (waiting ? p.caption?.split('\n')[0]?.slice(0, 90) : p.title) || p.site || 'Untitled save';
  return el('li', {},
    el('button', { type: 'button', 'data-key': `p${p.id}`, onclick: () => openDetail(p) }, label(waiting ? 'PENDING' : p.category, p.status === 'done'),
      el('div', {}, el('strong', {}, title),
        waiting ? el('span', {}, 'Being sorted') : (p.data?.next_step || p.summary) ? el('span', {}, p.data?.next_step || p.summary) : null,
        el('small', {}, [p.site, p.status === 'done' && 'used', p.status === 'archived' && 'put away'].filter(Boolean).join(', ')))));
}

async function loadLibrary(add = false) {
  const mine = ++request;
  view.offset = add ? view.offset + PAGE : 0;
  if (!add && !$('list').children.length) $('list').replaceChildren(...[1, 2, 3, 4].map(() => el('li', { class: 'wait', 'aria-hidden': 'true' })));
  let data;
  try {
    data = await api(`/api/posts?${new URLSearchParams({ category: view.kind, q: view.q, status: view.status, limit: PAGE, offset: view.offset })}`);
  } catch (err) {
    if (mine === request && $('list').querySelector('.wait')) $('list').replaceChildren(el('li', { class: 'empty' }, el('h3', {}, 'Your library did not load'), el('p', {}, err.message), el('button', { class: 'quiet', type: 'button', onclick: () => attempt(refresh)() }, 'Try again')));
    throw err;
  }
  if (mine !== request) return;
  const rows = data.items.map(row);
  if (add) $('list').append(...rows);
  else keepFocus(() => $('list').replaceChildren(...(rows.length ? rows : [el('li', { class: 'empty' },
    el('h3', {}, view.q ? `Nothing matches “${view.q}”` : 'Nothing here yet'),
    el('p', {}, view.q ? 'Try one word, such as an ingredient, a company or a tool.' : 'Saves of this kind will show up here.'))])));
  $('more').hidden = view.offset + data.items.length >= data.total;
}

function openDetail(p) {
  const kind = KINDS[p.category] ? p.category : 'UNCATEGORIZED';
  const set = (body, text, undo) => attempt(async () => {
    await api(`/api/posts/${p.id}`, body);
    $('detail').close();
    await refresh();
    toast(text, undo && 'Undo', undo && attempt(async () => { await api(`/api/posts/${p.id}`, undo); await refresh(); }));
  });
  const move = el('select', { id: 'move' }, ...Object.entries(KINDS).filter(([k]) => k !== 'PENDING').map(([k, v]) => el('option', { value: k, selected: k === p.category }, v.name)));
  move.addEventListener('change', () => set({ category: move.value }, `Moved to ${KINDS[move.value].name}.`, KINDS[p.category] && p.category !== 'PENDING' ? { category: p.category } : null)());

  $('detail-body').replaceChildren(
    el('div', { class: 'd-label', style: `background:${kindOf(p).ground};color:${inkOn(kind)}` }, label(kind, p.status === 'done'),
      el('div', {}, el('h2', { id: 'detail-h' }, p.title || p.site || 'Untitled save'), el('p', {}, kindOf(p).one)),
      closeButton()),
    el('div', { class: 'd-body' },
      p.data?.next_step ? el('div', {}, el('h3', {}, 'Start here'), el('p', { class: 'step' }, p.data.next_step)) : null,
      p.summary && p.data?.by !== 'words' ? el('p', {}, p.summary) : null,
      p.caption ? el('div', {}, el('h3', {}, 'What you saved'), el('p', { class: 'd-text', tabindex: '0' }, p.caption)) : null,
      el('div', { class: 'd-acts' },
        webLink(p.url) ? el('a', { class: 'primary', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, `Open on ${p.site || 'the web'}`) : null,
        el('button', { class: 'quiet', type: 'button', onclick: p.status === 'done' ? set({ status: 'new' }, 'Back in your library.') : set({ status: 'done' }, 'Marked as used.', { status: 'new' }) }, p.status === 'done' ? 'Not used yet' : 'I used this'),
        el('button', { class: 'quiet', type: 'button', onclick: p.status === 'archived' ? set({ status: 'new' }, 'Back in your library.') : set({ status: 'archived' }, 'Put away.', { status: p.status }) }, p.status === 'archived' ? 'Bring back' : 'Put away')),
      p.category === 'PENDING' ? null : el('label', { for: 'move' }, 'In the wrong place? Move it to'), p.category === 'PENDING' ? null : move));
  $('detail').showModal();
}

function closeButton() {
  const b = el('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: (e) => e.target.closest('dialog').close() });
  b.innerHTML = '<svg><use href="#i-close"/></svg>';
  return b;
}

// ---------------------------------------------------------------------------
// Saving. If the computer is asleep, the save waits here and is sent later.
// ---------------------------------------------------------------------------

function outbox(next) {
  if (next) localStorage.setItem('stash-outbox', JSON.stringify(next));
  try { return JSON.parse(localStorage.getItem('stash-outbox')) || []; } catch { return []; }
}

async function save(item) {
  try {
    const out = await api('/api/save', item);
    toast(out.inserted ? 'Saved. It will be sorted in a few seconds.' : 'You already have this one.');
    await refresh();
    return true;
  } catch (err) {
    if (!(err instanceof Unreachable)) throw err;
    outbox([...outbox(), item]);
    renderNotice();
    toast('Saved on this phone. It will move to your computer when it answers.');
    return true;
  }
}

let sending = false;
async function sendOutbox() {
  if (sending || !outbox().length) return;
  sending = true;
  try {
    while (outbox().length) {
      const [first] = outbox();
      try { await api('/api/save', first); } catch (err) {
        if (err instanceof Unreachable || !session.connected) break;
        toast(`One save could not be kept: ${err.message}`);
      }
      outbox(outbox().slice(1));
    }
  } finally { sending = false; renderNotice(); }
}

function openSave(text = '') {
  $('save-text').value = text;
  $('save-note').value = '';
  $('save-error').textContent = '';
  $('save-dialog').showModal();
  $('save-text').focus();
}

$('save-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('save-text').value.trim();
  if (!/https?:\/\/\S/i.test(text)) {
    $('save-error').textContent = 'Paste a full link, starting with https://';
    $('save-text').focus();
    return;
  }
  $('save-go').disabled = true;
  try {
    await save({ text, note: $('save-note').value.trim() });
    $('save-dialog').close();
  } catch (err) { $('save-error').textContent = err.message; } finally { $('save-go').disabled = false; }
});

/** A share from Android arrives as a page address, put there by sw.js. */
async function takeShared() {
  if (!location.hash.startsWith('#share=')) return;
  let item = {};
  try { item = JSON.parse(decodeURIComponent(location.hash.slice(7))); } catch { /* damaged link */ }
  history.replaceState(null, '', '#week');
  const text = [item.url, item.text].filter(Boolean).join(' ');
  if (/https?:\/\/\S/i.test(text)) await attempt(save)({ text, title: item.title || '' });
  else openSave(text);
}

// ---------------------------------------------------------------------------
// Connecting this phone
// ---------------------------------------------------------------------------

function showPair() {
  session.connected = false;
  $('app').hidden = true;
  $('top').hidden = true;
  $('view-pair').hidden = false;
  if ('caches' in window) caches.delete('stash-copy').catch(() => {}); // a disconnected phone keeps nothing
  $('pair-art').replaceChildren(...['RECIPE', 'HOOK', 'JOB', 'REPO'].map((k) => label(k)));
}

async function connect(code) {
  const ua = navigator.userAgent;
  $('pair-error').textContent = '';
  try {
    await api('/api/pair', { code, name: /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : 'Phone' });
    session.connected = true;
    $('view-pair').hidden = true;
    await start();
    if (!matchMedia('(display-mode: standalone)').matches) toast('Connected. Add this page to your home screen to keep it close.');
  } catch (err) { $('pair-error').textContent = err.message; }
}

$('pair-form').addEventListener('submit', (e) => { e.preventDefault(); connect($('pair-code').value); });

// ---------------------------------------------------------------------------
// Phone and settings: only on the computer
// ---------------------------------------------------------------------------

let code = null;
let phoneTimer;

async function renderSetup() {
  const [p, s] = await Promise.all([api('/api/phone'), api('/api/stats')]);
  const change = (body) => attempt(async () => { code = null; await api('/api/phone', body); await renderSetup(); });
  const button = (cls, text, run) => el('button', { class: cls, type: 'button', onclick: run }, text);
  const inbox = {
    off: '', waiting: 'Waiting for your first save from the iPhone.', ready: 'Your Mac is checking for new saves.',
    blocked: 'Your Mac blocked STASH from reading iCloud Drive. Allow “node” in System Settings, Privacy & Security, Files & Folders.',
    error: 'The iPhone saves file could not be read. STASH will keep trying.',
  }[p.inbox.state];

  const body = $('setup-body');
  body.replaceChildren(
    syncSection(s.sync),

    p.mac ? el('section', {}, el('h2', {}, 'Save from an iPhone, anywhere'),
      el('p', {}, 'This adds STASH to the iPhone share menu. Your saves wait in your own iCloud Drive until this Mac picks them up, so it works away from home and while the Mac is asleep.'),
      el('ol', {},
        el('li', {}, 'Add the shortcut on this Mac. It appears on your iPhone when both use the same iCloud account and Shortcuts sync is on.'),
        el('li', {}, 'Turn on iPhone saves here.'),
        el('li', {}, 'On the iPhone, tap Share in any app, then Save to STASH. The first time, allow it to save the link.')),
      el('div', { class: 'row' }, el('a', { class: p.inbox.on ? 'quiet' : 'primary', href: '/save-to-stash.shortcut', download: 'Save to STASH.shortcut' }, 'Get the shortcut'),
        button('quiet', p.inbox.on ? 'Turn off iPhone saves' : 'Turn on iPhone saves', change({ inbox: !p.inbox.on }))),
      inbox ? el('p', { role: 'status' }, inbox) : null) : '',

    el('section', {}, el('h2', {}, 'See your library on a phone'),
      el('p', {}, 'Works on iPhone and Android while the phone is on the same Wi-Fi as this computer. Each phone connects once with a code.'),
      el('p', { class: 'muted' }, 'Turn it on only on Wi-Fi you trust. At home the connection is not encrypted, so someone on the same network with the right tools could read it.'),
      p.door ? el('div', { class: 'row' }, button('primary', 'Connect a phone', attempt(async () => { code = await api('/api/phone/code', {}); await renderSetup(); })), button('quiet', 'Turn off phone access', change({ door: false })))
        : button('primary', 'Turn on phone access', change({ door: true })),
      code && p.door ? el('div', { class: 'qr' },
        code.links[0] ? el('img', { src: code.links[0].qr, alt: 'QR code that opens STASH on your phone' }) : null,
        el('div', {}, el('p', {}, code.links[0] ? 'Point your phone camera at this. If it asks for a code, type:' : 'This computer is not on a home network. Connect to Wi-Fi and try again.'), code.links[0] ? el('strong', {}, code.code) : null,
          code.links[0] ? el('p', { class: 'muted' }, `Works once, until ${new Date(code.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`) : null,
          code.links[1] ? el('p', { class: 'muted' }, 'Page not opening? Go to ', el('code', {}, code.links[1].base), ' and type the code.') : null)) : null,
      p.devices.length ? el('ul', { class: 'phones' }, ...p.devices.map((d) => el('li', {}, el('span', {}, `${d.name}, last used ${new Date(d.last_seen).toLocaleDateString()}`),
        button('quiet', 'Disconnect', attempt(async () => { await api(`/api/phone/devices/${d.id}/remove`, {}); await renderSetup(); }))))) : null),

    el('section', {}, el('h2', {}, 'Use your library away from home'),
      el('p', {}, 'With Tailscale, a free private network for your own devices, the phone page works from anywhere and the connection is encrypted. On Android it also adds STASH to the share menu.'),
      el('ol', {}, el('li', {}, 'Install Tailscale on this computer and your phone, and sign in to both.'), el('li', {}, 'Turn on phone access above.'),
        el('li', {}, 'Run ', el('code', {}, `tailscale serve --bg ${p.port}`), ' in Terminal, then open the address it prints on your phone.'),
        el('li', {}, 'Choose Connect a phone and type the code.'))),

    importSection(),

    el('section', {}, el('h2', {}, 'Sorting'),
      el('p', { role: 'status' }, s.queue.running ? `Sorting now. ${plural(s.pending || s.byWords, 'save')} left.` : s.pending ? `${plural(s.pending, 'save')} waiting.${s.queue.lastError ? ` It stopped: ${s.queue.lastError}.` : ''}` : 'Everything is sorted.'),
      el('p', { class: 'muted' }, s.queue.ai ? `Sorting runs on this computer with ${s.model}.`
        : `STASH is sorting by the words in each save. If you install Ollama and its ${s.model} model, an AI on this computer sorts them again and suggests a first step for each.`),
      el('div', { class: 'row' },
        s.pending && !s.queue.running ? button('quiet', 'Sort now', attempt(async (e) => { e.target.disabled = true; api('/api/queue/run', {}).catch(() => {}); await new Promise((r) => { setTimeout(r, 600); }); await renderSetup(); })) : null,
        s.unclassified ? button('quiet', 'Try unsorted saves again', attempt(async () => { const out = await api('/api/reclassify', {}); toast(out.requeued ? `Trying ${plural(out.requeued, 'save')} again.` : 'There is nothing new to try.'); await renderSetup(); })) : null)));

  clearTimeout(phoneTimer);
  if (code || s.queue.running) phoneTimer = setTimeout(() => { if (location.hash === '#setup' && !body.contains(document.activeElement?.closest('textarea, input'))) checkSetup(p.devices.length); }, 3000);
}

/** While a code is on screen, notice when the phone has connected. */
async function checkSetup(known) {
  try {
    const p = await api('/api/phone');
    if (p.devices.length > known) { code = null; toast('Phone connected.'); }
    if (code && Date.now() > new Date(code.expiresAt)) code = null;
    await renderSetup();
  } catch { /* the notice already says so */ }
}

/** The extension does the reading. This says how its last check went. */
function syncSection(sync = {}) {
  const on = SOURCES.filter(([id]) => sync[id]?.on);
  const words = {
    ok: (s) => (s.added ? `${plural(s.added, 'new save')}.` : 'nothing new.'),
    reading: () => 'reading now.',
    'signed-out': () => 'signed out in Chrome. Click the STASH icon there to sign in.',
    unfinished: () => 'reading stopped before the end. Click the STASH icon in Chrome, then Finish reading.',
    gap: () => 'some saves may be missing. Click the STASH icon in Chrome to read them all.',
    empty: () => 'nothing was found on the page.',
    error: () => 'the last check failed. Click the STASH icon in Chrome to see why.',
  };
  const when = (s) => (s.checkedAt ? new Date(s.checkedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'Not checked yet');
  return el('section', {}, el('h2', {}, 'Automatic saves from Instagram and X'),
    el('p', {}, 'Save or bookmark in the app as you always do, on any device. While Chrome is open on this computer, STASH checks every half hour and sorts what is new.'),
    on.length ? el('ul', { class: 'phones', role: 'status' }, ...on.map(([id, name]) => el('li', {}, el('span', {}, el('strong', {}, name), ` ${when(sync[id])}: ${words[sync[id].status]?.(sync[id]) ?? ''}`))))
      : el('ol', {}, el('li', {}, 'Add the STASH extension to Chrome.'), el('li', {}, 'On the page that opens, turn on Instagram, X or both. If you are signed out, sign in when the page opens.'),
        el('li', {}, 'Leave that tab in front while it reads your old saves. After that, checks happen in a background tab.')),
    el('p', { class: 'muted' }, 'STASH only reads the list. It presses nothing on either site. Both restrict automated reading in their terms, so turning this on is your choice.'));
}

function importSection() {
  const file = el('input', { type: 'file', id: 'import-file', accept: '.json,application/json' });
  const text = el('textarea', { id: 'import-text', rows: '3', placeholder: 'https://' });
  const go = el('button', { class: 'quiet', type: 'button', onclick: attempt(async () => {
    const chosen = file.files[0];
    let payload = { urls: text.value.split(/\s+/).filter(Boolean) };
    if (chosen) {
      if (chosen.size > 20 * 1024 * 1024) throw new Error('That file is larger than 20 MB.');
      try { payload = { export: JSON.parse(await chosen.text()) }; } catch { throw new Error(`${chosen.name} is not an Instagram export.`); }
    } else if (!payload.urls.length) throw new Error('Choose a file or paste a link first.');
    go.disabled = true;
    try {
      const out = await api('/api/import', payload);
      toast(`${out.inserted} added, ${out.deduped} already here.`);
      await renderSetup();
      await refresh();
    } finally { go.disabled = false; }
  }) }, 'Bring them in');
  return el('section', {}, el('h2', {}, 'Bring in old saves'),
    el('p', {}, 'No browser extension needed. Your computer opens each public page once to read its caption, so a long list takes a while.'),
    el('label', { for: 'import-file' }, 'Instagram export, saved_posts.json'), file,
    el('label', { for: 'import-text' }, 'Links from any site, one on each line'), text, go,
    el('p', { class: 'muted' }, 'If automatic saves are on, your old Instagram saves and X bookmarks are already here.'));
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

function route() {
  if (!session.connected) return;
  let name = location.hash.slice(1);
  if (!['week', 'library', 'setup'].includes(name) || (name === 'setup' && session.phone)) name = 'week';
  for (const v of ['week', 'library', 'setup']) $(`view-${v}`).hidden = v !== name;
  $('app').className = name === 'setup' ? '' : name === 'library' ? 'split big-lib' : 'split';
  for (const a of $('nav').querySelectorAll('a')) {
    if (a.hash === `#${name}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (name === 'setup') attempt(renderSetup)(); else { code = null; markBox(); }
  scrollTo(0, 0);
}

/** Redraws everything, and puts the keyboard back where it was. */
async function refresh() {
  [stats, plan] = await Promise.all([api('/api/stats'), api('/api/plan')]);
  if (plan.actions.length < 3 && stats.categories.length) plan = await api('/api/plan', { force: false }).catch(() => plan);
  renderNotice();
  keepFocus(() => { renderWeek(); renderKinds(); });
  await loadLibrary();
}

async function start() {
  $('app').hidden = false;
  $('top').hidden = false;
  $('nav-setup').hidden = session.phone;
  route();
  try { await refresh(); await sendOutbox(); } catch (err) {
    if (session.connected && !plan) $('deck').replaceChildren(el('div', { class: 'empty' }, el('h3', {}, 'Your saves did not load'), el('p', {}, err.message), el('button', { class: 'quiet', type: 'button', onclick: () => attempt(refresh)() }, 'Try again')));
  }
  await takeShared();
}

let typing;
$('search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { view.q = $('search').value.trim(); attempt(loadLibrary)(); }, 220); });
$('status').addEventListener('change', () => { view.status = $('status').value; attempt(loadLibrary)(); });
$('more').addEventListener('click', () => attempt(loadLibrary)(true));
$('deck').addEventListener('scroll', markBox, { passive: true });
$('open-save').addEventListener('click', () => openSave());
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
addEventListener('hashchange', () => { if (location.hash.startsWith('#pair=')) boot(); else route(); });
addEventListener('online', () => attempt(sendOutbox)());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && session.connected && !document.querySelector('dialog[open]') && location.hash !== '#setup') refresh().then(sendOutbox).catch(() => {});
});
// While saves are being sorted, keep the numbers and the list moving.
setInterval(() => {
  if (!stats?.pending || document.hidden || !session.connected || document.querySelector('dialog[open]') || location.hash === '#setup' || view.offset) return;
  refresh().catch(() => {});
}, 5000);

async function boot() {
  const shared = location.hash.match(/^#pair=([\w-]+)/)?.[1];
  if (shared) history.replaceState(null, '', '#week');
  try { session = await api('/api/session'); } catch { session.phone = !/^(localhost|127\.|\[::1\])/.test(location.hostname); }
  if (session.phone && isSecureContext && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (session.connected) return start();
  showPair();
  if (shared) await connect(shared);
}
boot();
