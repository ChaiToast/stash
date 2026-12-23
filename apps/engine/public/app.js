/* STASH library UI — no framework, no build. */

const $ = (id) => document.getElementById(id);
const CAT_LABEL = {
  RECIPE: 'Recipes', WORKOUT: 'Workouts', BOOK: 'Books', MOVIE: 'Films', SHOW: 'Shows',
  LIFE_ADVICE: 'Life advice', PRODUCT: 'Products', TRAVEL: 'Travel',
  HOOK: 'Hooks & ideas', TOOL: 'Tools & how-tos', REPO: 'GitHub repos', JOB: 'Jobs',
  AESTHETIC: 'Aesthetic', UNCATEGORIZED: 'Unsorted', PENDING: 'Classifying',
};

let view = { category: 'ALL', q: '', status: 'ALL', offset: 0, limit: 60 };
let stats = null;

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else n.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    n.append(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return n;
}

const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };

async function api(path, opts) {
  const res = await fetch(path, { cache: 'no-store', ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ---------------------------------------------------------------------------
// Stats / most-saved
// ---------------------------------------------------------------------------

function renderStats(s) {
  stats = s;
  $('m-total').textContent = s.total ?? 0;
  $('m-week').textContent = s.last7 ?? 0;
  $('m-done').textContent = s.done ?? 0;
  $('m-queue').textContent = s.pending ?? 0;

  const top = s.topCategory;
  $('most-top').textContent = top ? (CAT_LABEL[top.category] || top.category) : 'Nothing classified yet';
  $('most-share').textContent = top
    ? `${top.count} ${top.count === 1 ? 'save' : 'saves'} · ${top.share}% of your library`
    : '—';
  $('most-meta').textContent = s.total ? `${s.total} total` : 'empty';

  clear($('most-bars'));
  for (const c of (s.categories || []).slice(0, 5)) {
    $('most-bars').append(el('div', { class: 'bar-row' },
      el('span', { text: (CAT_LABEL[c.category] || c.category).toLowerCase() }),
      el('i', { style: `width:${Math.max(4, c.share)}%` }),
      el('b', { text: c.count })));
  }

  $('most-account').textContent = s.topAccount ? `@${s.topAccount.name}` : '—';
  $('most-collection').textContent = s.topCollection ? s.topCollection.name : '—';

  clear($('most-tags'));
  for (const t of (s.topTags || []).slice(0, 6)) {
    $('most-tags').append(el('span', { class: 'tag', text: `${t.name} · ${t.count}` }));
  }

  renderEngine(s);
  renderChips(s);
  $('setup').hidden = (s.total || 0) > 0;
}

function renderEngine(s) {
  const q = s.queue || {};
  const pill = $('engine-pill');
  const text = $('engine-text');

  if (q.running) {
    text.textContent = `classifying · ${q.processed || 0} this pass`;
    pill.className = 'pill on';
  } else if ((s.pending || 0) > 0) {
    text.textContent = `${s.pending} waiting`;
    pill.className = 'pill bad';
  } else {
    text.textContent = 'ready';
    pill.className = 'pill on';
  }

  $('engine-model').textContent = s.model || '—';

  clear($('engine-kv'));
  const rows = [
    ['model', s.model || '—'],
    ['pending', String(s.pending ?? 0)],
    ['unsorted', String(s.unclassified ?? 0)],
    ['last run', s.lastRun ? `${s.lastRun.kind} · ${s.lastRun.ok ? 'ok' : 'failed'}` : 'never'],
    ['database', 'sqlite · local'],
  ];
  for (const [k, v] of rows) {
    $('engine-kv').append(el('div', { class: 'kv-row' }, el('span', { text: k }), el('b', { text: v })));
  }

  $('engine-hint').textContent = (s.pending || 0) > 0 && !q.running && q.lastError
    ? `Classification stopped: ${q.lastError}. Your saves are safe; press Run once it is fixed.`
    : (s.pending || 0) > 0
    ? `${s.pending} saves are in the queue. Expect about 3 seconds per save on an M-series Mac.`
    : 'Local model. No API key, no upload, no per-post cost.';
}

function renderChips(s) {
  const wrap = $('chips');
  clear(wrap);

  const all = el('button', { class: `chip${view.category === 'ALL' ? ' on' : ''}`, type: 'button' },
    'All', el('b', { text: String(s.total || 0) }));
  all.addEventListener('click', () => setCategory('ALL'));
  wrap.append(all);

  for (const c of s.categories || []) {
    const b = el('button', { class: `chip${view.category === c.category ? ' on' : ''}`, type: 'button' },
      CAT_LABEL[c.category] || c.category, el('b', { text: String(c.count) }));
    b.addEventListener('click', () => setCategory(c.category));
    wrap.append(b);
  }

  if (s.pending) {
    const b = el('button', { class: `chip${view.category === 'PENDING' ? ' on' : ''}`, type: 'button' },
      'Classifying', el('b', { text: String(s.pending) }));
    b.addEventListener('click', () => setCategory('PENDING'));
    wrap.append(b);
  }
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

function renderPlan(plan) {
  const box = $('plan');
  clear(box);

  if (!plan?.actions?.length) {
    box.append(el('div', { class: 'empty', text: 'No plan yet — regenerate once you have classified saves.' }));
    return;
  }

  for (const a of plan.actions) {
    const btn = el('button', { class: `plan-item${a.done ? ' done' : ''}`, type: 'button' },
      el('span', { class: 'plan-box', text: a.done ? '✓' : '' }),
      el('div', { class: 'plan-text' },
        el('b', { text: a.text }),
        el('span', { text: a.why || '' })));
    btn.addEventListener('click', () => toggleAction(a.id));
    box.append(btn);
  }
}

async function toggleAction(id) {
  try {
    await api(`/api/actions/${id}/toggle`, { method: 'POST' });
    await loadAll();
  } catch (err) {
    alert(`Could not update the plan: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

function postCard(p) {
  const cat = p.category || 'PENDING';
  const conf = p.confidence ? `${Math.round(p.confidence * 100)}%` : '';

  const done = el('button', {
    class: `icon-btn${p.status === 'done' ? ' on' : ''}`,
    type: 'button',
    title: p.status === 'done' ? 'Mark as not done' : 'Mark as done',
  }, p.status === 'done' ? '✓ done' : 'done');
  done.addEventListener('click', () => setStatus(p, p.status === 'done' ? 'new' : 'done'));

  const open = el('a', { class: 'icon-btn', href: p.url, target: '_blank', rel: 'noopener', text: 'open ↗' });

  return el('article', { class: 'post' },
    el('div', { class: 'post-top' },
      el('span', { class: `cat ${cat}`, text: CAT_LABEL[cat] || cat }),
      el('span', { class: 'conf', text: conf })),
    el('h3', { text: p.title || 'Untitled save' }),
    p.summary ? el('p', { text: p.summary }) : null,
    p.data?.next_step ? el('p', { class: 'next', text: `Next: ${p.data.next_step}` }) : null,
    p.tags?.length ? el('div', { class: 'tags' }, ...p.tags.slice(0, 3).map((t) => el('span', { class: 'tag', text: t }))) : null,
    el('div', { class: 'post-foot' },
      el('span', { class: 'post-src', text: [p.account && `@${p.account}`, p.site].filter(Boolean).join(' · ') }),
      el('div', { class: 'post-actions' }, done, open)));
}

async function setStatus(post, status) {
  try {
    await api(`/api/posts/${post.id}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    await loadAll();
  } catch (err) {
    alert(`Could not update that save: ${err.message}`);
  }
}

async function loadPosts({ append = false } = {}) {
  const params = new URLSearchParams({
    category: view.category,
    q: view.q,
    status: view.status,
    limit: String(view.limit),
    offset: String(view.offset),
  });

  const data = await api(`/api/posts?${params}`);
  const grid = $('grid');

  if (!append) clear(grid);

  if (!data.items.length && !append) {
    grid.append(el('div', { class: 'empty', text: view.q ? 'Nothing matches that search.' : 'No saves in this view yet.' }));
  } else {
    grid.append(...data.items.map(postCard));
  }

  $('btn-more').hidden = view.offset + data.items.length >= data.total;
}

function setCategory(category) {
  view.category = category;
  view.offset = 0;
  renderChips(stats || { categories: [] });
  loadPosts().catch((err) => console.error(err));
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function loadAll() {
  const [s, plan] = await Promise.all([api('/api/stats'), api('/api/plan')]);
  renderStats(s);
  renderPlan(plan);

  // A fresh library has no plan until classification has produced categories.
  if (!plan.actions.length && (s.categories || []).length) {
    try {
      const made = await api('/api/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ force: false }),
      });
      renderPlan(made);
    } catch { /* plan is a nicety; stats still render */ }
  }

  await loadPosts();
}

function bind() {
  let timer = null;
  $('search').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      view.q = e.target.value.trim();
      view.offset = 0;
      loadPosts().catch((err) => console.error(err));
    }, 250);
  });

  $('status').addEventListener('change', (e) => {
    view.status = e.target.value;
    view.offset = 0;
    loadPosts().catch((err) => console.error(err));
  });

  $('btn-more').addEventListener('click', () => {
    view.offset += view.limit;
    loadPosts({ append: true }).catch((err) => console.error(err));
  });

  $('btn-plan').addEventListener('click', async () => {
    const btn = $('btn-plan');
    btn.disabled = true;
    btn.textContent = 'Building…';
    try {
      const plan = await api('/api/plan', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      renderPlan(plan);
    } catch (err) {
      alert(`Could not build the plan: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Regenerate';
    }
  });

  $('btn-reclassify').addEventListener('click', async () => {
    try {
      const out = await api('/api/reclassify', { method: 'POST' });
      $('engine-text').textContent = `${out.requeued || 0} requeued`;
      setTimeout(() => loadAll().catch(() => {}), 1500);
    } catch (err) {
      alert(`Reclassify failed: ${err.message}`);
    }
  });

  $('btn-import').addEventListener('click', async () => {
    const btn = $('btn-import');
    const note = $('import-note');
    const file = $('import-file').files?.[0];
    const text = $('import-text').value.trim();

    note.className = 'hint';
    if (!file && !text) {
      note.textContent = 'Choose a file or paste at least one link.';
      note.classList.add('bad');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Importing…';
    try {
      let payload;
      if (file) {
        if (file.size > 20 * 1024 * 1024) throw new Error('file is larger than 20 MB');
        let parsed;
        try {
          parsed = JSON.parse(await file.text());
        } catch {
          throw new Error(`${file.name} is not a JSON export`);
        }
        payload = { export: parsed };
      } else {
        payload = { urls: text.split(/\s+/).filter(Boolean) };
      }

      const out = await api('/api/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

      note.textContent = `${out.inserted} new, ${out.deduped} already here — classifying now.`;
      note.classList.add('good');
      $('import-file').value = '';
      $('import-text').value = '';
      await loadAll();
      setTimeout(() => loadAll().catch(() => {}), 4000);
    } catch (err) {
      note.textContent = `Import failed: ${err.message}`;
      note.classList.add('bad');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Import';
    }
  });

  $('btn-run-queue').addEventListener('click', async () => {
    const btn = $('btn-run-queue');
    btn.disabled = true;
    btn.textContent = 'Classifying…';
    try {
      await api('/api/queue/run', { method: 'POST' });
      await loadAll();
    } catch (err) {
      alert(`Classification failed: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Run classification now';
    }
  });
}

async function boot() {
  bind();
  try {
    await loadAll();
  } catch (err) {
    $('engine-text').textContent = 'engine offline';
    $('engine-pill').className = 'pill bad';
    $('grid').innerHTML = '';
    $('grid').append(el('div', { class: 'empty', text: `Cannot reach the engine: ${err.message}` }));
  }

  // While a queue is draining, refresh the numbers without touching the scroll position.
  setInterval(() => {
    if (!stats?.queue?.running) return;
    api('/api/stats').then(renderStats).catch(() => {});
  }, 4000);
}

boot();
