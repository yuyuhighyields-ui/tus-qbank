/* TUS QBank — offline-first question bank (vanilla JS, no build step). */
(function () {
'use strict';

/* ======================= helpers ======================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 7);
const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
const fmtTime = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const fmtDate = t => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const FRAG = /\s*\bDr tagtagsade\b\s*/g; /* confirmed stray fragment: hidden in display only, raw source untouched */
const clean = x => String(x == null ? '' : x).replace(FRAG, ' ').replace(/^ +| +$/gm, '');
const optText = o => clean(o[1].replace(/^[A-E]\.\s?/, ''));
const RECALL_ANS = /^Answer as given in the recall source:/;
function toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, ms); }
const ICON = {
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 21V4m0 0h11l-2 4 2 4H5"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>',
  lab: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 3h6M10 3v6L4 19a2 2 0 002 3h12a2 2 0 002-3l-6-10V3"/></svg>',
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01"/></svg>',
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
  aa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 18l5-12 5 12M6 14h6M15 18l3-7 3 7M16 16h4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 13A9 9 0 1111 3a7 7 0 0010 10z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 5v14M16 5v14"/></svg>',
  stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>',
  hl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l-6 6v3h3l6-6M14 4l6 6-8 8-6-6z"/></svg>'
};

/* ======================= data ======================= */
const DB = { list: [], byId: {}, subjects: [], slugOf: {}, explained: {}, expl: {}, years: [], rev: {} };

async function loadData() {
  const man = await fetch('data/manifest.json').then(r => r.json());
  const parts = await Promise.all((man.parts || ['data/questions.json']).map(p => fetch(p).then(r => r.json())));
  const qs = [].concat(...parts);
  DB.list = qs;
  qs.forEach(q => { q.o = q.o || []; q.st = q.st || []; q.meta = q.meta || []; DB.byId[q.id] = q; });
  DB.subjects = man.subjects.map(s => s.name);
  man.subjects.forEach(s => { DB.slugOf[s.name] = s.slug; });
  DB.explained = man.explained;
  DB.rev = await fetch('data/review.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const tree = {};
  qs.forEach(q => { (tree[q.S] = tree[q.S] || {})[q.T] = ((tree[q.S] || {})[q.T] || 0) + 1; });
  DB.tree = tree;
  DB.years = [...new Set(qs.map(q => q.y))].sort();
}
async function getExpl(q) {
  const slug = DB.slugOf[q.S];
  if (!DB.explained[slug]) return null;
  if (!DB.expl[slug]) {
    try { DB.expl[slug] = await fetch('data/expl/' + slug + '.json').then(r => r.json()); }
    catch (e) { return undefined; }
  }
  return DB.expl[slug][q.id] || null;
}
const hasExpl = q => !!DB.explained[DB.slugOf[q.S]];
const playable = q => q.o && q.o.length >= 2;

/* ---- review & scoring model: source keys are never changed; decisions are stored separately ---- */
const FLAGNAME = { R: 'Recall item — no options', NK: 'No answer key in source', FIG: 'Figure missing in source', FIGP: 'May need a figure not in source — pending check', FR: 'Stray source fragment (hidden)', GB: 'Broken or shifted stem/options', SK: 'Suspected key issue', NOTE: 'Source note' };
const BLOCKING = ['R', 'NK', 'FIG', 'FIGP', 'GB', 'SK'];
const revOf = id => DB.rev[id] || null;
const decOf = id => { const d = Store.s.dec && Store.s.dec[id]; return d && d.d ? d : null; };
function effKey(q) { const d = decOf(q.id); return d && d.d === 'alt' && d.a ? d.a : (q.k || null); }
function scorable(q) {
  if (!q || !playable(q)) return false;
  const d = decOf(q.id);
  if (d) { if (d.d === 'excl') return false; if (d.d === 'alt') return !!d.a; if (d.d === 'src') return !!q.k; }
  if (!q.k) return false;
  const r = revOf(q.id); return !r || r.sc === 1;
}
function unscoredWhy(q) {
  const d = decOf(q.id); if (d && d.d === 'excl') return 'kept unscored by reviewer';
  const r = revOf(q.id); const f = r ? r.f.filter(x => BLOCKING.includes(x)) : [];
  if (f.length) return f.map(x => FLAGNAME[x]).join(' · ');
  if (!q.k) return FLAGNAME.NK; if (!playable(q)) return FLAGNAME.R; return '';
}
/* Focus mode (default ON): unscored/flagged items are hidden everywhere except the Review Queue. Nothing is deleted. */
const focusOn = () => Store.s.settings.focus !== false;
const visible = q => !focusOn() || scorable(q);
const ARCHIVE_ONLY = ['R', 'NK', 'FR', 'NOTE'];
const archived = q => { const r = revOf(q.id); return !!r && !scorable(q) && r.f.every(x => ARCHIVE_ONLY.includes(x)) && !decOf(q.id); };
/* correctness of the stored answer, judged against the current effective key; null = not scored */
function corr(q) { const a = Store.s.ans[q.id]; if (!a || !a.a || !scorable(q)) return null; return a.a === effKey(q); }

/* ======================= store ======================= */
const KEY = 'tusqbank.v1';
const Store = {
  s: { ans: {}, marks: {}, notes: {}, hl: {}, dec: {}, tests: {}, settings: { fs: 16, dark: false, ts: 0 } },
  load() {
    try { const raw = localStorage.getItem(KEY); if (raw) Object.assign(this.s, JSON.parse(raw)); } catch (e) { console.warn(e); }
    this.s.settings = Object.assign({ fs: 16, dark: false, ts: 0 }, this.s.settings);
    this.s.dec = this.s.dec || {};
  },
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(this.s)); }
      catch (e) { toast('Storage is full — export a backup in Settings.'); }
    }, 250);
  },
  saveNow() { clearTimeout(this._t); try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch (e) { } },
  setAns(id, a, c, t) { const v = { a, c, t: Math.round(t || 0), ts: now() }; this.s.ans[id] = v; this.save(); Sync.push('ans_' + id[0], id, v); },
  setMark(id, on) { const v = { on: !!on, ts: now() }; this.s.marks[id] = v; this.save(); Sync.push('meta_' + id[0], 'marks.' + id, v); },
  setDec(id, d, a) { const v = { d: d || null, a: a || null, ts: now() }; this.s.dec[id] = v; this.save(); Sync.push('meta_' + id[0], 'dec.' + id, v); },
  marked(id) { return !!(this.s.marks[id] && this.s.marks[id].on); },
  setNote(id, x) { const v = { x, ts: now() }; this.s.notes[id] = v; this.save(); Sync.push('meta_' + id[0], 'notes.' + id, v); },
  note(id) { return (this.s.notes[id] && this.s.notes[id].x) || ''; },
  setHL(id, r) { const v = { r: r.map(x => x[0] + '-' + x[1]), ts: now() }; this.s.hl[id] = v; this.save(); Sync.push('meta_' + id[0], 'hl.' + id, v); },
  hl(id) { return ((this.s.hl[id] && this.s.hl[id].r) || []).map(x => typeof x === 'string' ? x.split('-').map(Number) : x); },
  putTest(t) { t.ts = now(); this.s.tests[t.id] = t; this.save(); if (!t.ephemeral) Sync.push('test', t.id, t); },
  delTest(id) { const t = { id, deleted: true, ts: now() }; this.s.tests[id] = t; this.save(); Sync.push('test', id, t); },
  tests() { return Object.values(this.s.tests).filter(t => !t.deleted && !t.ephemeral).sort((a, b) => b.created - a.created); },
  setSettings(p) { Object.assign(this.s.settings, p, { ts: now() }); this.save(); Sync.push('settings', 'v', this.s.settings); applySettings(); },
  /* merge remote data: newest timestamp wins per record */
  merge(name, data) {
    let changed = false;
    const mergeMap = (local, remote) => {
      for (const k in remote) { const r = remote[k]; if (!r) continue; const l = local[k]; if (!l || (r.ts || 0) > (l.ts || 0)) { local[k] = r; changed = true; } }
    };
    if (name.startsWith('ans')) mergeMap(this.s.ans, data);
    else if (name.startsWith('meta')) { ['marks', 'notes', 'hl', 'dec'].forEach(k => data[k] && mergeMap(this.s[k], data[k])); }
    else if (name === 'tests') {
      for (const id in data) {
        const r = data[id], l = this.s.tests[id];
        if (P.test && P.test.id === id) continue; // don't disturb the test being taken right now
        if (!l || (r.ts || 0) > (l.ts || 0)) { this.s.tests[id] = r; changed = true; }
      }
    } else if (name === 'settings' && data.v && (data.v.ts || 0) > (this.s.settings.ts || 0)) { this.s.settings = data.v; changed = true; applySettings(); }
    if (changed) this.save();
    return changed;
  }
};

/* ======================= stats ======================= */
function statsFor(filterFn) {
  let total = 0, used = 0, c = 0, w = 0, nk = 0;
  for (const q of DB.list) {
    if (filterFn && !filterFn(q)) continue;
    if (!visible(q)) continue;
    total++;
    const a = Store.s.ans[q.id];
    if (a) { used++; const x = corr(q); if (x === true) c++; else if (x === false) w++; else nk++; }
  }
  return { total, used, c, w, nk, pc: pct(c, c + w) };
}

