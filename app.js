(() => {
const GRID = 20, NW = 120, NH = 60;
const $ = (s, r = document) => r.querySelector(s);
const world = $('#world'), canvas = $('#canvas'), layer = $('#edge-layer'), draft = $('#edge-draft'), ghostEl = $('#snap-ghost'), tip = $('#tooltip');

var faults = {}, overUntil = {};   // block id -> 'down' | 'slow'; id -> time until it shows overloaded
let state = { nodes: [], edges: [] }, history = [], selected = null, seq = 1, warnIds = new Set();

// ---------- persistence / undo ----------
const save = () => { localStorage.setItem('sdp', JSON.stringify(state)); document.dispatchEvent(new Event('sdp-change')); };
function commit() { save(); renderEdges(); analyze(); }
function snapshot() { history.push(JSON.stringify(state)); if (history.length > 50) history.shift(); }
function undo() { const h = history.pop(); if (!h) return; state = JSON.parse(h); selected = null; renderAll(); save(); }

// ---------- palette ----------
const pal = $('#palette');
CATEGORIES.forEach(cat => {
  pal.insertAdjacentHTML('beforeend', `<div class="cat">${cat.name}</div>`);
  Object.entries(BLOCKS).filter(([, b]) => b.cat === cat.id).forEach(([id, b]) => {
    const el = document.createElement('div');
    el.className = 'pitem'; el.style.setProperty('--c', hueOf(id));
    el.innerHTML = `<span class="ic">${ico(id)}</span><span>${b.name}</span>`;
    el.addEventListener('pointerdown', e => startPaletteDrag(e, id));
    el.addEventListener('mouseenter', e => showTip(id, el));
    el.addEventListener('mouseleave', hideTip);
    pal.appendChild(el);
  });
});

// ---------- tooltip ----------
function showTip(type, el) {
  const b = BLOCKS[type];
  tip.innerHTML = `<h4 style="color:${hueOf(type)}">${b.name}</h4><p>${b.desc}</p>
    <div class="col pro"><b>✓ Pros</b><ul>${b.pros.map(x => `<li>${x}</li>`).join('')}</ul></div>
    <div class="col con"><b>✗ Cons</b><ul>${b.cons.map(x => `<li>${x}</li>`).join('')}</ul></div>
    <div class="chips">${b.tags.map(t => `<span class="chip">${(CONCEPTS.find(c => c.id === t) || { title: t }).title}</span>`).join('')}</div>`;
  tip.hidden = false;
  const r = el.getBoundingClientRect(), tw = 290, th = tip.offsetHeight;
  let x = r.right + 10; if (x + tw > innerWidth) x = r.left - tw - 10;
  let y = Math.min(r.top, innerHeight - th - 8);
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
}
function hideTip() { tip.hidden = true; }

// ---------- geometry ----------
const snap = v => Math.round(v / GRID) * GRID;
const view = { x: 0, y: 0, z: 1 };
function applyView() { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`; world.style.setProperty('--z', view.z); world.classList.toggle('lowz', view.z < 0.8); $('#zoom-pct').textContent = Math.round(view.z * 100) + '%'; }
function toWorld(e) { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z }; }
function zoomAt(f, cx, cy) { // cx,cy: point in canvas-pixel coords that stays fixed
  const z = Math.max(0.1, Math.min(2, view.z * f)), k = z / view.z;
  view.x = cx - (cx - view.x) * k; view.y = cy - (cy - view.y) * k; view.z = z; applyView();
}
function fitView() {
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (!state.nodes.length) { view.x = 40; view.y = 40; view.z = 1; return applyView(); }
  const x0 = Math.min(...state.nodes.map(n => n.x)), y0 = Math.min(...state.nodes.map(n => n.y));
  const x1 = Math.max(...state.nodes.map(n => n.x + NW)), y1 = Math.max(...state.nodes.map(n => n.y + NH));
  const m = 24, hb = $('#hint').offsetHeight + 20, top = 84, avail = ch - hb - top;   // keep clear of the zoom bar and the note box
  const z = Math.max(0.1, Math.min(1.2, (cw - 2 * m) / (x1 - x0), (avail - m) / (y1 - y0)));
  view.z = z; view.x = (cw - (x1 - x0) * z) / 2 - x0 * z; view.y = top + (avail - (y1 - y0) * z) / 2 - y0 * z; applyView();
}
function startPan(e) {
  const sx = e.clientX, sy = e.clientY, ox = view.x, oy = view.y; canvas.classList.add('panning');
  const move = ev => { view.x = ox + ev.clientX - sx; view.y = oy + ev.clientY - sy; applyView(); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); canvas.classList.remove('panning'); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
canvas.addEventListener('wheel', e => {
  e.preventDefault(); const r = canvas.getBoundingClientRect();
  const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  zoomAt(Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
$('#zoom-in').onclick = () => zoomAt(1.25, canvas.clientWidth / 2, canvas.clientHeight / 2);
$('#zoom-out').onclick = () => zoomAt(0.8, canvas.clientWidth / 2, canvas.clientHeight / 2);
$('#zoom-fit').onclick = fitView;
$('#zoom-pct').onclick = () => { view.z = 1; view.x = 40; view.y = 40; applyView(); };
// snap to grid, then align to a nearby node's row/column ("magnetic" snapping)
function snapPos(x, y, ignoreId) {
  let sx = snap(x - NW / 2), sy = snap(y - NH / 2);
  for (const n of state.nodes) {
    if (n.id === ignoreId) continue;
    if (Math.abs(n.x - sx) < 14) sx = n.x;
    if (Math.abs(n.y - sy) < 14) sy = n.y;
  }
  sx = Math.max(0, Math.min(sx, 4000)); sy = Math.max(0, Math.min(sy, 3000));
  // avoid overlap: nudge right until free
  let guard = 0;
  while (state.nodes.some(n => n.id !== ignoreId && Math.abs(n.x - sx) < NW && Math.abs(n.y - sy) < NH) && guard++ < 40) sx += GRID * 7;
  return { x: sx, y: sy };
}
const nodeById = id => state.nodes.find(n => n.id === id);

// ---------- nodes ----------
function addNode(type, x, y, id) {
  const n = { id: id || 'n' + seq++, type, x, y };
  state.nodes.push(n); renderNode(n); return n;
}
function renderNode(n) {
  const b = BLOCKS[n.type]; let el = $(`[data-id="${n.id}"]`);
  if (!el) {
    el = document.createElement('div'); el.className = 'node'; el.dataset.id = n.id;
    el.style.setProperty('--c', hueOf(n.type));
    el.innerHTML = `<span class="ic">${ico(n.type)}</span><span class="nm">${n.label || b.name}</span><span class="port" title="Drag to connect"></span>`;
    el.addEventListener('pointerdown', e => { if (!e.target.classList.contains('port') && window.pickNodeForFault && window.pickNodeForFault(n.id)) { e.preventDefault(); e.stopPropagation(); return; } if (e.target.classList.contains('port')) startWire(e, n); else startNodeDrag(e, n, el); });
    el.addEventListener('mouseenter', () => { if (!dragging) showTip(n.type, el); });
    el.addEventListener('mouseleave', hideTip);
    world.appendChild(el);
  }
  el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
  el.classList.toggle('sel', selected === n.id);
  el.classList.toggle('warn', warnIds.has(n.id));
  applyState(n.id);
}
function renderAll() {
  world.querySelectorAll('.node').forEach(e => e.remove());
  state.nodes.forEach(renderNode); renderEdges(); analyze();
}

// ---------- dragging from palette ----------
let dragging = false;
function startPaletteDrag(e, type) {
  e.preventDefault(); hideTip(); dragging = true;
  const b = BLOCKS[type];
  const g = document.createElement('div'); g.id = 'ghost'; g.className = 'node'; g.style.setProperty('--c', hueOf(type));
  g.style.position = 'fixed'; g.innerHTML = `<span class="ic">${ico(type)}</span><span class="nm">${b.name}</span>`;
  document.body.appendChild(g);
  const move = ev => {
    g.style.left = ev.clientX - NW / 2 + 'px'; g.style.top = ev.clientY - NH / 2 + 'px';
    const over = overCanvas(ev);
    ghostEl.style.display = over ? 'block' : 'none';
    if (over) { const p = snapPos(toWorld(ev).x, toWorld(ev).y); ghostEl.style.left = p.x + 'px'; ghostEl.style.top = p.y + 'px'; }
  };
  const up = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    g.remove(); ghostEl.style.display = 'none'; dragging = false;
    if (overCanvas(ev)) { snapshot(); const w = toWorld(ev), p = snapPos(w.x, w.y); const n = addNode(type, p.x, p.y); select(n.id); commit(); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); move(e);
}
function overCanvas(e) { const r = canvas.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; }

// ---------- dragging nodes on canvas ----------
function startNodeDrag(e, n, el) {
  e.preventDefault(); hideTip(); select(n.id);
  const start = toWorld(e), ox = n.x, oy = n.y; let moved = false;
  const move = ev => {
    const w = toWorld(ev);
    if (!moved && Math.hypot(w.x - start.x, w.y - start.y) < 4) return;
    if (!moved) { snapshot(); moved = true; dragging = true; el.classList.add('dragging'); }
    const p = snapPos(ox + NW / 2 + (w.x - start.x), oy + NH / 2 + (w.y - start.y), n.id);
    ghostEl.style.display = 'block'; ghostEl.style.left = p.x + 'px'; ghostEl.style.top = p.y + 'px';
    el.style.left = ox + (w.x - start.x) + 'px'; el.style.top = oy + (w.y - start.y) + 'px';
    n.x = ox + (w.x - start.x); n.y = oy + (w.y - start.y); renderEdges();
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    ghostEl.style.display = 'none'; dragging = false; el.classList.remove('dragging');
    if (moved) { const p = snapPos(n.x + NW / 2, n.y + NH / 2, n.id); n.x = p.x; n.y = p.y; renderNode(n); commit(); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function select(id) { selected = id; state.nodes.forEach(renderNode); }

// ---------- wiring ----------
function startWire(e, from) {
  e.preventDefault(); e.stopPropagation(); hideTip(); dragging = true;
  const move = ev => {
    const w = toWorld(ev), a = anchor(from, 'out');
    draft.setAttribute('d', curve(a.x, a.y, w.x, w.y));
    world.querySelectorAll('.node').forEach(el => el.classList.remove('target'));
    const t = hitNode(ev); if (t && t.id !== from.id) $(`[data-id="${t.id}"]`).classList.add('target');
  };
  const up = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    draft.removeAttribute('d'); dragging = false;
    world.querySelectorAll('.node').forEach(el => el.classList.remove('target'));
    const t = hitNode(ev);
    if (t && t.id !== from.id && !state.edges.some(x => x.from === from.id && x.to === t.id)) { snapshot(); state.edges.push({ from: from.id, to: t.id }); commit(); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function hitNode(ev) { const w = toWorld(ev); return state.nodes.find(n => w.x >= n.x && w.x <= n.x + NW && w.y >= n.y && w.y <= n.y + NH); }
const anchor = (n, side) => side === 'out' ? { x: n.x + NW, y: n.y + NH / 2 } : { x: n.x, y: n.y + NH / 2 };
function curve(x1, y1, x2, y2) { const d = Math.max(40, Math.abs(x2 - x1) / 2); return `M${x1},${y1} C${x1 + d},${y1} ${x2 - d},${y2} ${x2},${y2}`; }
function renderEdges() {
  layer.innerHTML = '';
  state.edges.forEach((ed, i) => {
    const a = nodeById(ed.from), b = nodeById(ed.to); if (!a || !b) return;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const s = anchor(a, 'out'), t = anchor(b, 'in');
    p.setAttribute('d', curve(s.x, s.y, t.x, t.y));
    const tt = document.createElementNS('http://www.w3.org/2000/svg', 'title'); tt.textContent = 'Click to remove connection'; p.appendChild(tt);
    p.addEventListener('click', () => { snapshot(); state.edges.splice(i, 1); commit(); });
    layer.appendChild(p);
  });
}

// ---------- delete ----------
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
    snapshot(); state.nodes = state.nodes.filter(n => n.id !== selected);
    state.edges = state.edges.filter(x => x.from !== selected && x.to !== selected);
    selected = null; renderAll(); save();
  }
  const k = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
  if (k && !e.ctrlKey && !e.metaKey) { e.preventDefault(); view.x += k[0]; view.y += k[1]; applyView(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); }
});
world.addEventListener('pointerdown', e => { if (e.target === world || e.target.id === 'edges') { select(null); startPan(e); } });

// ---------- review / analysis ----------
function openTab(name) {
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === name));
  ['concepts', 'review', 'interview'].forEach(t => { $('#tab-' + t).hidden = name !== t; });
  $('main').classList.toggle('wide', name === 'interview');
  try { localStorage.setItem('sdp-tab', name); } catch {}
  requestAnimationFrame(() => fitView());
}
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => openTab(b.dataset.tab)));
function analyze() {
  const N = state.nodes, E = state.edges, ofType = (...t) => N.filter(n => t.includes(n.type));
  const out = id => E.filter(e => e.from === id).map(e => nodeById(e.to)).filter(Boolean);
  const inn = id => E.filter(e => e.to === id).map(e => nodeById(e.from)).filter(Boolean);
  const issues = []; const add = (level, title, text, ids = [], concept) => issues.push({ level, title, text, ids, concept });
  if (!N.length) { add('info', 'Empty canvas', 'Drag a Client and a few blocks onto the canvas, or load a starter design.'); }
  else {
    const servers = ofType('web', 'stateful', 'micro');
    const lbs = ofType('lb');
    ofType('lb').forEach(l => { if (out(l.id).length < 2) add('warn', 'Load balancer with <2 targets', 'A load balancer only helps with multiple backends.', [l.id], 'loadbalancing'); });
    if (lbs.length === 1 && servers.length >= 2) add('warn', 'Load balancer is a SPOF', 'One LB fronting many servers is itself a single point of failure – run a redundant pair.', [lbs[0].id], 'spof');
    if (servers.length >= 2 && !lbs.length && !ofType('gateway').length) add('warn', 'No load balancer', 'Multiple servers need something to spread the traffic.', servers.map(s => s.id), 'loadbalancing');
    ofType('sql', 'nosql').forEach(d => { if (!inn(d.id).some(x => x.type === 'replica') && !out(d.id).some(x => x.type === 'replica') && ofType('replica', 'shard').length === 0) add('warn', 'Database is a SPOF', 'No replica or shard: if this DB dies, so does your system. Add a Read Replica.', [d.id], 'replication'); });
    ofType('replica').forEach(r => { if (!inn(r.id).length) add('info', 'Replica without a primary', 'Connect a SQL database → Replica so data is replicated.', [r.id], 'replication'); });
    ofType('cache').forEach(c => { if (!out(c.id).some(x => ['sql', 'nosql', 'shard', 'replica'].includes(x.type)) && !inn(c.id).some(x => ['sql', 'nosql', 'shard'].includes(x.type))) add('info', 'Cache with no backing store', 'On a miss the cache needs a database to load from (cache-aside). Cache stampede risk too – use TTL jitter.', [c.id], 'stampede'); });
    ofType('stateful').forEach(s => add('info', 'Stateful server', 'Needs sticky routing; state is lost if it crashes. Consider externalising state to Redis.', [s.id], 'stateless'));
    ofType('queue', 'stream').forEach(q => { if (!out(q.id).some(x => x.type === 'worker')) add('warn', 'Queue with no consumer', 'Messages pile up unless a Worker consumes them.', [q.id], 'queue'); });
    ofType('worker').forEach(w => { if (!inn(w.id).some(x => ['queue', 'stream'].includes(x.type))) add('warn', 'Worker has no queue', 'Workers pull jobs from a queue or stream.', [w.id], 'queue'); });
    ofType('blob').forEach(b => { if (!ofType('cdn').length) add('info', 'Object storage without CDN', 'Serve blobs through a CDN to cut latency and egress cost.', [b.id], 'cdn'); });
    const orphans = N.filter(n => !E.some(e => e.from === n.id || e.to === n.id));
    if (orphans.length && N.length > 1) add('info', 'Unconnected blocks', orphans.map(o => BLOCKS[o.type].name).join(', ') + ' are not wired to anything.', orphans.map(o => o.id));
    if (servers.length && !ofType('monitor').length) add('info', 'No monitoring', 'Add Monitoring to track latency, errors and saturation.', [], 'availability');
    if (servers.length && !ofType('limiter', 'gateway').length) add('info', 'No rate limiting', 'Public endpoints should be protected by a rate limiter or gateway.', [], 'ratelimit');
    if (!issues.length) add('ok', 'Looks solid', 'No obvious problems detected. Try a failure drill: what if each box dies?');
  }
  warnIds = new Set(issues.filter(i => i.level === 'warn').flatMap(i => i.ids));
  state.nodes.forEach(renderNode);
  $('#badge').textContent = issues.filter(i => i.level === 'warn').length || '';
  const box = $('#tab-review'); box.innerHTML = '';
  issues.forEach(i => {
    const d = document.createElement('div'); d.className = 'issue ' + (i.level === 'warn' ? '' : i.level);
    d.innerHTML = `<b>${i.title}</b>${i.text}`;
    d.addEventListener('click', () => { i.ids.forEach(pulse); if (i.concept) openConcept(i.concept); });
    box.appendChild(d);
  });
}
function pulse(id) { const el = $(`[data-id="${id}"]`); if (!el) return; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }

// ---------- concepts ----------
const list = $('#concept-list');
function renderConcepts(q = '') {
  list.innerHTML = '';
  CONCEPTS.filter(c => (c.title + c.summary + c.body).toLowerCase().includes(q.toLowerCase())).forEach(c => {
    const d = document.createElement('div'); d.className = 'concept'; d.id = 'concept-' + c.id;
    const related = Object.entries(BLOCKS).filter(([, b]) => b.tags.includes(c.id));
    d.innerHTML = `<h3><span>${c.title}<small>${c.summary}</small></span><span>▾</span></h3>
      <div class="body">${c.body}<ul>${c.tips.map(t => `<li>${t}</li>`).join('')}</ul>
      ${related.length ? `<div class="chips">${related.map(([, b]) => `<span class="chip">${b.name}</span>`).join('')}</div><button class="show">Highlight on canvas</button>` : ''}</div>`;
    d.querySelector('h3').addEventListener('click', () => d.classList.toggle('open'));
    const sb = d.querySelector('.show');
    if (sb) sb.addEventListener('click', () => { const types = related.map(([k]) => k); const hit = state.nodes.filter(n => types.includes(n.type)); if (!hit.length) { sb.textContent = 'None on canvas yet – drag one in!'; return; } hit.forEach(n => pulse(n.id)); });
    list.appendChild(d);
  });
}
function openConcept(id) {
  document.querySelector('[data-tab=concepts]').click(); $('#search').value = ''; renderConcepts();
  const el = $('#concept-' + id); if (el) { el.classList.add('open'); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
}
$('#search').addEventListener('input', e => renderConcepts(e.target.value));

// ---------- toolbar ----------
const tsel = $('#template');
[...new Set(Object.values(TEMPLATES).map(t => t.course))].forEach(course => {
  const g = document.createElement('optgroup'); g.label = course.startsWith('Company') ? course : 'KodeKloud – ' + course;
  Object.entries(TEMPLATES).filter(([, t]) => t.course === course).forEach(([k, t]) => g.appendChild(new Option(t.name, k)));
  tsel.appendChild(g);
});
const hint = $('#hint'), hintDefault = hint.innerHTML;
function showNote(t) { hint.innerHTML = t ? `<b>${t.name}</b> – ${t.note} ${t.url ? `<a href="${t.url}" target="_blank" rel="noopener">KodeKloud lesson ↗</a>` : ''}` : hintDefault; hint.style.pointerEvents = t ? 'auto' : ''; hint.style.maxWidth = t ? '640px' : ''; }
tsel.addEventListener('change', () => {
  const t = TEMPLATES[tsel.value]; if (!t) return; snapshot();
  state = { nodes: [], edges: [] };
  t.nodes.forEach(([id, type, c, r, label]) => state.nodes.push({ id, type, x: c * GRID, y: r * GRID, label }));
  showNote(t);
  state.edges = t.edges.map(([from, to]) => ({ from, to }));
  selected = null; tsel.value = ''; renderAll(); fitView(); save();
});
function loadDesign(t) {
  snapshot(); state = { nodes: [], edges: [] };
  t.nodes.forEach(([id, type, c, r, label]) => state.nodes.push({ id, type, x: c * GRID, y: r * GRID, label }));
  state.edges = t.edges.map(([from, to]) => ({ from, to }));
  selected = null; if (simOn) setSim(false); showNote(t); renderAll(); fitView(); save();
}
const gen = $('#gen'), genText = $('#gen-text');
['Photo sharing app for millions of users with search', 'Real-time chat app with push notifications', 'Video streaming service, global, with uploads', 'Ticket booking with payments and high availability', 'Public REST API with rate limiting and analytics'].forEach(s => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = s; b.onclick = () => { genText.value = s; genText.focus(); }; $('#gen-ex').appendChild(b);
});
$('#btn-gen').onclick = () => { gen.showModal(); genText.focus(); };
$('#gen-cancel').onclick = () => gen.close();
$('#gen-form').addEventListener('submit', e => { e.preventDefault(); const v = genText.value.trim(); if (!v) return; gen.close(); loadDesign(generateDesign(v)); });
gen.addEventListener('click', e => { if (e.target === gen) gen.close(); });
$('#btn-undo').onclick = undo;
$('#btn-clear').onclick = () => { if (!state.nodes.length) return; snapshot(); state = { nodes: [], edges: [] }; showNote(null); renderAll(); save(); };
$('#btn-export').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
  a.download = 'system-design.json'; a.click();
};

// ---------- init ----------
if (localStorage.getItem('sdp-ver') !== '3') { localStorage.removeItem('sdp'); localStorage.setItem('sdp-ver', '3'); } // one-time reset so the new KodeKloud starter shows
try { const s = JSON.parse(localStorage.getItem('sdp')); if (s && s.nodes) state = s; } catch {}
seq = state.nodes.reduce((m, n) => Math.max(m, parseInt(String(n.id).replace(/\D/g, '')) || 0), 0) + 1;
renderConcepts(); renderAll(); fitView();
if (!state.nodes.length) { tsel.value = 'shortener'; tsel.dispatchEvent(new Event('change')); }

// ---------- traffic simulation & failures ----------
const SVGNS = 'http://www.w3.org/2000/svg';
const simLayer = document.createElementNS(SVGNS, 'g'); simLayer.id = 'sim-layer'; $('#edges').appendChild(simLayer);
const ALT = new Set(['lb', 'gateway', 'web', 'micro', 'stateful', 'cdn', 'dns']);   // same-kind targets = alternatives
const SPLIT = new Set(['client', 'lb', 'gateway', 'dns', 'shard']);      // pick ONE healthy outgoing edge
const HITS = { cache: 0.7, localcache: 0.7, cdn: 0.7 };        // chance the request is answered here
const CAP = { sql: 6, nosql: 12, shard: 16, replica: 12, web: 6, stateful: 6, micro: 6, worker: 12, search: 12, cache: 40, queue: 40, stream: 40 }; // requests per 2s window before a block is overloaded
const speed = () => parseFloat($('#sim-speed').value);
let simOn = false, simTimer = null, rr = {}, load = {}, total = 0, arrivals = {}, stats = { ok: 0, fail: 0 };
let pickMode = null, spawnMul = 1, spikeTok = 0, coldUntil = 0, warmUntil = 0, msgTimer = null;
const outs = id => state.edges.filter(e => e.from === id);
function now() { return performance.now(); }

function applyState(id) {
  const el = $(`[data-id="${id}"]`); if (!el) return;
  const st = faults[id] || (overUntil[id] > now() ? 'overloaded' : '');
  if (st) el.dataset.state = st; else delete el.dataset.state;
}
function tagNode(id, text, kind) {
  const el = $(`[data-id="${id}"]`); if (!el) return;
  const t = document.createElement('span'); t.className = 'tag ' + kind; t.textContent = text; el.appendChild(t); setTimeout(() => t.remove(), 1400);
}
function showStats() {
  const bar = $('#simbar'), s = $('#sim-stats'), tot = stats.ok + stats.fail;
  bar.hidden = !simOn && !$('#sim-msg').textContent;
  s.innerHTML = simOn ? `Served <b>${stats.ok}</b> · Failed <b class="bad">${stats.fail}</b>${tot ? ' (' + Math.round(100 * stats.fail / tot) + '%)' : ''}` : '';
}
function say(msg, ms = 9000) {
  $('#sim-msg').textContent = msg; showStats(); clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { $('#sim-msg').textContent = ''; showStats(); }, ms);
}
function counter(id) {
  load[id] = (load[id] || 0) + 1;
  const el = $(`[data-id="${id}"]`); if (!el) return;
  let c = el.querySelector('.cnt'); if (!c) { c = document.createElement('span'); c.className = 'cnt'; el.appendChild(c); }
  c.textContent = load[id];
}
const ok = () => { stats.ok++; showStats(); };
function fail(id, why) { stats.fail++; showStats(); tagNode(id, why, 'drop'); }
function hitProb(n) {
  const base = HITS[n.type]; if (!base) return 0;
  const t = now(); if (t < coldUntil) return 0;
  if (t < warmUntil) return base * (t - coldUntil) / (warmUntil - coldUntil);
  return base;
}
function pickNext(n) {
  let o = outs(n.id); if (!o.length) return [];
  if (SPLIT.has(n.type)) {
    o = o.filter(e => faults[e.to] !== 'down'); if (!o.length) return [];   // health checks skip dead backends
    rr[n.id] = ((rr[n.id] ?? -1) + 1) % o.length; return [o[rr[n.id]]];
  }
  // Several targets of the same interchangeable kind (2 load balancers, 2 app servers...) are alternatives: pick one.
  const out = [], groups = {};
  o.forEach(e => { const t = nodeById(e.to)?.type; if (ALT.has(t)) (groups[t] = groups[t] || []).push(e); else out.push(e); });
  for (const [t, es] of Object.entries(groups)) {
    const live = es.filter(e => faults[e.to] !== 'down'), pool = live.length ? live : es, key = n.id + ':' + t;
    rr[key] = ((rr[key] ?? -1) + 1) % pool.length; out.push(pool[rr[key]]);
  }
  return out;
}
function sendDot(edge, color, done) {
  const a = nodeById(edge.from), b = nodeById(edge.to); if (!a || !b) return;
  const s = anchor(a, 'out'), t = anchor(b, 'in');
  const path = document.createElementNS(SVGNS, 'path'); path.setAttribute('d', curve(s.x, s.y, t.x, t.y));
  const dot = document.createElementNS(SVGNS, 'circle'); dot.setAttribute('r', 5); dot.setAttribute('class', 'req'); dot.style.fill = color;
  simLayer.appendChild(dot);
  const len = path.getTotalLength(), dur = Math.max(700, len / 0.22) / speed(), t0 = performance.now();
  (function step(ts) {
    const k = Math.min(1, (ts - t0) / dur), p = path.getPointAtLength(k * len);
    dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
    if (k < 1) requestAnimationFrame(step); else { dot.remove(); done(); }
  })(t0);
}
function forward(n, color, depth, seen) {
  const o = outs(n.id);
  if (!o.length) return ok();                                   // end of the line: request served
  const next = pickNext(n);
  if (!next.length) return fail(n.id, SPLIT.has(n.type) ? 'no healthy backend' : 'dead end');
  const go = () => next.forEach(e => sendDot(e, color, () => arrive(e.to, color, depth + 1, seen)));
  if (faults[n.id] === 'slow') setTimeout(go, 2200 / speed()); else go();
}
function arrive(id, color, depth, seen) {
  const n = nodeById(id); if (!n) return;
  if (depth > 14 || seen.has(id)) return; seen = new Set(seen).add(id);
  if (faults[id] === 'down') {
    if (HITS[n.type]) { tagNode(id, 'cache down → DB', 'drop'); return forward(n, color, depth, seen); }  // cache outage: requests fall through
    return fail(id, 'down');
  }
  arrivals[id] = (arrivals[id] || []).filter(t => now() - t < 2000 / speed()); arrivals[id].push(now());
  if (arrivals[id].length > (CAP[n.type] || 30)) {
    overUntil[id] = now() + 1500; applyState(id); setTimeout(() => applyState(id), 1600);
    if (Math.random() < 0.8) return fail(id, 'overloaded');
  }
  counter(id);
  if (HITS[n.type]) {
    if (Math.random() < hitProb(n)) { tagNode(id, 'cache hit', 'hit'); return ok(); }
    if (now() < coldUntil && Math.random() < 0.4) tagNode(id, 'miss', 'drop');
  }
  if (n.type === 'limiter' && Math.random() < 0.15) return tagNode(id, 'throttled', 'drop');
  forward(n, color, depth, seen);
}
function spawn() {
  const hasIn = new Set(state.edges.map(e => e.to));
  let srcs = state.nodes.filter(n => !hasIn.has(n.id) && outs(n.id).length);
  const cl = srcs.filter(n => n.type === 'client'); if (cl.length) srcs = cl;
  if (!srcs.length) return;
  const n = srcs[Math.floor(Math.random() * srcs.length)]; total++;
  counter(n.id); forward(n, '#F2C14E', 0, new Set([n.id]));
}
function restartTimer() { clearInterval(simTimer); if (simOn) simTimer = setInterval(spawn, 1300 / speed() / spawnMul); }
function setSim(on) {
  simOn = on;
  const btn = $('#sim'); btn.textContent = on ? '■ Stop traffic' : '▶ Simulate traffic'; btn.classList.toggle('on', on);
  if (on) { load = {}; arrivals = {}; total = 0; stats = { ok: 0, fail: 0 }; document.querySelectorAll('.cnt').forEach(c => c.remove()); spawn(); }
  restartTimer(); showStats();
}
function setSpike(mul, ms) { const tok = ++spikeTok; spawnMul = mul; restartTimer(); setTimeout(() => { if (tok === spikeTok) { spawnMul = 1; restartTimer(); } }, ms); }
function setPick(mode) {
  pickMode = mode; document.body.classList.toggle('pick', !!mode);
  if (mode) say(mode === 'down' ? 'Click a block to take it down. Click it again to bring it back. (Esc to cancel)' : 'Click a block to make it slow. Click it again to fix it. (Esc to cancel)', 20000);
}
function pickNode(id) {
  const mode = pickMode; setPick(null); $('#sim-msg').textContent = '';
  if (faults[id] === mode) delete faults[id]; else faults[id] = mode; applyState(id);
  if (!simOn) setSim(true);
  const n = nodeById(id), nm = n.label || BLOCKS[n.type].name;
  say(faults[id] === 'down' ? `${nm} is down. Does the system keep serving? Load balancers skip it; anything that depends on it directly fails.` : faults[id] === 'slow' ? `${nm} is slow. Requests wait on it, so callers pile up behind it.` : `${nm} is back.`);
}
window.pickNodeForFault = id => { if (!pickMode) return false; pickNode(id); return true; };
$('#fail').onchange = e => {
  const v = e.target.value; e.target.value = ''; setPick(null); if (!v) return;
  if (v === 'kill') setPick('down');
  else if (v === 'slow') setPick('slow');
  else if (v === 'restore') { Object.keys(faults).forEach(k => { delete faults[k]; applyState(k); }); coldUntil = warmUntil = 0; spawnMul = 1; spikeTok++; restartTimer(); say('Everything restored.', 3000); }
  else {
    if (!simOn) setSim(true);
    if (v === 'spike') { setSpike(8, 9000 / speed()); say('Traffic spike: 8× the requests. Every block has limited capacity, so watch which one overloads first. Adding servers or a cache is the fix.'); }
    if (v === 'stampede') {
      coldUntil = now() + 6000 / speed(); warmUntil = coldUntil + 4000 / speed(); setSpike(8, 6000 / speed());
      say('Cache stampede: a hot key expired, so every request misses at once and falls through to the database. Watch it overload, then recover as the cache refills.');
    }
  }
};
function killType(type, count) {
  const ns = state.nodes.filter(n => n.type === type);
  if (!ns.length) { say(`Your design has no ${BLOCKS[type].name} to take down.`, 6000); return; }
  ns.slice(0, count || ns.length).forEach(n => { faults[n.id] = 'down'; applyState(n.id); });
  if (!simOn) setSim(true);
  say(type === 'cache' ? 'Cache is down: reads fall through to the database. Watch what happens to the database.' : `${ns.length > 1 && !count ? 'All' : 'One'} ${BLOCKS[type].name.toLowerCase()} is down.${['web', 'micro', 'stateful'].includes(type) ? ' The load balancer skips it, so users should not notice.' : ''}`);
}
window.sdp = {
  state: () => state, load: loadDesign, openTab,
  run(name, arg) {
    if (name === 'kill-type') return killType(arg.type, arg.count);
    const f = $('#fail'); f.value = name; f.dispatchEvent(new Event('change'));
  },
};
addEventListener('keydown', e => { if (e.key === 'Escape' && pickMode) { setPick(null); $('#sim-msg').textContent = ''; showStats(); } });
$('#sim').onclick = () => setSim(!simOn);
$('#sim-speed').onchange = restartTimer;
})();
