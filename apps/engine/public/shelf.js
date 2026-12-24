/* A library on one page: picks, kinds, search, one save at a time. It knows nothing about where
   the saves are kept, so the online version and the Chrome extension both use it.
   source: library(view), change(id, to), erase(). An error with .closed means signed out.
   words:  what differs between the two in the text. */

import { KINDS, inkOn, labelSvg } from './labels.js';

const $ = (id) => document.getElementById(id);
const PAGE = 40;

export function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return n;
}
/** Static drawings from labels.js. Nothing from a save goes through innerHTML. */
export const label = (kind, used) => { const n = el('i'); n.innerHTML = labelSvg(kind, used); return n.firstChild; };
const web = (url) => (/^https?:\/\//i.test(url || '') ? url : null);
const kindOf = (p) => KINDS[p.category] || KINDS.UNCATEGORIZED;
const name = (p) => p.title || p.caption.split('\n')[0].slice(0, 90) || p.url || 'Untitled save';

let toastTimer;
export function toast(text, undo) {
  clearTimeout(toastTimer);
  $('toast').replaceChildren(el('span', {}, text), undo ? el('button', { type: 'button', onclick: () => { $('toast').hidden = true; undo(); } }, 'Undo') : '');
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

export function shelf({ source, words, onClosed = (_why) => {}, onErased }) {
  const view = { category: 'ALL', q: '', status: 'ACTIVE' };
  let shown = PAGE;
  let request = 0;
  let last = '';
  let timer;

  function close(why) {
    clearTimeout(timer);
    request += 1;
    last = '';
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    $('app').hidden = true;
    $('closed').hidden = false;
    onClosed(why);
  }
  const fail = (err) => (err.closed ? close(err.message) : toast(err.message));

  async function change(p, to, text, back) {
    try {
      await source.change(p.id, to);
      $('detail').close();
      await load();
      toast(text, back && (() => change(p, back, 'Undone.')));
    } catch (err) { fail(err); }
  }

  /** The small picture kept with a save. Only ever a picture, never an address. */
  const photo = (p) => (/^data:image\/(webp|jpeg|png);base64,/.test(p.picture || '') ? el('img', { src: p.picture, alt: '' }) : null);
  /** With its label in the corner. */
  const art = (p, used) => { const seen = photo(p); return seen ? el('span', { class: 'photo' }, seen, label(p.category, used)) : label(p.category, used); };

  function pick(p) {
    return el('li', {}, el('button', { type: 'button', 'data-key': `s${p.id}`, style: `background:${kindOf(p).ground};color:${inkOn(p.category)}`, onclick: () => detail(p) },
      art(p), el('span', { class: 'says' }, el('strong', {}, name(p)), el('small', {}, p.next_step || kindOf(p).one))));
  }

  function row(p) {
    const waiting = p.category === 'PENDING';
    const says = p.summary || (p.caption.length > name(p).length + 5 ? p.caption : '');
    return el('li', {}, el('button', { type: 'button', 'data-key': `p${p.id}`, onclick: () => detail(p) }, art(p, p.status === 'done'),
      el('div', {}, el('strong', {}, name(p)), waiting ? el('span', {}, 'Being sorted') : says ? el('span', {}, says) : null,
        el('small', {}, [kindOf(p).one, p.status === 'done' && 'used', p.status === 'archived' && 'put away'].filter(Boolean).join(', ')))));
  }

  function draw(data) {
    const key = document.activeElement?.dataset?.key;
    const total = data.kinds.reduce((n, k) => n + k.count, 0);
    const chip = (kind, text, count) => el('button', { type: 'button', 'data-key': `k${kind}`, 'aria-pressed': String(view.category === kind), onclick: () => { view.category = kind; shown = PAGE; load(); } },
      kind === 'ALL' ? null : label(kind), text, el('b', {}, String(count)));
    const left = $('kinds').scrollLeft;
    $('kinds').replaceChildren(chip('ALL', 'All', total), ...data.kinds.map((k) => chip(k.category, KINDS[k.category].name, k.count)));
    $('kinds').scrollLeft = left;

    $('start').hidden = !data.picks.length;
    $('picks').replaceChildren(...data.picks.map(pick));
    $('list').replaceChildren(...(data.items.length ? data.items.map(row) : [el('li', { class: 'empty' },
      el('h3', {}, view.q ? `Nothing matches “${view.q}”` : 'Nothing here yet'),
      el('p', {}, view.q ? 'Try one word, such as an ingredient or a city.' : words.empty))]));
    $('more').hidden = data.items.length >= data.total;
    if (key) document.querySelector(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }

  /** Looks again on its own, faster while something is being sorted, so a new save just appears. */
  async function load() {
    const mine = ++request;
    clearTimeout(timer);
    let soon = 8000;
    try {
      const data = await source.library({ ...view, limit: shown });
      if (mine !== request) return;
      $('app').hidden = false;
      $('closed').hidden = true;
      const now = JSON.stringify([data, view]);
      if (now !== last) { last = now; draw(data); }
      if (data.kinds.some((k) => k.category === 'PENDING')) soon = 1500;
    } catch (err) {
      if (mine !== request) return;
      if (err.closed || $('app').hidden) { close(err.message); return; }
      toast(err.message);
    }
    timer = setTimeout(() => (document.hidden ? null : load()), soon);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden) load(); });

  function detail(p) {
    const shut = el('button', { class: 'icon', type: 'button', 'aria-label': 'Close', onclick: () => $('detail').close() });
    shut.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    const move = el('select', { id: 'move', onchange: (e) => change(p, { category: e.target.value }, `Moved to ${KINDS[e.target.value].name}.`, { category: p.category }) },
      Object.entries(KINDS).filter(([k]) => k !== 'PENDING').map(([k, v]) => el('option', { value: k, selected: k === p.category }, v.name)));
    const used = p.status === 'done';
    const away = p.status === 'archived';
    $('detail-body').replaceChildren(
      el('div', { class: 'd-label', style: `background:${kindOf(p).ground};color:${inkOn(p.category)}` }, label(p.category, used), el('div', {}, el('h2', { id: 'detail-h' }, name(p)), el('p', {}, kindOf(p).one)), shut),
      el('div', { class: 'd-body' },
        photo(p) ? el('div', { class: 'd-photo' }, photo(p)) : null,
        p.next_step ? el('div', {}, el('h3', {}, 'Start here'), el('p', { class: 'step' }, p.next_step)) : null,
        p.caption ? el('div', {}, el('h3', {}, words.given), el('p', { class: 'd-text', tabindex: '0' }, p.caption)) : null,
        words.where(p) ? el('p', { class: 'where' }, words.where(p)) : null,
        el('div', { class: 'd-acts' },
          web(p.url) ? el('a', { class: 'primary', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, words.open(p)) : null,
          el('button', { class: 'quiet', type: 'button', onclick: () => change(p, { status: used ? 'new' : 'done' }, used ? 'Back in your library.' : 'Marked as used.', { status: p.status }) }, used ? 'Not used yet' : 'I used this'),
          el('button', { class: 'quiet', type: 'button', onclick: () => change(p, { status: away ? 'new' : 'archived' }, away ? 'Back in your library.' : 'Put away.', { status: p.status }) }, away ? 'Bring back' : 'Put away')),
        p.category === 'PENDING' ? null : [el('label', { for: 'move' }, 'In the wrong place? Move it to'), move]));
    $('detail').showModal();
  }

  let typing;
  $('search').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { view.q = $('search').value.trim(); shown = PAGE; load(); }, 200); });
  $('status').addEventListener('change', () => { view.status = $('status').value; shown = PAGE; load(); });
  $('more').addEventListener('click', () => { shown += PAGE; load(); });
  $('erase').addEventListener('click', () => { $('erase-error').textContent = ''; $('erase-ask').showModal(); });
  $('erase-no').addEventListener('click', () => $('erase-ask').close());
  $('erase-yes').addEventListener('click', async () => {
    try { await source.erase(); $('erase-ask').close(); onErased(); } catch (err) { $('erase-error').textContent = err.message; }
  });

  return { load, close };
}