/* ======================= settings / theme ======================= */
function applySettings() {
  const st = Store.s.settings;
  document.documentElement.classList.toggle('dark', !!st.dark);
  document.documentElement.style.setProperty('--fs', (st.fs || 16) + 'px');
}

/* ======================= router & shell ======================= */
const NAV = [['home', 'Dashboard'], ['create', 'Create Test'], ['tests', 'Previous Tests'], ['perf', 'Performance'], ['search', 'Search'], ['notes', 'Notebook'], ['review', 'Review Queue'], ['settings', 'Settings & Sync']];
function shell(active, inner) {
  const links = NAV.map(([k, l]) => `<a class="nav ${k === active ? 'on' : ''}" href="#/${k}">${l}</a>`).join('');
  return `<div class="shell">
    <aside class="side"><div class="logo">TUS<span>QBank</span></div>${links}<div class="grow"></div><div class="sync" id="syncBadge"></div></aside>
    <div class="topbar-m"><div class="logo">TUS<span>QBank</span></div><button id="mnavBtn" aria-label="Menu">☰</button></div>
    <nav class="mnav" id="mnav">${NAV.map(([k, l]) => `<a class="${k === active ? 'on' : ''}" href="#/${k}">${l}</a>`).join('')}</nav>
    <main class="main">${inner}</main></div>`;
}
function syncBadge() {
  const el = $('#syncBadge'); if (!el) return;
  const map = { off: 'Offline mode (this device only)', loading: 'Connecting…', signedout: 'Cloud sync: <b>not signed in</b>', syncing: 'Syncing…', synced: 'Synced ✓ <b>' + esc(Sync.user && (Sync.user.email || Sync.user.displayName) || '') + '</b>', error: 'Sync error — will retry', unavailable: 'Cloud unavailable (offline)' };
  el.innerHTML = map[Sync.status] || '';
}
function route() {
  if (P.test) return; // player is open
  const [, page, arg] = (location.hash || '#/home').split('/');
  const R = { home: Home, create: Create, tests: Tests, perf: Perf, search: Search, notes: Notebook, settings: Settings, test: TestResult, review: Review };
  (R[page] || Home)(arg);
  const b = $('#mnavBtn'); if (b) b.onclick = () => $('#mnav').classList.toggle('open');
  syncBadge();
  window.scrollTo(0, 0);
}
const render = (active, html) => { $('#app').innerHTML = shell(active, html); };

/* ======================= pages ======================= */
function Home() {
  const all = statsFor();
  const expl = Object.values(DB.explained).reduce((a, b) => a + b, 0);
  const active = Store.tests().filter(t => t.status === 'active');
  const recent = Store.tests().slice(0, 5);
  const subjRows = DB.subjects.map(s => {
    const st = statsFor(q => q.S === s);
    const ex = DB.explained[DB.slugOf[s]] || 0;
    return `<tr class="click" data-s="${esc(s)}"><td>${esc(s)} ${ex ? `<span class="pill ok">${ex} explained</span>` : ''}</td><td>${st.total}</td>
      <td style="width:28%"><div class="bar"><i class="c" style="width:${pct(st.c, st.total)}%"></i><i class="w" style="width:${pct(st.w, st.total)}%"></i><i class="o" style="width:${pct(st.nk, st.total)}%"></i></div></td>
      <td>${st.used ? st.pc + '%' : '—'}</td></tr>`;
  }).join('');
  render('home', `
    <h1>Dashboard</h1><p class="sub">TUS past questions 2001–2023 · questions and answer keys exactly as in your source documents.</p>
    <div class="grid g4">
      <div class="card stat"><div class="v">${all.total.toLocaleString()}</div><div class="l">Questions in bank</div></div>
      <div class="card stat"><div class="v">${all.used.toLocaleString()}</div><div class="l">Used (${pct(all.used, all.total)}%)</div></div>
      <div class="card stat"><div class="v">${all.c + all.w ? all.pc + '%' : '—'}</div><div class="l">Correct (${all.c} / ${all.c + all.w})</div></div>
      <div class="card stat"><div class="v">${expl}</div><div class="l">With added explanations</div></div>
    </div>
    <div class="row" style="margin:18px 0">
      <a class="btn pri" href="#/create">+ Create a new test</a>
      ${active.length ? `<button class="btn" id="resumeBtn">Resume: ${esc(active[0].name)} (${Object.keys(active[0].resp || {}).length}/${active[0].qids.length})</button>` : ''}
    </div>
    <div class="grid g2">
      <div class="card"><h3 style="margin-top:0">Subjects</h3>
        <table class="t"><thead><tr><th>Subject</th><th>Qs</th><th>Progress</th><th>Correct</th></tr></thead><tbody>${subjRows}</tbody></table></div>
      <div class="card"><h3 style="margin-top:0">Recent tests</h3>
        ${recent.length ? `<table class="t"><tbody>${recent.map(t => testRow(t)).join('')}</tbody></table>` : '<p class="muted">No tests yet. Create your first test to start.</p>'}
      </div>
    </div>`);
  const rb = $('#resumeBtn'); if (rb) rb.onclick = () => openTest(active[0].id);
  $$('tr[data-s]').forEach(tr => tr.onclick = () => { Create.preset = { subjects: [tr.dataset.s] }; location.hash = '#/create'; });
  bindTestRows();
}
function testScore(t) {
  let c = 0, w = 0, o = 0, nk = 0;
  t.qids.forEach(id => { const q = DB.byId[id]; const r = (t.resp || {})[id]; if (!q) return; if (!scorable(q)) { nk++; return; } if (!r) o++; else if (r === effKey(q)) c++; else w++; });
  return { c, w, o, nk, pc: pct(c, c + w + o) };
}
function testRow(t) {
  const sc = testScore(t);
  const st = t.status === 'active' ? `<span class="pill warn">In progress ${Object.keys(t.resp || {}).length}/${t.qids.length}</span>` : `<span class="pill ${sc.pc >= 60 ? 'ok' : 'bad'}">${sc.pc}%</span>`;
  return `<tr class="click" data-t="${t.id}"><td><b>${esc(t.name)}</b><div class="muted" style="font-size:12px">${fmtDate(t.created)} · ${t.mode === 'timed' ? 'Timed' : 'Tutor'} · ${t.qids.length} Qs</div></td><td style="text-align:right">${st}</td></tr>`;
}
function bindTestRows() {
  $$('tr[data-t]').forEach(tr => tr.onclick = () => { const t = Store.s.tests[tr.dataset.t]; if (t.status === 'active') openTest(t.id); else location.hash = '#/test/' + t.id; });
}

