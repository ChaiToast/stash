/* The online library: opened from a link in the chat, no password. */

import { label, shelf, toast } from './shelf.js';

const $ = (id) => document.getElementById(id);

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new Error('STASH is not answering. Try again in a moment.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'That did not work. Try again.'), { closed: res.status === 401 });
  return data;
}

const { load, close } = shelf({
  source: {
    // The server never returns more than 200 at a time.
    library: (view) => api(`/api/library?${new URLSearchParams({ ...view, limit: Math.min(200, view.limit) })}`),
    change: (id, to) => api(`/api/posts/${id}`, to),
    erase: () => api('/api/delete-everything', { sure: true }),
  },
  words: {
    empty: 'Send STASH a post and it will show up here.',
    given: 'What you sent',
    open: () => 'Open the link',
    where: (p) => (p.kind === 'link' ? '' : `To watch or see the ${p.kind} again, open your chat with STASH.`),
  },
  onClosed(why) {
    $('closed-art').replaceChildren(...['RECIPE', 'HOOK', 'JOB', 'TRAVEL'].map((k) => label(k)));
    if (why && !/^Open the link/.test(why)) $('closed-why').textContent = why;
  },
  onErased: () => close('Everything is deleted. Send STASH a post to start again.'),
});

$('leave').addEventListener('click', async () => {
  try { await api('/api/leave', {}); close('Signed out. Send STASH the word "library" for a new link.'); } catch (err) { toast(err.message); }
});

/** The key sits after the #, which browsers never send to a server or to another site. */
async function arrive() {
  const key = location.hash.match(/^#open=([\w-]+)$/)?.[1];
  if (key) {
    history.replaceState(null, '', '/');
    try { await api('/api/open', { key }); } catch (err) { close(err.message); return; }
  }
  await load();
}
window.addEventListener('hashchange', arrive);
arrive();
