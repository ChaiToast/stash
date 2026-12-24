/* The stand-in chat. Everything it sends goes through the same signed delivery Instagram would use. */

const $ = (id) => document.getElementById(id);
const wide = matchMedia('(min-width: 900px)');
const read = () => { try { return JSON.parse(localStorage.getItem('stash-try')) || {}; } catch { return {}; } };
const keep = () => localStorage.setItem('stash-try', JSON.stringify(me));
const fresh = () => ({ sender: `test-${crypto.randomUUID()}`, sent: [] });
let me = read();
if (!me.sender) { me = fresh(); keep(); }
let names = {};
let drawn = '';

const node = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };

function bubble(m) {
  const li = node('li', '', m.mine ? 'mine' : 'theirs');
  const link = !m.mine && m.text.match(/^(.*?)(http:\/\/127\.0\.0\.1:\d+\/#open=[\w-]+)$/s);
  li.append(node('span', m.mine ? 'You: ' : 'STASH: ', 'sr'), node('p', link ? link[1].trim() : m.text));
  if (link && new URL(link[2]).origin === location.origin) {
    const a = node('a', 'Open my library');
    a.href = link[2];
    a.addEventListener('click', (e) => {
      if (!wide.matches) return;
      e.preventDefault();
      $('library').contentWindow.location.hash = new URL(link[2]).hash; // the page beside the chat takes it from there
    });
    li.append(a);
  }
  return li;
}

async function look() {
  const sender = me.sender;
  try {
    const res = await fetch(`/try/chat?${new URLSearchParams({ sender })}`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    if (sender !== me.sender) return;
    if (!$('samples').children.length) {
      names = Object.fromEntries(data.samples.map((s) => [s.id, s.name]));
      $('samples').replaceChildren(...data.samples.map((s) => { const b = node('button', s.name); b.type = 'button'; b.addEventListener('click', () => send({ sample: s.id })); return b; }));
    }
    const all = [...me.sent.map((m) => ({ ...m, mine: true })), ...data.replies.map((r) => ({ text: r.text, at: r.created_at }))].sort((a, b) => a.at - b.at);
    const now = JSON.stringify(all);
    if (now !== drawn) { drawn = now; $('log').replaceChildren(...all.map(bubble)); $('log').scrollTop = $('log').scrollHeight; }
    if ($('error').dataset.lost) { delete $('error').dataset.lost; $('error').textContent = ''; }
  } catch { $('error').dataset.lost = '1'; $('error').textContent = 'STASH is not running. Start it with: npm run online'; }
}

async function send(what) {
  $('error').textContent = '';
  const at = Date.now();
  try {
    const res = await fetch('/try/send', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sender: me.sender, ...what }) });
    if (!res.ok) throw new Error((await res.json()).error);
    me.sent.push({ at, text: what.sample ? `Shared: ${names[what.sample]}` : what.text });
    keep();
    await look();
    return true;
  } catch (err) { $('error').textContent = err.message || 'That was not sent. Try again.'; return false; }
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (text && await send({ text })) $('text').value = '';
});
$('again').addEventListener('click', () => { me = fresh(); keep(); drawn = ''; look(); $('library').contentWindow.location.hash = ''; });
(async function loop() { await look(); setTimeout(loop, 1200); })();