/* ---------- Create test ---------- */
function Create() {
  const pre = Create.preset || {}; Create.preset = null;
  const f = Create.f = Create.f || { mode: 'tutor', pool: 'unused', sub: new Set(), top: new Set(), y0: DB.years[0], y1: DB.years[DB.years.length - 1], sec: 'all', n: 40, sec_per_q: 90, keyed: true, explOnly: false };
  if (pre.subjects) { f.sub = new Set(pre.subjects); f.top = new Set(); }
  const subjHtml = DB.subjects.map(s => {
    const tops = Object.keys(DB.tree[s] || {});
    return `<div class="subj" data-s="${esc(s)}">
      <label class="chk"><input type="checkbox" class="cs" value="${esc(s)}"><span>${esc(s)}</span><button type="button" class="tog">▾ subtopics</button><span class="cnt" data-cs="${esc(s)}"></span></label>
      <div class="subt">${tops.map(t => `<label class="chk"><input type="checkbox" class="ct" value="${esc(s + '|' + t)}"><span>${esc(t)}</span><span class="cnt" data-ct="${esc(s + '|' + t)}"></span></label>`).join('')}</div></div>`;
  }).join('');
  const yOpts = sel => DB.years.map(y => `<option ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
  render('create', `
    <h1>Create Test</h1><p class="sub">Build a custom block from the TUS bank.</p>
    <div class="card">
      <div class="row" style="gap:28px;align-items:flex-start">
        <div class="field"><label>Mode</label><div class="seg" id="mode"><button data-v="tutor">Tutor</button><button data-v="timed">Timed</button></div></div>
        <div class="field"><label>Question pool</label><div class="seg" id="pool">
          <button data-v="unused">Unused</button><button data-v="incorrect">Incorrect</button><button data-v="marked">Marked</button><button data-v="correct">Correct</button><button data-v="all">All</button></div></div>
        <div class="field"><label>Section</label><div class="seg" id="sec"><button data-v="all">Both</button><button data-v="B">Basic</button><button data-v="C">Clinical</button></div></div>
      </div>
      <div class="row" style="gap:28px">
        <div class="field"><label>Years</label><div class="row"><select id="y0">${yOpts(f.y0)}</select> to <select id="y1">${yOpts(f.y1)}</select></div></div>
        <div class="field"><label>Number of questions</label><input type="number" id="n" min="1" max="300" value="${f.n}" style="width:110px"></div>
        <div class="field" id="spqWrap"><label>Seconds per question (timed)</label><input type="number" id="spq" min="20" max="600" value="${f.sec_per_q}" style="width:110px"></div>
      </div>
      <div class="row" style="gap:20px">
        <label class="chk"><input type="checkbox" id="explOnly" ${f.explOnly ? 'checked' : ''}> Only questions with explanations</label>
        ${focusOn() ? '<span class="muted">Focus mode is on — only scored, verified-key questions are used (change in Settings).</span>' : `<label class="chk"><input type="checkbox" id="keyed" ${f.keyed ? 'checked' : ''}> Scored questions only (skip recall, no-key, figure-missing and items under review)</label>`}
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="row"><h3 style="margin:0">Subjects</h3><span class="spacer"></span><button class="btn sm" id="selAll">Select all</button><button class="btn sm" id="selNone">Clear</button></div>
      <div class="subjects" style="margin-top:10px">${subjHtml}</div>
    </div>
    <div class="row" style="margin-top:16px"><div class="muted" id="avail"></div><span class="spacer"></span><button class="btn pri" id="go">Generate test</button></div>`);

  const segBind = (id, key) => { const el = $('#' + id); const set = () => $$('button', el).forEach(b => b.classList.toggle('on', b.dataset.v === f[key])); $$('button', el).forEach(b => b.onclick = () => { f[key] = b.dataset.v; set(); update(); }); set(); };
  segBind('mode', 'mode'); segBind('pool', 'pool'); segBind('sec', 'sec');
  $$('.cs').forEach(c => { c.checked = f.sub.has(c.value); c.onchange = () => { if (c.checked) f.sub.add(c.value); else f.sub.delete(c.value); $$('.ct', c.closest('.subj')).forEach(x => { x.checked = false; f.top.delete(x.value); }); update(); }; });
  $$('.ct').forEach(c => { c.checked = f.top.has(c.value); c.onchange = () => { if (c.checked) f.top.add(c.value); else f.top.delete(c.value); const s = c.value.split('|')[0]; const cs = $(`.cs[value="${CSS.escape(s)}"]`); if (c.checked) { cs.checked = false; f.sub.delete(s); } update(); }; });
  $$('.tog').forEach(b => b.onclick = e => { e.preventDefault(); b.closest('.subj').classList.toggle('open'); });
  $$('.subj').forEach(d => { if ($$('.ct', d).some(x => x.checked)) d.classList.add('open'); });
  $('#selAll').onclick = () => { f.sub = new Set(DB.subjects); f.top.clear(); $$('.cs').forEach(c => c.checked = true); $$('.ct').forEach(c => c.checked = false); update(); };
  $('#selNone').onclick = () => { f.sub.clear(); f.top.clear(); $$('.cs,.ct').forEach(c => c.checked = false); update(); };
  ['y0', 'y1', 'n', 'spq'].forEach(id => $('#' + id).oninput = () => { f.y0 = +$('#y0').value; f.y1 = +$('#y1').value; f.n = +$('#n').value; f.sec_per_q = +$('#spq').value; update(); });
  $('#explOnly').onchange = e => { f.explOnly = e.target.checked; update(); };
  if ($('#keyed')) $('#keyed').onchange = e => { f.keyed = e.target.checked; update(); };

  function baseOk(q) {
    if (q.y < f.y0 || q.y > f.y1) return false;
    if (f.sec !== 'all' && q.sec !== f.sec) return false;
    if ((focusOn() || f.keyed) && !scorable(q)) return false;
    if (f.explOnly && !hasExpl(q)) return false;
    const a = Store.s.ans[q.id];
    switch (f.pool) {
      case 'unused': return !a;
      case 'incorrect': return corr(q) === false;
      case 'correct': return corr(q) === true;
      case 'marked': return Store.marked(q.id);
    }
    return true;
  }
  function update() {
    $('#spqWrap').style.opacity = f.mode === 'timed' ? 1 : .4;
    const cntS = {}, cntT = {};
    DB.list.forEach(q => { if (!baseOk(q)) return; cntS[q.S] = (cntS[q.S] || 0) + 1; const k = q.S + '|' + q.T; cntT[k] = (cntT[k] || 0) + 1; });
    $$('[data-cs]').forEach(e => e.textContent = cntS[e.dataset.cs] || 0);
    $$('[data-ct]').forEach(e => e.textContent = cntT[e.dataset.ct] || 0);
    const pool = DB.list.filter(q => baseOk(q) && (f.sub.has(q.S) || f.top.has(q.S + '|' + q.T)));
    Create.pool = pool;
    $('#avail').innerHTML = `<b>${pool.length}</b> questions available with these filters`;
    $('#go').disabled = !pool.length || !(f.n > 0);
  }
  update();
  $('#go').onclick = () => {
    const pick = shuffle(Create.pool.slice()).slice(0, Math.min(f.n, Create.pool.length));
    const subjNames = [...new Set(pick.map(q => q.S))];
    const t = { id: uid(), name: (subjNames.length === 1 ? subjNames[0] : subjNames.length + ' subjects') + ' · ' + new Date().toLocaleDateString(), created: now(), mode: f.mode, secPerQ: f.sec_per_q || 90, qids: pick.map(q => q.id), ix: 0, resp: {}, strike: {}, done: {}, time: {}, elapsed: 0, status: 'active' };
    Store.putTest(t);
    openTest(t.id);
  };
}

/* ---------- Previous tests ---------- */
function Tests() {
  const ts = Store.tests();
  render('tests', `<h1>Previous Tests</h1><p class="sub">Resume suspended blocks or review completed ones.</p>
    <div class="card">${ts.length ? `<table class="t"><tbody>${ts.map(t => testRow(t)).join('')}</tbody></table>` : '<p class="muted">No tests yet.</p>'}</div>`);
  bindTestRows();
}
function TestResult(id) {
  const t = Store.s.tests[id];
  if (!t || t.deleted) { location.hash = '#/tests'; return; }
  const sc = testScore(t);
  const totalT = Object.values(t.time || {}).reduce((a, b) => a + b, 0);
  const rows = t.qids.map((qid, i) => {
    const q = DB.byId[qid]; if (!q) return '';
    const r = (t.resp || {})[qid];
    const st = !scorable(q) ? '<span class="pill warn">unscored</span>' : !r ? '<span class="pill">omitted</span>' : r === effKey(q) ? '<span class="pill ok">correct</span>' : '<span class="pill bad">incorrect</span>';
    return `<tr class="click" data-i="${i}"><td>${i + 1}</td><td>${st}</td><td>${esc(q.S)}<div class="muted" style="font-size:12px">${esc(q.T)}</div></td><td>${r || '—'} / ${effKey(q) || '—'}</td><td>${fmtTime((t.time || {})[qid] || 0)}</td><td>${Store.marked(qid) ? '⚑' : ''}</td></tr>`;
  }).join('');
  render('tests', `<div class="row"><h1 style="flex:1">${esc(t.name)}</h1><button class="btn danger sm" id="delT">Delete</button></div>
    <p class="sub">${fmtDate(t.created)} · ${t.mode === 'timed' ? 'Timed' : 'Tutor'} mode · total time ${fmtTime(totalT)}</p>
    <div class="grid g4">
      <div class="card stat"><div class="v">${sc.pc}%</div><div class="l">Score</div></div>
      <div class="card stat"><div class="v" style="color:var(--ok)">${sc.c}</div><div class="l">Correct</div></div>
      <div class="card stat"><div class="v" style="color:var(--bad)">${sc.w}</div><div class="l">Incorrect</div></div>
      <div class="card stat"><div class="v">${sc.o}</div><div class="l">Omitted${sc.nk ? ` · ${sc.nk} unscored` : ''}</div></div>
    </div>
    <div class="row" style="margin:16px 0"><button class="btn pri" id="revAll">Review all</button><button class="btn" id="revWrong">Review incorrect & omitted</button><button class="btn" id="retake">New test from incorrect</button></div>
    <div class="card"><table class="t"><thead><tr><th>#</th><th>Result</th><th>Subject</th><th>You / Key</th><th>Time</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`);
  $$('tr[data-i]').forEach(tr => tr.onclick = () => openTest(t.id, { review: true, ix: +tr.dataset.i }));
  $('#revAll').onclick = () => openTest(t.id, { review: true, ix: 0 });
  $('#revWrong').onclick = () => { const ids = t.qids.filter(id => { const q = DB.byId[id]; return q && scorable(q) && t.resp[id] !== effKey(q); }); if (!ids.length) return toast('Nothing to review — all correct!'); openTest(t.id, { review: true, ix: t.qids.indexOf(ids[0]), only: ids }); };
  $('#retake').onclick = () => { const ids = t.qids.filter(id => { const q = DB.byId[id]; return q && scorable(q) && t.resp[id] !== effKey(q); }); if (!ids.length) return toast('No incorrect questions in this test.'); const n = { id: uid(), name: 'Retake · ' + t.name, created: now(), mode: 'tutor', secPerQ: t.secPerQ, qids: shuffle(ids), ix: 0, resp: {}, strike: {}, done: {}, time: {}, elapsed: 0, status: 'active' }; Store.putTest(n); openTest(n.id); };
  $('#delT').onclick = () => confirmBox('Delete this test?', 'Your answers stay in Performance; only this test record is removed.', () => { Store.delTest(t.id); location.hash = '#/tests'; });
}

/* ---------- Performance ---------- */
function Perf() {
  const rows = DB.subjects.map(s => {
    const st = statsFor(q => q.S === s);
    const tops = Object.keys(DB.tree[s]).map(t => { const x = statsFor(q => q.S === s && q.T === t); return `<tr class="sub-${DB.slugOf[s]} hidden"><td style="padding-left:28px">${esc(t)}</td><td>${x.total}</td><td>${x.used}</td><td>${x.c}</td><td>${x.w}</td><td>${x.c + x.w ? x.pc + '%' : '—'}</td></tr>`; }).join('');
    return `<tr class="click" data-sl="${DB.slugOf[s]}"><td><b>▸ ${esc(s)}</b></td><td>${st.total}</td><td>${st.used}</td><td>${st.c}</td><td>${st.w}</td><td><div class="row" style="gap:8px"><div class="bar" style="width:90px"><i class="c" style="width:${st.pc}%"></i></div>${st.c + st.w ? st.pc + '%' : '—'}</div></td></tr>${tops}`;
  }).join('');
  const all = statsFor();
  const byYear = DB.years.map(y => { const x = statsFor(q => q.y === y); return `<tr><td>${y}</td><td>${x.total}</td><td>${x.used}</td><td>${x.c + x.w ? x.pc + '%' : '—'}</td></tr>`; }).join('');
  render('perf', `<h1>Performance</h1><p class="sub">Based on your latest answer to each question.</p>
    <div class="grid g4">
      <div class="card stat"><div class="v">${all.c + all.w ? all.pc + '%' : '—'}</div><div class="l">Overall correct</div></div>
      <div class="card stat"><div class="v">${all.used}</div><div class="l">Questions used</div></div>
      <div class="card stat"><div class="v" style="color:var(--ok)">${all.c}</div><div class="l">Correct</div></div>
      <div class="card stat"><div class="v" style="color:var(--bad)">${all.w}</div><div class="l">Incorrect</div></div>
    </div>
    <h2>By subject (tap to see subtopics)</h2>
    <div class="card"><table class="t"><thead><tr><th>Subject</th><th>Total</th><th>Used</th><th>Correct</th><th>Incorrect</th><th>% correct</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h2>By exam year</h2>
    <div class="card"><table class="t"><thead><tr><th>Year</th><th>Total</th><th>Used</th><th>% correct</th></tr></thead><tbody>${byYear}</tbody></table></div>`);
  $$('tr[data-sl]').forEach(tr => tr.onclick = () => $$('.sub-' + tr.dataset.sl).forEach(r => r.classList.toggle('hidden')));
}

/* ---------- Search ---------- */
function Search() {
  render('search', `<h1>Search</h1><p class="sub">Search question text and options across all 9,442 questions.</p>
    <div class="card"><div class="row"><input id="sq" type="search" placeholder="e.g. surfactant, Brown-Séquard, digoxin…" style="flex:1;border:1px solid var(--line);border-radius:8px;padding:10px 12px;background:var(--panel)"><select id="ss" style="border:1px solid var(--line);border-radius:8px;padding:9px;background:var(--panel)"><option value="">All subjects</option>${DB.subjects.map(s => `<option>${esc(s)}</option>`).join('')}</select></div></div>
    <div id="sres" style="margin-top:14px"></div>`);
  const run = () => {
    const term = $('#sq').value.trim().toLowerCase(), subj = $('#ss').value;
    Search.last = { term, subj };
    if (term.length < 3) { $('#sres').innerHTML = '<p class="muted">Type at least 3 letters.</p>'; return; }
    const res = DB.list.filter(q => visible(q) && (!subj || q.S === subj) && (q.st.join(' ') + ' ' + q.o.map(o => o[1]).join(' ')).toLowerCase().includes(term));
    Search.res = res.map(q => q.id);
    $('#sres').innerHTML = `<p class="muted">${res.length} result${res.length === 1 ? '' : 's'}${res.length > 200 ? ' (showing first 200)' : ''}</p>` +
      res.slice(0, 200).map(q => `<div class="qcard" data-id="${q.id}"><div class="l">${esc(q.L)} · ${esc(q.S)} · ${esc(q.T)} ${corr(q) === true ? '<span class="pill ok">correct</span>' : corr(q) === false ? '<span class="pill bad">incorrect</span>' : ''}${revOf(q.id) && !scorable(q) ? ' <span class="pill warn">unscored</span>' : ''}</div><div class="s">${esc(clean(q.st.join(' ')))}</div></div>`).join('');
    $$('.qcard', $('#sres')).forEach(c => c.onclick = () => browse(Search.res.slice(0, 200), Search.res.indexOf(c.dataset.id), 'Search: ' + term));
  };
  let t; $('#sq').oninput = () => { clearTimeout(t); t = setTimeout(run, 250); }; $('#ss').onchange = run;
  if (Search.last) { $('#sq').value = Search.last.term; $('#ss').value = Search.last.subj; run(); }
  $('#sq').focus();
}

/* ---------- Notebook ---------- */
function Notebook() {
  const ids = Object.keys(Store.s.notes).filter(id => Store.note(id) && DB.byId[id]).sort((a, b) => Store.s.notes[b].ts - Store.s.notes[a].ts);
  const marked = Object.keys(Store.s.marks).filter(id => Store.marked(id) && DB.byId[id]);
  render('notes', `<h1>Notebook</h1><p class="sub">Your notes and marked questions.</p>
    <div class="row" style="margin-bottom:12px">${marked.length ? `<button class="btn" id="revMarked">Practice ${marked.length} marked questions</button>` : ''}</div>
    ${ids.length ? ids.map(id => { const q = DB.byId[id]; return `<div class="qcard" data-id="${id}"><div class="l">${esc(q.L)} · ${esc(q.S)}</div><div class="s"><b>Note:</b> ${esc(Store.note(id))}</div></div>`; }).join('') : '<div class="card muted">No notes yet. Use the Notes button while answering questions.</div>'}`);
  $$('.qcard').forEach(c => c.onclick = () => browse(ids, ids.indexOf(c.dataset.id), 'Notebook'));
  const rm = $('#revMarked'); if (rm) rm.onclick = () => browse(marked, 0, 'Marked questions');
}

/* ---------- Settings ---------- */
function Settings() {
  const st = Store.s.settings;
  const cloud = !Sync.enabled ? `<p>Cloud sync is <b>not configured</b>. The app works fully offline and saves progress on this device.</p>
      <p class="muted">To continue the same tests on laptop, iPad and phone, follow <b>Step 3 of SETUP-GUIDE.md</b> (free Firebase project) and paste the config into <code>config.js</code>.</p>`
    : Sync.user ? `<p>Signed in as <b>${esc(Sync.user.email || Sync.user.displayName)}</b>. Progress, tests, notes and highlights sync automatically.</p><button class="btn" id="signOut">Sign out</button>`
      : `<p>Sign in with the same account on every device to keep progress in sync.</p>
        <div class="row"><button class="btn pri" id="gIn">Sign in with Google</button></div>
        <div style="margin-top:14px;max-width:360px"><div class="field"><label>or Email</label><input type="email" id="em" autocomplete="username"></div>
        <div class="field"><label>Password</label><input type="password" id="pw" autocomplete="current-password"></div>
        <div class="row"><button class="btn" id="eIn">Sign in</button><button class="btn" id="eUp">Create account</button></div></div>`;
  render('settings', `<h1>Settings & Sync</h1><p class="sub">Status: <span id="stline"></span></p>
    <div class="card"><h3 style="margin-top:0">Cloud sync</h3>${cloud}</div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Focus mode</h3>
      <label class="chk"><input type="checkbox" id="focus" ${focusOn() ? 'checked' : ''}> Hide flagged / unscored questions everywhere (tests, search, statistics). They stay available in the Review Queue and nothing is deleted.</label></div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Appearance</h3>
      <div class="row"><label class="chk"><input type="checkbox" id="dark" ${st.dark ? 'checked' : ''}> Dark mode</label>
      <span class="spacer"></span>Font size <button class="btn sm" id="fsm">A−</button><b id="fsv">${st.fs}</b><button class="btn sm" id="fsp">A+</button></div></div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Backup (works without any account)</h3>
      <p class="muted">Export a file with all your progress, then import it on another device — useful before sync is set up.</p>
      <div class="row"><button class="btn" id="exp">Export backup</button><label class="btn">Import backup<input type="file" id="imp" accept=".json,application/json" hidden></label><span class="spacer"></span><button class="btn danger" id="reset">Reset all progress</button></div></div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">About this bank</h3>
      <p>Source: <b>TUS 2001–2021</b> (8,722 questions) and <b>TUS 2022–2023</b> (720 questions) subject-organized documents. Question text, options and answer keys are shown exactly as in the source (the source itself is a machine translation, so some wording is imperfect). Flagged items (2015 recall lists, items without a key, missing figures, broken or disputed items) are not scored; with Focus mode on they are hidden outside the Review Queue.</p>
      <p>Explanations are <b>added content</b> written for study, clearly labelled and kept separate from the source. Currently explained: ${Object.entries(DB.explained).map(([k, v]) => `${esc(DB.subjects.find(s => DB.slugOf[s] === k))} (${v})`).join(', ') || 'none'}.</p>
      <p class="muted">Lab values are a study reference modelled on the standard USMLE lab sheet.</p></div>`);
  const stl = () => { const el = $('#stline'); if (el) el.textContent = { off: 'offline mode', loading: 'connecting…', signedout: 'not signed in', syncing: 'syncing…', synced: 'synced', error: 'error: ' + Sync.error, unavailable: 'cloud unavailable right now (' + Sync.error + ')' }[Sync.status] || Sync.status; };
  stl(); Settings.stl = stl;
  const err = e => toast(e.message || String(e), 4000);
  if ($('#gIn')) $('#gIn').onclick = () => Sync.signInGoogle().catch(err);
  if ($('#eIn')) $('#eIn').onclick = () => Sync.signInEmail($('#em').value, $('#pw').value).catch(err);
  if ($('#eUp')) $('#eUp').onclick = () => Sync.signUpEmail($('#em').value, $('#pw').value).catch(err);
  if ($('#signOut')) $('#signOut').onclick = () => Sync.signOut().then(route);
  $('#dark').onchange = e => Store.setSettings({ dark: e.target.checked });
  $('#focus').onchange = e => { Store.setSettings({ focus: e.target.checked }); toast(e.target.checked ? 'Focus mode on' : 'Focus mode off'); };
  $('#fsm').onclick = () => { Store.setSettings({ fs: Math.max(12, st.fs - 1) }); $('#fsv').textContent = Store.s.settings.fs; };
  $('#fsp').onclick = () => { Store.setSettings({ fs: Math.min(24, st.fs + 1) }); $('#fsv').textContent = Store.s.settings.fs; };
  $('#exp').onclick = () => { const b = new Blob([JSON.stringify(Store.s)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'tusqbank-backup-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); };
  $('#imp').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(txt => { const d = JSON.parse(txt); ['ans', 'meta', 'tests'].forEach(n => Store.merge(n, n === 'meta' ? { marks: d.marks, notes: d.notes, hl: d.hl, dec: d.dec } : d[n] || {})); Store.saveNow(); if (Sync.user) Sync.pushAll(Store.s); toast('Backup imported and merged.'); route(); }).catch(() => toast('That file is not a valid backup.')); };
  $('#reset').onclick = () => confirmBox('Reset all progress?', 'This deletes answers, tests, notes and highlights on this device. If cloud sync is on, synced data is kept in the cloud and will return when you sign in again.', () => { localStorage.removeItem(KEY); location.reload(); });
}

function confirmBox(title, body, ok, okLabel = 'Confirm') {
  $('#modalRoot').innerHTML = `<div class="modal-bg"><div class="modal"><h3>${esc(title)}</h3><p class="muted">${esc(body)}</p><div class="row" style="justify-content:flex-end"><button class="btn" id="mNo">Cancel</button><button class="btn pri" id="mOk">${esc(okLabel)}</button></div></div></div>`;
  $('#mNo').onclick = () => $('#modalRoot').innerHTML = '';
  $('#mOk').onclick = () => { $('#modalRoot').innerHTML = ''; ok(); };
}

/* ======================= test player ======================= */
const P = { test: null, review: false, only: null, timer: null, qStart: 0, panels: {} };

function browse(ids, ix, name) {
  const t = { id: 'browse', ephemeral: true, name, created: now(), mode: 'tutor', secPerQ: 90, qids: ids, ix: Math.max(0, ix), resp: {}, strike: {}, done: {}, time: {}, elapsed: 0, status: 'active' };
  Store.s.tests.browse = t;
  openTest('browse');
}
function openTest(id, opt = {}) {
  const t = Store.s.tests[id]; if (!t) return;
  t.resp = t.resp || {}; t.strike = t.strike || {}; t.done = t.done || {}; t.time = t.time || {};
  P.test = t; P.review = !!opt.review || t.status === 'done'; P.only = opt.only || null;
  if (opt.ix != null) t.ix = opt.ix;
  $('#app').innerHTML = `<div class="player" id="player">
    <div class="ptop">
      <button class="ib" id="pList">${ICON.menu}<span>Items</span></button>
      <div class="qn" id="pQn"></div>
      <button class="ib flag" id="pFlag">${ICON.flag}<span>Mark</span></button>
      <button class="ib" id="pPrev">${ICON.prev}<span>Previous</span></button>
      <button class="ib" id="pNext">${ICON.next}<span>Next</span></button>
      <span class="spacer"></span>
      <div class="timer" id="pTimer"></div>
      <button class="ib" id="pLab">${ICON.lab}<span>Lab values</span></button>
      <button class="ib" id="pCalc">${ICON.calc}<span>Calculator</span></button>
      <button class="ib" id="pNote">${ICON.note}<span>Notes</span></button>
      <button class="ib" id="pFont">${ICON.aa}<span>Text size</span></button>
      <button class="ib" id="pDark">${ICON.moon}<span>Theme</span></button>
      ${P.review || t.ephemeral ? `<button class="ib" id="pExit">${ICON.stop}<span>Exit</span></button>` : `<button class="ib" id="pSusp">${ICON.pause}<span>Suspend</span></button><button class="ib" id="pEnd">${ICON.stop}<span>End block</span></button>`}
    </div>
    <div class="pbody"><nav class="qlist" id="pQl"></nav><div class="pmain" id="pMain"></div></div></div>`;
  $('#pList').onclick = () => $('#pQl').classList.toggle('show');
  $('#pFlag').onclick = toggleMark;
  $('#pPrev').onclick = () => go(-1);
  $('#pNext').onclick = () => go(1);
  $('#pLab').onclick = () => panel('labs');
  $('#pCalc').onclick = () => panel('calc');
  $('#pNote').onclick = () => panel('notes');
  $('#pFont').onclick = () => { const fs = Store.s.settings.fs >= 22 ? 14 : Store.s.settings.fs + 2; Store.setSettings({ fs }); };
  $('#pDark').onclick = () => Store.setSettings({ dark: !Store.s.settings.dark });
  if ($('#pSusp')) $('#pSusp').onclick = suspend;
  if ($('#pEnd')) $('#pEnd').onclick = endBlock;
  if ($('#pExit')) $('#pExit').onclick = exitPlayer;
  document.onkeydown = keys;
  P.qStart = now();
  clearInterval(P.timer); P.timer = setInterval(tick, 1000);
  showQ();
}
const visIds = () => P.only || P.test.qids;
function curId() { return P.test.qids[P.test.ix]; }
function tick() {
  const t = P.test; if (!t || P.review) { if (t) $('#pTimer').textContent = ''; return; }
  const id = curId();
  t.time[id] = (t.time[id] || 0) + 1;
  t.elapsed = (t.elapsed || 0) + 1;
  if (t.mode === 'timed') {
    const left = t.qids.length * t.secPerQ - t.elapsed;
    $('#pTimer').textContent = 'Block time remaining ' + fmtTime(left);
    if (left <= 0) { finishBlock(); return; }
  } else $('#pTimer').textContent = 'Elapsed ' + fmtTime(t.elapsed);
  if (t.elapsed % 15 === 0) persist();
}
function persist() { if (P.test.ephemeral) { Store.save(); return; } Store.putTest(P.test); }
function revealed(id) { return P.review || (P.test.mode === 'tutor' && P.test.done[id]); }

function renderList() {
  const t = P.test;
  $('#pQl').innerHTML = t.qids.map((id, i) => {
    if (P.only && !P.only.includes(id)) return '';
    const q = DB.byId[id]; const r = t.resp[id];
    let cls = r ? 'ans' : '';
    if (q && r && revealed(id) && q.k) cls = r === q.k ? 'ok' : 'bad';
    return `<button data-i="${i}" class="${cls} ${i === t.ix ? 'cur' : ''}"><span class="d"></span>${i + 1}${Store.marked(id) ? '<span class="f">⚑</span>' : ''}</button>`;
  }).join('');
  $$('#pQl button').forEach(b => b.onclick = () => { P.test.ix = +b.dataset.i; $('#pQl').classList.remove('show'); showQ(); });
  const cur = $('#pQl .cur'); if (cur) cur.scrollIntoView({ block: 'nearest' });
}

function highlightHtml(text, ranges) {
  if (!ranges.length) return esc(text);
  const rs = ranges.slice().sort((a, b) => a[0] - b[0]); let out = '', pos = 0;
  rs.forEach(([s, e]) => { s = Math.max(s, pos); if (e <= s) return; out += esc(text.slice(pos, s)) + '<mark>' + esc(text.slice(s, e)) + '</mark>'; pos = e; });
  return out + esc(text.slice(pos));
}

async function showQ() {
  const t = P.test, id = curId(), q = DB.byId[id];
  if (!q) { $('#pMain').innerHTML = '<div class="qpane">This question is not in the bank.</div>'; return; }
  P.qStart = now();
  const vis = visIds(); const pos = vis.indexOf(id);
  $('#pQn').textContent = `Item ${(P.only ? pos : t.ix) + 1} of ${P.only ? vis.length : t.qids.length}`;
  $('#pFlag').classList.toggle('on', Store.marked(id));
  $('#pFlag').querySelector('span').textContent = Store.marked(id) ? 'Marked' : 'Mark';
  renderList();
  const rev = revealed(id);
  const stemLines = rev ? q.st : q.st.filter(l => !RECALL_ANS.test(l));
  const hiddenAns = q.st.filter(l => RECALL_ANS.test(l));
  const stemText = clean(stemLines.join('\n'));
  const strike = t.strike[id] || [];
  const r = t.resp[id];
  const optsHtml = (q.o || []).map(o => {
    const L = o[0];
    let cls = '';
    const sk = scorable(q);
    if (rev && sk) { if (L === effKey(q)) cls = 'correct'; else if (L === r) cls = 'wrong'; }
    else if (rev && q.k && L === q.k) cls = 'srckey' + (L === r ? ' chosen' : '');
    else if (rev && L === r) cls = 'chosen';
    else if (L === r) cls = 'chosen';
    if (strike.includes(L)) cls += ' struck';
    if (rev) cls += ' locked';
    return `<div class="opt ${cls}" data-l="${L}" role="button" tabindex="0"><span class="lt">${L}</span><span class="tx">${esc(optText(o))}</span>${rev ? '' : `<button class="sx" data-sx="${L}" title="Strike out (or right-click)">✕</button>`}</div>`;
  }).join('');
  const canSubmit = !rev && t.mode === 'tutor';
  const noOpts = !playable(q);
  $('#pMain').className = 'pmain' + (rev ? ' split' : '');
  $('#pMain').innerHTML = `<div class="qpane">
      <div class="qlabel">${esc(q.L)}${rev ? ` · ${esc(q.S)} · ${esc(q.T)}` : ''} ${!scorable(q) ? `<span class="pill warn" title="${esc(unscoredWhy(q))}">unscored</span>` : ''}</div>
      ${(() => { const rv = revOf(q.id); if (!rv) return ''; if (rv.f.includes('FIG')) return '<div class="note-box fig">Figure missing in source — this item refers to an image that is not in the TUS document. It is not scored.</div>'; if (rv.f.includes('FIGP')) return '<div class="note-box fig">This item may refer to a figure/ECG/X-ray that is not in the source (pending check). It is not scored until checked.</div>'; return ''; })()}
      <div class="stem" id="stem">${highlightHtml(stemText, Store.hl(id))}</div>
      ${noOpts ? `<div class="note-box">This item has no answer options in the source (recall-format). ${hiddenAns.length && !rev ? 'Use “Reveal” to see the answer recorded in the source.' : ''}</div>` : `<div class="opts" id="opts">${optsHtml}</div>`}
      <div class="pfoot">
        ${canSubmit ? `<button class="btn pri" id="pSubmit" ${!r && !noOpts ? 'disabled' : ''}>${noOpts ? 'Reveal' : 'Submit'}</button>` : ''}
        ${!rev && t.mode === 'timed' && noOpts ? '' : ''}
        <span class="spacer"></span>
        <button class="btn sm" id="pClrHl" title="Remove highlights">${ICON.hl.replace('<svg', '<svg width="14" height="14"')} Clear highlights</button>
      </div>
    </div>
    ${rev ? `<div class="epane" id="epane"><div class="muted">Loading explanation…</div></div>` : ''}`;
  // option events
  $$('.opt', $('#pMain')).forEach(el => {
    const L = el.dataset.l;
    el.onclick = e => { if (e.target.closest('.sx')) return; if (rev) return; choose(L); };
    el.oncontextmenu = e => { if (rev) return; e.preventDefault(); toggleStrike(L); };
    let lp; el.ontouchstart = () => { lp = setTimeout(() => { toggleStrike(L); lp = 'done'; }, 550); };
    el.ontouchend = e => { if (lp === 'done') e.preventDefault(); clearTimeout(lp); };
  });
  $$('.sx', $('#pMain')).forEach(b => b.onclick = e => { e.stopPropagation(); toggleStrike(b.dataset.sx); });
  if ($('#pSubmit')) $('#pSubmit').onclick = submit;
  $('#pClrHl').onclick = () => { Store.setHL(id, []); showQ(); };
  bindHighlight(id);
  $('#pMain').scrollTop = 0;
  if (rev) renderExpl(q);
  if (P.panels.notes) panel('notes', true);
}

function choose(L) {
  const t = P.test, id = curId();
  t.resp[id] = L; // in tutor mode it is recorded on Submit, in timed mode at the end of the block
  persist(); showQ();
}
function toggleStrike(L) {
  const t = P.test, id = curId();
  const s = new Set(t.strike[id] || []); s.has(L) ? s.delete(L) : s.add(L); t.strike[id] = [...s];
  persist(); showQ();
}
function recordAnswer(id) {
  const t = P.test, q = DB.byId[id], r = t.resp[id];
  if (!q) return;
  if (!r && playable(q)) return; // omitted — don't overwrite history
  Store.setAns(id, r || null, scorable(q) ? r === effKey(q) : null, t.time[id] || 0);
}
function submit() {
  const t = P.test, id = curId();
  t.done[id] = 1;
  recordAnswer(id);
  persist(); showQ();
}
function go(d) {
  const t = P.test, vis = visIds();
  let pos = vis.indexOf(curId()) + d;
  if (pos < 0) return;
  if (pos >= vis.length) { if (!P.review && !t.ephemeral) endBlock(); else toast('Last question'); return; }
  t.ix = t.qids.indexOf(vis[pos]); persist(); showQ();
}
function toggleMark() { const id = curId(); Store.setMark(id, !Store.marked(id)); showQ(); }
function keys(e) {
  if (!P.test || e.target.matches('input,textarea')) return;
  const k = e.key.toUpperCase();
  if ('ABCDE'.includes(k) && k.length === 1 && !revealed(curId())) { if ($(`.opt[data-l="${k}"]`)) choose(k); }
  else if (e.key === 'ArrowRight' || (e.key === 'Enter' && revealed(curId()))) go(1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === 'Enter' && $('#pSubmit') && !$('#pSubmit').disabled) submit();
  else if (k === 'M') toggleMark();
}
function suspend() { persist(); Store.saveNow(); Sync.flush && Sync.flush(); exitPlayer(); toast('Test suspended — resume it from the Dashboard on any device.'); }
function endBlock() {
  const t = P.test; const left = t.qids.filter(id => !t.resp[id] && playable(DB.byId[id] || {})).length;
  confirmBox('End this block?', left ? `${left} question(s) are unanswered and will be counted as omitted.` : 'All questions answered.', finishBlock, 'End block');
}
function finishBlock() {
  const t = P.test;
  t.qids.forEach(id => { if (!t.done[id]) recordAnswer(id); });
  t.status = 'done'; t.finished = now();
  persist(); Store.saveNow();
  const id = t.id; closePlayer(); location.hash = '#/test/' + id; route();
}
function exitPlayer() { const t = P.test; if (t && !t.ephemeral) persist(); closePlayer(); if (/^#\/(create)?$/.test(location.hash) || !location.hash) history.replaceState(null, '', '#/home'); route(); }
function closePlayer() {
  clearInterval(P.timer); document.onkeydown = null; document.onselectionchange = null;
  if (P.test && P.test.ephemeral) delete Store.s.tests.browse;
  P.test = null; P.only = null; Object.keys(P.panels).forEach(k => { const el = P.panels[k]; el && el.remove(); }); P.panels = {};
  hideHlBar(); Store.save();
}

/* ---------- reviewer decision (stored separately from the source; synced) ---------- */
function reviewBox(q) {
  const rv = revOf(q.id); if (!rv || !playable(q) || !rv.f.some(x => BLOCKING.includes(x))) return '';
  const dc = decOf(q.id), alt = rv.prop || rv.sug;
  const cur = !dc ? 'Open — not scored' : dc.d === 'src' ? `Decided: source key ${q.k} approved — scored` : dc.d === 'alt' ? `Decided: answer ${dc.a} approved — scored` : 'Decided: keep unscored';
  const letters = q.o.map(o => o[0]);
  return `<div class="revbox"><h4>Reviewer decision</h4><div class="muted" style="margin-bottom:8px">${esc(cur)}. The source text and source key are never changed; your decision is saved separately.</div>
    <div class="row" style="gap:6px;flex-wrap:wrap">
      ${q.k ? `<button class="btn sm" data-dec="src">Approve source key (${q.k})</button>` : ''}
      ${alt && alt !== q.k ? `<button class="btn sm" data-dec="alt" data-a="${alt}">Approve ${rv.prop ? 'proposed' : 'suggested'} answer (${alt})</button>` : ''}
      <select class="decsel"><option value="">Other answer…</option>${letters.map(L => `<option>${L}</option>`).join('')}</select>
      <button class="btn sm" data-dec="excl">Keep unscored</button>
      ${dc ? '<button class="btn sm" data-dec="reset">Reset to open</button>' : ''}
    </div></div>`;
}
function bindReviewBox(q) {
  $$('[data-dec]').forEach(b => b.onclick = () => { const d = b.dataset.dec; Store.setDec(q.id, d === 'reset' ? null : d, b.dataset.a); toast(d === 'reset' ? 'Decision cleared' : 'Decision saved'); showQ(); });
  const s = $('.decsel'); if (s) s.onchange = () => { if (!s.value) return; if (s.value === q.k) Store.setDec(q.id, 'src'); else Store.setDec(q.id, 'alt', s.value); toast('Decision saved'); showQ(); };
}

/* ---------- Review queue ---------- */
function Review() {
  const f = Review.f = Review.f || { cat: '', subj: '', st: 'open' };
  const all = DB.list.filter(q => { const r = revOf(q.id); return r && r.f.some(x => BLOCKING.includes(x) || x === 'FR'); });
  const pass = q => { const r = revOf(q.id), d = decOf(q.id);
    if (f.subj && q.S !== f.subj) return false;
    if (f.cat && !r.f.includes(f.cat)) return false;
    if (f.st === 'open' && d) return false; if (f.st === 'decided' && !d) return false;
    if (f.st === 'open' && !r.f.some(x => BLOCKING.includes(x))) return false;
    return true; };
  const list = all.filter(pass);
  const cnt = {}; all.forEach(q => revOf(q.id).f.forEach(x => cnt[x] = (cnt[x] || 0) + 1));
  const decided = all.filter(q => decOf(q.id)).length;
  const nArch = all.filter(archived).length, nPend = all.filter(q => !archived(q) && !scorable(q) && !decOf(q.id)).length;
  render('review', `<h1>Review Queue</h1><p class="sub">Flagged items are kept out of scored tests until a decision is made. Source questions and keys are never edited.</p>
    <div class="grid g4">${['SK', 'GB', 'NK', 'FIGP', 'FIG', 'R', 'FR'].filter(k => cnt[k]).map(k => `<div class="card stat click" data-cat="${k}"><div class="v">${cnt[k]}</div><div class="l">${esc(FLAGNAME[k])}</div></div>`).join('')}
      <div class="card stat"><div class="v">${decided}</div><div class="l">Decided by you</div></div></div>
    <p class="muted" style="margin-top:10px"><b>${nArch}</b> archived (source limits — recall lists or no key; cannot be scored) · <b>${nPend}</b> pending a check or your decision — these can return to the bank.</p>
    <div class="card" style="margin-top:14px"><div class="row" style="gap:10px;flex-wrap:wrap">
      <select id="rvC"><option value="">All categories</option>${Object.keys(FLAGNAME).filter(k => cnt[k]).map(k => `<option value="${k}" ${f.cat === k ? 'selected' : ''}>${esc(FLAGNAME[k])}</option>`).join('')}</select>
      <select id="rvS"><option value="">All subjects</option>${DB.subjects.map(s => `<option ${f.subj === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <select id="rvT"><option value="open" ${f.st === 'open' ? 'selected' : ''}>Open</option><option value="decided" ${f.st === 'decided' ? 'selected' : ''}>Decided</option><option value="all" ${f.st === 'all' ? 'selected' : ''}>All</option></select>
      <span class="spacer"></span><button class="btn sm" id="rvExp">Export decisions</button></div></div>
    <p class="muted" style="margin-top:12px">${list.length} item(s)${list.length > 300 ? ' — showing first 300' : ''}</p>
    ${list.slice(0, 300).map(q => { const r = revOf(q.id), d = decOf(q.id); return `<div class="qcard" data-id="${q.id}"><div class="l">${esc(q.L)} · ${esc(q.S)} · ${esc(q.T)} ${r.f.map(x => `<span class="pill warn">${esc(FLAGNAME[x])}</span>`).join(' ')} ${archived(q) ? '<span class="pill">archived</span>' : ''} ${d ? `<span class="pill ok">${d.d === 'excl' ? 'kept unscored' : d.d === 'src' ? 'source key approved' : 'answer ' + esc(d.a) + ' approved'}</span>` : ''}</div><div class="s">${esc(clean(q.st.join(' ')).slice(0, 220))}</div></div>`; }).join('')}`);
  const ids = list.slice(0, 300).map(q => q.id);
  $$('.qcard').forEach(c => c.onclick = () => browse(ids, ids.indexOf(c.dataset.id), 'Review queue'));
  $$('[data-cat]').forEach(c => c.onclick = () => { f.cat = c.dataset.cat; f.st = 'all'; Review(); });
  $('#rvC').onchange = e => { f.cat = e.target.value; Review(); };
  $('#rvS').onchange = e => { f.subj = e.target.value; Review(); };
  $('#rvT').onchange = e => { f.st = e.target.value; Review(); };
  $('#rvExp').onclick = () => {
    const out = Object.entries(Store.s.dec).filter(([id, v]) => v && v.d && DB.byId[id]).map(([id, v]) => { const q = DB.byId[id]; return { id, label: q.L, subject: q.S, sourceKey: q.k || null, decision: v.d, approvedAnswer: v.a || null, flags: (revOf(id) || {}).f || [], at: new Date(v.ts).toISOString() }; });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], { type: 'application/json' })); a.download = 'tus-review-decisions.json'; a.click();
  };
}

/* ---------- explanation ---------- */
async function renderExpl(q) {
  const pane = $('#epane'); if (!pane) return;
  const t = P.test, r = t.resp[q.id];
  const e = await getExpl(q);
  if (curId() !== q.id) return;
  let verdict;
  const sk = scorable(q), K = effKey(q), rv = revOf(q.id), dc = decOf(q.id);
  const optT = L => { const o = q.o.find(o => o[0] === L); return o ? optText(o) : ''; };
  if (!sk) verdict = `<div class="verdict nk">Not scored — ${esc(unscoredWhy(q))}${q.k ? ` · Source key: ${q.k}` : ''}${r ? ` · you chose ${r}` : ''}</div>`;
  else if (!r) verdict = `<div class="verdict bad">Omitted · Correct answer: ${K}</div>`;
  else if (r === K) verdict = `<div class="verdict ok">Correct · ${K}<span class="vs">time ${fmtTime(t.time[q.id] || 0)}</span></div>`;
  else verdict = `<div class="verdict bad">Incorrect · you chose ${r}, correct answer ${K}<span class="vs">time ${fmtTime(t.time[q.id] || 0)}</span></div>`;
  const keyed = K ? optT(K) : '';
  let extra = '';
  if (dc && dc.d === 'alt') extra += `<div class="ansbox ok"><b>Reviewer-approved answer: ${esc(dc.a)}</b> ${esc(optT(dc.a))}<div class="muted">Source key ${esc(q.k || '—')} is kept unchanged in the source.</div></div>`;
  if (rv && rv.sug && !(dc && dc.d === 'alt')) extra += `<div class="ansbox ai"><b>AI-suggested answer — unverified; no source key:</b> ${esc(rv.sug)}) ${esc(optT(rv.sug))}</div>`;
  if (rv && rv.prop && !(dc && dc.d === 'alt')) extra += `<div class="ansbox ai"><b>Proposed answer (pending review):</b> ${esc(rv.prop)}) ${esc(optT(rv.prop))}<div class="muted">Source key: ${esc(q.k || '—')}) ${esc(q.k ? optT(q.k) : '')} — shown unchanged.</div></div>`;
  let body = '';
  if (e) {
    const wl = Object.entries(e.w || {}).map(([L, x]) => `<b>${esc(L)}</b><div>${esc(x)}</div>`).join('');
    const st = { draft: 'Draft — AI-written, not reviewer-approved', review: 'Needs review', approved: 'Reviewer-approved' }[e.s || 'draft'];
    const tbl = (e.tbl || []).length ? `<table class="t etbl"><thead><tr>${e.tbl[0].map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${e.tbl.slice(1).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
    const refs = (e.ref || []).map(([n, u]) => `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>` : esc(n)}</li>`).join('');
    const read = (e.read || []).map(x => `<li>${esc(x)}</li>`).join('');
    body = `<span class="tag">Added explanation · not part of the TUS source</span> <span class="tag st-${esc(e.s || 'draft')}">${esc(st)}</span>
      ${extra}
      ${K && sk ? `<h4>Correct answer</h4><p><b>${esc(K)}) ${esc(keyed)}</b></p>` : q.k ? `<h4>Source answer (not verified for scoring)</h4><p><b>${esc(q.k)}) ${esc(optT(q.k))}</b></p>` : ''}
      <p>${esc(e.why)}</p>
      ${tbl}
      ${wl ? `<h4>Why the other options are wrong</h4><div class="wl">${wl}</div>` : ''}
      <h4>Educational objective</h4><div class="obj">${esc(e.obj)}</div>
      ${e.flag ? `<h4>Note on the source</h4><div class="flag">${esc(e.flag)}</div>` : ''}
      ${refs ? `<h4>References consulted</h4><ul class="refs">${refs}</ul>` : ''}
      ${read ? `<h4>Recommended reading <span class="muted" style="font-weight:400">(not consulted page-by-page)</span></h4><ul class="refs">${read}</ul>` : ''}`;
  } else if (e === undefined) body = '<p class="none">Explanation file could not be loaded (offline before first download?).</p>';
  else body = extra + `<p class="none">Explanations for ${esc(q.S)} have not been added yet.</p>`;
  const src = [q.kl, ...(q.meta || [])].filter(Boolean).join('\n');
  pane.innerHTML = `<div class="expl">${verdict}${body}
    <h4>From the source document</h4><div class="src">${esc(src || '—')}</div>
    ${reviewBox(q)}
    <div class="row" style="margin-top:18px"><button class="btn sm" id="eNote">${Store.note(q.id) ? 'Edit my note' : 'Add a note'}</button>${!P.review ? '<button class="btn sm pri" id="eNext">Next question →</button>' : ''}</div></div>`;
  $('#eNote').onclick = () => panel('notes');
  bindReviewBox(q);
  if ($('#eNext')) $('#eNext').onclick = () => go(1);
}

/* ---------- highlighting ---------- */
function charOffset(root, node, off) {
  const rg = document.createRange(); rg.setStart(root, 0); rg.setEnd(node, off); return rg.toString().length;
}
function bindHighlight(id) {
  const stem = $('#stem'); if (!stem) return;
  const handler = () => setTimeout(() => {
    const sel = window.getSelection();
    if (!sel.rangeCount || sel.isCollapsed) { hideHlBar(); return; }
    const rg = sel.getRangeAt(0);
    if (!stem.contains(rg.startContainer) || !stem.contains(rg.endContainer)) { hideHlBar(); return; }
    const s = charOffset(stem, rg.startContainer, rg.startOffset), e = charOffset(stem, rg.endContainer, rg.endOffset);
    if (e - s < 1) return;
    const rect = rg.getBoundingClientRect();
    showHlBar(rect, () => {
      const cur = Store.hl(id).slice(); cur.push([s, e]);
      cur.sort((a, b) => a[0] - b[0]);
      const merged = []; cur.forEach(x => { const l = merged[merged.length - 1]; if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else merged.push(x.slice()); });
      Store.setHL(id, merged); sel.removeAllRanges(); showQ();
    });
  }, 10);
  stem.onmouseup = handler; stem.ontouchend = handler;
  let sc; document.onselectionchange = () => { clearTimeout(sc); sc = setTimeout(handler, 350); }; // iPad/phone long-press selection
}
function showHlBar(rect, onHl) {
  hideHlBar();
  const b = document.createElement('div'); b.className = 'hlbar'; b.id = 'hlbar';
  b.innerHTML = `<button id="hlDo">Highlight</button><button id="hlX">✕</button>`;
  document.body.appendChild(b);
  b.style.left = Math.max(8, Math.min(window.innerWidth - 160, rect.left + rect.width / 2 - 60)) + 'px';
  b.style.top = Math.max(8, rect.top - 46) + 'px';
  $('#hlDo').onmousedown = $('#hlDo').ontouchstart = ev => { ev.preventDefault(); onHl(); hideHlBar(); };
  $('#hlX').onclick = hideHlBar;
}
function hideHlBar() { const b = $('#hlbar'); if (b) b.remove(); }

/* ---------- floating panels: labs / calculator / notes ---------- */
function makePanel(kind, title, cls) {
  const el = document.createElement('div'); el.className = 'fpanel ' + cls;
  el.innerHTML = `<div class="fh"><b>${title}</b><button aria-label="Close">×</button></div><div class="fb"></div>`;
  document.body.appendChild(el);
  $('.fh button', el).onclick = () => { el.remove(); delete P.panels[kind]; };
  // drag
  const h = $('.fh', el); let sx, sy, ox, oy, drag = false;
  h.addEventListener('pointerdown', e => { if (e.target.tagName === 'BUTTON') return; drag = true; sx = e.clientX; sy = e.clientY; const r = el.getBoundingClientRect(); ox = r.left; oy = r.top; h.setPointerCapture(e.pointerId); });
  h.addEventListener('pointermove', e => { if (!drag) return; el.style.left = (ox + e.clientX - sx) + 'px'; el.style.top = (oy + e.clientY - sy) + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; });
  h.addEventListener('pointerup', () => drag = false);
  P.panels[kind] = el;
  return $('.fb', el);
}
function panel(kind, refreshOnly) {
  if (P.panels[kind] && !refreshOnly) { P.panels[kind].remove(); delete P.panels[kind]; return; }
  if (kind === 'labs') {
    const fb = makePanel('labs', 'Lab Values', 'labs');
    const tabs = Object.keys(window.LABS); let cur = tabs[0];
    const draw = () => {
      const f = ($('#labQ', fb) || {}).value || '';
      const rows = (f ? tabs.flatMap(k => window.LABS[k]) : window.LABS[cur]).filter(r => !f || (r.length > 1 && r[0].toLowerCase().includes(f.toLowerCase())));
      $('#labT', fb).innerHTML = `<tr class="sh"><td>Test</td><td>Reference range</td><td>SI</td></tr>` + rows.map(r => r.length === 1 ? `<tr class="sh"><td colspan="3">${esc(r[0].slice(1))}</td></tr>` : `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="muted">${esc(r[2] || '')}</td></tr>`).join('');
    };
    fb.innerHTML = `<input id="labQ" placeholder="Search lab values…"><div class="tabs">${tabs.map(t => `<button data-t="${esc(t)}" class="${t === cur ? 'on' : ''}">${esc(t)}</button>`).join('')}</div><table style="width:100%;border-collapse:collapse" id="labT"></table>`;
    $$('.tabs button', fb).forEach(b => b.onclick = () => { cur = b.dataset.t; $('#labQ', fb).value = ''; $$('.tabs button', fb).forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $('#labQ', fb).oninput = draw; draw();
  } else if (kind === 'calc') {
    const fb = makePanel('calc', 'Calculator', 'calc');
    let expr = '', mem = 0, last = '';
    fb.innerHTML = `<div class="disp"><small id="cE"></small><span id="cV">0</span></div><div class="keys">
      ${['MC', 'MR', 'M+', 'M−', 'C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '±', '+', '√', 'x²', '%', '='].map(k => `<button class="${'÷×−+%√x²()'.includes(k) || /^M/.test(k) ? 'op' : ''} ${k === '=' ? 'eq' : ''}">${k}</button>`).join('')}</div>`;
    const show = () => { $('#cV', fb).textContent = expr || last || '0'; };
    const evalE = s => { const js = s.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-'); if (!/^[\d+\-*/().\s%e]*$/.test(js)) throw 0; const v = Function('"use strict";return (' + js.replace(/(\d+(\.\d+)?)%/g, '($1/100)') + ')')(); if (!isFinite(v)) throw 0; return +v.toPrecision(12); };
    const press = k => {
      try {
        if (k === 'C') { expr = ''; last = ''; $('#cE', fb).textContent = ''; }
        else if (k === '⌫') expr = expr.slice(0, -1);
        else if (k === '=') { const v = evalE(expr); $('#cE', fb).textContent = expr + ' ='; last = String(v); expr = ''; }
        else if (k === '√') { const v = Math.sqrt(evalE(expr || last)); $('#cE', fb).textContent = '√(' + (expr || last) + ')'; last = String(+v.toPrecision(12)); expr = ''; }
        else if (k === 'x²') { const v = evalE(expr || last) ** 2; $('#cE', fb).textContent = '(' + (expr || last) + ')²'; last = String(+v.toPrecision(12)); expr = ''; }
        else if (k === '±') { if (expr) expr = '-(' + expr + ')'; else if (last) last = String(-last); }
        else if (k === 'MC') mem = 0;
        else if (k === 'MR') expr += String(mem);
        else if (k === 'M+') mem += evalE(expr || last || '0');
        else if (k === 'M−') mem -= evalE(expr || last || '0');
        else { if (!expr && last && '÷×−+%'.includes(k)) expr = last; expr += k; }
      } catch (e) { last = 'Error'; expr = ''; }
      show();
    };
    $$('.keys button', fb).forEach(b => b.onclick = () => press(b.textContent));
    fb.tabIndex = 0;
    fb.onkeydown = e => { const m = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'C' }; const k = m[e.key] || e.key; if (/^[\d.+()%]$/.test(k) || '×÷−=⌫C'.includes(k)) { e.preventDefault(); e.stopPropagation(); press(k); } };
    fb.focus();
  } else if (kind === 'notes') {
    const id = curId(); const q = DB.byId[id];
    let fb = P.panels.notes ? $('.fb', P.panels.notes) : makePanel('notes', 'My notes', 'notes');
    fb.innerHTML = `<div class="muted" style="font-size:12px;margin-bottom:6px">${esc(q.L)}</div><textarea id="noteTx" placeholder="Write your own note for this question…">${esc(Store.note(id))}</textarea><div class="muted" style="font-size:12px">Saved automatically · shown in Notebook</div>`;
    let tm; $('#noteTx', fb).oninput = e => { clearTimeout(tm); tm = setTimeout(() => Store.setNote(id, e.target.value), 400); };
  }
}

/* ======================= boot ======================= */
async function boot() {
  boot.lastUser = '';
  Store.load(); applySettings();
  try { await loadData(); }
  catch (e) { $('#bootMsg').textContent = 'Could not load the question bank. Open the app once while online so it can be saved for offline use.'; return; }
  Sync.init((name, data) => {
    if (name === '__pushAll') { Sync.pushAll(Store.s); return; }
    if (Store.merge(name, data) && !P.test) route();
  }, () => {
    syncBadge(); if (Settings.stl) Settings.stl();
    // re-draw the Settings page when sign-in state is restored or changes, so it shows "Signed in as …"
    const who = Sync.user ? Sync.user.uid : '';
    if (who !== boot.lastUser) { boot.lastUser = who; if (!P.test && /^#\/settings/.test(location.hash)) route(); }
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('beforeunload', () => { if (P.test && !P.test.ephemeral) Store.putTest(P.test); Store.saveNow(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (P.test && !P.test.ephemeral) Store.putTest(P.test); Store.saveNow(); Sync.flush && Sync.user && Sync.flush(); } });
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
window.TUSQB = { Store, DB, P, scorable, browse };
boot();
})();
