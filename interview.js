// Guided interview practice: structure + model answers + live checks against your design.
const INTERVIEWS = [{
  id: 'shortener',
  title: 'Design a URL shortener',
  blurb: 'Like bit.ly: turn a long link into a short one, and redirect visitors who open it.',
  prompt: 'Design a service that turns long URLs into short ones and redirects visitors. Assume about 100 million new links per month.',
  steps: [
    { id: 'req', title: 'Requirements', kind: 'text',
      why: 'Interviewers want to see you scope the problem before drawing. Ask questions, then state what is in and out.',
      ask: 'Write the functional requirements, the non-functional requirements, and 2-3 questions you would ask the interviewer.',
      model: `<h4>Functional</h4><ul><li>Create a short link from a long URL</li><li>Opening the short link redirects to the long URL</li><li>Optional: custom alias, expiry date</li></ul>
<h4>Non-functional</h4><ul><li><b>Redirects are fast</b> (tens of ms) and <b>highly available</b>: a dead link in the wild is a broken promise</li><li><b>Eventual consistency is fine</b>: a new link taking a second to work everywhere is acceptable, so favour availability over strict consistency</li><li><b>Durable</b>: never lose a mapping</li><li>Scale: ~100M new links/month, reads far outnumber writes</li></ul>
<h4>Say out of scope</h4><ul><li>User accounts, analytics dashboards (mention them as follow-ups)</li></ul>
<h4>Questions worth asking</h4><ul><li>How many new links and redirects per day? Read to write ratio?</li><li>Do links expire? Can users pick custom aliases?</li><li>Do we need click analytics?</li></ul>` },
    { id: 'est', title: 'Estimates', kind: 'calc',
      why: 'Back-of-envelope numbers tell you whether one database is enough and whether the cache fits in memory. Show your arithmetic.',
      ask: 'Change the assumptions and watch the numbers. Then say out loud what each result means for the design.',
      model: `<ul><li><b>Writes</b>: 100M per month is about 40 per second. That is tiny; one database handles it.</li><li><b>Reads</b>: at 100:1 that is about 4,000 per second (peak maybe 8,000). Reads are the problem, so cache and replicate them.</li><li><b>Storage</b>: 100M x 12 months x 5 years = 6 billion records x ~500 bytes = ~3 TB. Too much for comfort on one machine, so plan to shard by code.</li><li><b>Code length</b>: 6 billion records needs 62^n above that. 62^6 is 56.8 billion, 62^7 is 3.5 trillion. Seven characters gives plenty of headroom.</li><li><b>Cache</b>: if about 20% of links get 80% of the traffic, the hot set is a few tens of GB. That fits in memory on one or a few cache nodes.</li></ul>` },
    { id: 'api', title: 'API', kind: 'text',
      why: 'A clean API shows you understand the contract before the internals. Mention status codes and idempotency.',
      ask: 'Write the endpoints: method, path, request, response.',
      model: `<ul><li><code>POST /api/v1/urls</code> body <code>{ longUrl, customAlias?, expiresAt? }</code> returns <code>201 { shortUrl }</code>. Reject invalid URLs (400) and taken aliases (409).</li><li><code>GET /{code}</code> returns <code>301</code> or <code>302</code> with a <code>Location</code> header. Unknown or expired code: <code>404</code> / <code>410</code>.</li><li><code>DELETE /api/v1/urls/{code}</code> (owner only).</li></ul>
<h4>The trade-off to mention</h4><p><b>301</b> is permanent, so browsers and CDNs cache it: much less load on you, but you stop seeing clicks and cannot change the target. <b>302</b> is temporary, so every click reaches you: better for analytics and revocation, more load. Say which you pick and why.</p>
<p>Also: rate-limit <code>POST</code> per API key or IP to stop abuse.</p>` },
    { id: 'data', title: 'Data model', kind: 'text',
      why: 'Pick storage from the access pattern, not from habit. Here the pattern is simple key lookups at huge volume.',
      ask: 'What do you store, what is the key, and SQL or NoSQL? Also: how do you generate the short code?',
      model: `<h4>Table</h4><p><code>urls(code PRIMARY KEY, long_url, created_at, expires_at, owner_id)</code></p>
<h4>Storage choice</h4><p>The only hot query is <b>lookup by code</b>: no joins, no transactions across rows. That fits a key-value or NoSQL store (DynamoDB, Cassandra) that scales horizontally, but a sharded relational database also works. Say <i>why</i> you chose it. The natural shard key is the code (hash it so load spreads evenly).</p>
<h4>Generating codes: three options</h4><ul><li><b>Hash the long URL</b> (MD5, take 7 chars): simple and same URL gives same code, but collisions must be detected and retried.</li><li><b>Counter + base62</b>: no collisions, but one counter is a bottleneck and single point of failure. Fix: each app server takes a <i>range</i> (say a block of 1 million IDs) from a coordinator, then hands them out locally. Downside: codes are guessable in order (scramble the bits if that matters).</li><li><b>Random 7 chars</b> with retry on collision: simple, unguessable, wasteful as the table fills.</li></ul><p>A good answer picks one and names its downside.</p>` },
    { id: 'design', title: 'Draw it', kind: 'design',
      why: 'Now the diagram. Start simple and make sure every box has a reason you can say in one sentence.',
      ask: 'Build your design on the canvas. The checklist updates as you go. Use the simulator to test it.',
      template: 'shortener',
      checks: [
        { core: true, label: 'Clients send the requests', tip: 'Start at the user.', test: (s, h) => h.has('client') },
        { core: true, label: 'A load balancer sits in front of the app servers', tip: 'Spreads traffic and removes the single server as a point of failure.', test: (s, h) => h.edgeTypes('lb', ['web', 'micro', 'stateful']) },
        { core: true, label: 'At least two stateless app servers', tip: 'Redirects are stateless, so you can add servers freely.', test: (s, h) => h.count('web') + h.count('micro') >= 2 },
        { core: true, label: 'A cache on the read path', tip: 'Reads are 100x writes; hot links should come from memory.', test: (s, h) => h.edgeTypes(['web', 'micro'], ['cache', 'localcache']) },
        { core: true, label: 'A database holding code to URL', tip: 'The source of truth.', test: (s, h) => h.has('sql') || h.has('nosql') || h.has('shard') },
        { core: true, label: 'Data is replicated or sharded', tip: '3 TB and availability: replicas for reads and failover, shards for size.', test: (s, h) => h.has('replica') || h.has('shard') },
        { core: true, label: 'Requests can reach the database on a cache miss', tip: 'The cache is an optimisation, not the source of truth.', test: (s, h) => h.edgeTypes(['web', 'micro', 'cache'], ['sql', 'nosql', 'shard']) },
        { core: false, label: 'Bonus: CDN or edge for viral links', tip: 'Absorbs a link going viral before it reaches you.', test: (s, h) => h.has('cdn') },
        { core: false, label: 'Bonus: rate limiter on link creation', tip: 'Stops abuse.', test: (s, h) => h.has('limiter') },
        { core: false, label: 'Bonus: queue or stream for analytics', tip: 'Count clicks asynchronously so redirects stay fast.', test: (s, h) => h.has('queue') || h.has('stream') },
      ],
      model: `<p>The reference design: <b>Client → CDN → Load balancer → two stateless API servers → Redis cache → database (+ replica)</b>.</p><ul><li>The CDN answers viral links without touching your servers.</li><li>The cache serves the hot set from memory; the database sees mostly misses and writes.</li><li>The replica serves reads and takes over if the primary fails.</li></ul><p>Use <b>Load reference design</b> to compare it with yours.</p>` },
    { id: 'deep', title: 'Follow-ups', kind: 'drill',
      why: 'After the diagram the interviewer probes. These are the usual questions. Try to answer aloud first, then test your design and read the model answer.',
      ask: 'Answer each one out loud, run it on your design, then check yourself.',
      drills: [
        { q: 'Reads are 100x writes. How do you scale them?', run: ['spike'], runLabel: 'Simulate a traffic spike',
          a: `<ul><li><b>Cache hot links</b> in Redis (LRU eviction, short TTLs are fine since links rarely change).</li><li><b>Read replicas</b> for cache misses.</li><li><b>CDN</b> in front, especially if you use 301 redirects.</li><li>Stateless app servers: add more behind the load balancer.</li></ul><p>Watch which block overloads first in the simulator, then say what you would add.</p>` },
        { q: 'The cache goes down. What happens?', run: ['kill-type', { type: 'cache' }], runLabel: 'Take the cache down',
          a: `<p>Every request falls through to the database, which now takes 100% of the read load instead of about 30%. If it was sized for the cached load, it overloads and the failure <b>cascades</b>.</p><ul><li>Run several cache nodes so losing one loses only a slice (consistent hashing).</li><li>Add read replicas as headroom.</li><li>Protect the database: rate limit, or shed load, instead of letting it fall over.</li><li>Warm the cache before sending traffic to a fresh node.</li></ul>` },
        { q: 'A link goes viral and its cache entry expires. What goes wrong?', run: ['stampede'], runLabel: 'Simulate a cache stampede',
          a: `<p>A <b>cache stampede</b>: thousands of requests miss at the same moment and all hit the database for the same row.</p><ul><li><b>Request coalescing</b> (single-flight): one request refills the cache, the rest wait for it.</li><li><b>Jittered TTLs</b> so keys do not all expire together.</li><li><b>Refresh before expiry</b> for hot keys, or never expire them.</li><li>A CDN in front absorbs most of it.</li></ul>` },
        { q: 'One app server dies. Do users notice?', run: ['kill-type', { type: 'web', count: 1 }], runLabel: 'Take one app server down',
          a: `<p>No. The load balancer's <b>health checks</b> stop routing to it. Servers are stateless, so nothing is lost. The remaining servers take extra load, so keep headroom (N+1) and autoscale. If the <i>load balancer</i> were the only one, <i>it</i> is the single point of failure: run it redundantly.</p>` },
        { q: 'How do you generate unique short codes across many servers?',
          a: `<p>Counter + base62 with <b>range allocation</b>: a small coordinator (or a database row with an atomic increment) hands each server a block of IDs. Servers then mint codes locally with no coordination per request, and a dead server only loses its unused block (harmless: the space is huge). Alternatives are hashing with collision retry or random codes with retry. Name the downside of whichever you pick.</p>` },
        { q: 'The table is now several terabytes. How do you store it?',
          a: `<p><b>Shard by hash of the code</b> so data and load spread evenly (not by creation date, which would put all new writes on one shard). Use <b>consistent hashing</b> so adding a shard moves only a fraction of keys. <b>Replicate each shard</b> for availability. Expire and archive old links. A NoSQL store does this for you; with SQL you manage the sharding layer.</p>` },
        { q: 'Now add click analytics without slowing down redirects.',
          a: `<p>Keep the redirect path untouched. Emit a click <b>event</b> to a queue or stream (Kafka) and respond immediately; consumers aggregate counts later. Analytics may lag by seconds and that is fine. This is also why 302 (every click reaches you) is needed if you want exact counts.</p>` },
      ] },
    { id: 'wrap', title: 'Say it aloud', kind: 'text',
      why: 'The last 60 seconds: summarise the design and name its weak points. This is what the interviewer remembers.',
      ask: 'Write (then say aloud) a 60-second summary: the design, the key trade-offs, and what you would do next.',
      model: `<p>"We get about 40 writes and 4,000 reads per second, so this is a <b>read-heavy key-value problem</b>. Clients hit a CDN and load balancer in front of stateless API servers. A <b>Redis cache</b> serves hot links from memory; misses go to a <b>database keyed by short code</b>, sharded by hash and replicated. Codes come from a <b>range-allocated counter in base62</b>, seven characters, so no collisions. I would use <b>302</b> to keep analytics and revocation, and send click events through a <b>queue</b> so redirects stay fast.</p>
<p>The main risks are a <b>cache failure overloading the database</b> and <b>stampedes on viral links</b>; I would mitigate with multiple cache nodes, request coalescing, and replicas. Next I would add rate limiting on creation and monitoring on cache hit rate and database load."</p>` },
  ],
}];

// ---------- UI ----------
(function () {
  const root = document.getElementById('tab-interview'); if (!root) return;
  const KEY = 'sdp-iv';
  let S = { step: 0, answers: {}, calc: {} };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch {}
  const iv = INTERVIEWS[0];
  const shown = {};                       // which model answers / drill answers are revealed (not persisted)
  const save = () => localStorage.setItem(KEY, JSON.stringify(S));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const fmt = n => n >= 100 ? Math.round(n).toLocaleString() : (Math.round(n * 10) / 10).toLocaleString();

  const helpers = () => {
    const N = sdp.state().nodes, E = sdp.state().edges, t = x => [].concat(x), byId = id => N.find(n => n.id === id);
    return {
      has: type => N.some(n => n.type === type),
      count: type => N.filter(n => n.type === type).length,
      edgeTypes: (from, to) => E.some(e => { const a = byId(e.from), b = byId(e.to); return a && b && t(from).includes(a.type) && t(to).includes(b.type); }),
    };
  };

  const CALC = [
    ['newPerMonth', 'New links per month', 100000000], ['ratio', 'Reads per write', 100],
    ['bytes', 'Bytes per record', 500], ['years', 'Years to keep', 5], ['peak', 'Peak vs average', 2], ['hot', 'Hot share cached (%)', 20],
  ];
  function calcOut(v) {
    const writes = v.newPerMonth / 2592000, reads = writes * v.ratio, records = v.newPerMonth * 12 * v.years;
    const len = Math.max(1, Math.ceil(Math.log(records) / Math.log(62)));
    return [
      ['Writes / second', fmt(writes)], ['Reads / second (average)', fmt(reads)], ['Reads / second (peak)', fmt(reads * v.peak)],
      ['Records after ' + v.years + ' years', fmt(records)], ['Storage', fmt(records * v.bytes / 1e12) + ' TB'],
      ['Code length needed', len + ' chars (62^' + len + ' = ' + fmt(Math.pow(62, len)) + ')'],
      ['Cache for hottest ' + v.hot + '% of a day\'s reads', '≈ ' + fmt(reads * 86400 * v.hot / 100 * v.bytes / 1e9) + ' GB'],
    ];
  }

  function reveal(box, key, label, html) {
    const wrap = el('div', 'iv-reveal'), btn = el('button', 'iv-btn', shown[key] ? 'Hide ' + label : 'Show ' + label), body = el('div', 'iv-model', html);
    body.hidden = !shown[key];
    btn.onclick = () => { shown[key] = !shown[key]; body.hidden = !shown[key]; btn.textContent = (shown[key] ? 'Hide ' : 'Show ') + label; };
    wrap.append(btn, body); box.appendChild(wrap);
  }

  function renderChecks(list, step) {
    list.innerHTML = '';
    const h = helpers(), res = step.checks.map(c => ({ c, ok: !!c.test(sdp.state(), h) }));
    const core = res.filter(r => r.c.core), got = core.filter(r => r.ok).length;
    list.appendChild(el('div', 'iv-score', `<b>${got}/${core.length}</b> core pieces in place`));
    res.forEach(r => {
      const row = el('div', 'iv-check ' + (r.ok ? 'ok' : ''), `<span class="mk">${r.ok ? '✓' : '○'}</span><span><b>${r.c.label}</b><br><i>${r.c.tip}</i></span>`);
      list.appendChild(row);
    });
  }

  function renderStep(box, step) {
    const key = iv.id + ':' + step.id;
    box.appendChild(el('h3', '', step.title));
    box.appendChild(el('p', 'iv-why', '<b>What they look for:</b> ' + step.why));
    box.appendChild(el('p', 'iv-ask', step.ask));
    if (step.kind === 'text') {
      const ta = el('textarea'); ta.rows = 6; ta.placeholder = 'Your answer (saved in this browser)…'; ta.value = S.answers[key] || '';
      ta.oninput = () => { S.answers[key] = ta.value; save(); renderPills(); };
      box.appendChild(ta);
      reveal(box, key, 'model answer', step.model);
    } else if (step.kind === 'calc') {
      const vals = Object.assign({}, Object.fromEntries(CALC.map(c => [c[0], c[2]])), S.calc), out = el('table', 'iv-calc');
      const grid = el('div', 'iv-inputs');
      const draw = () => { out.innerHTML = calcOut(vals).map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td></tr>`).join(''); };
      CALC.forEach(([k, label]) => {
        const lab = el('label', '', label), inp = el('input'); inp.type = 'number'; inp.min = 1; inp.value = vals[k];
        inp.oninput = () => { const n = parseFloat(inp.value); if (n > 0) { vals[k] = n; S.calc[k] = n; save(); draw(); } };
        lab.appendChild(inp); grid.appendChild(lab);
      });
      box.append(grid, out); draw();
      reveal(box, key, 'what the numbers mean', step.model);
    } else if (step.kind === 'design') {
      const row = el('div', 'iv-row');
      const ref = el('button', 'iv-btn', 'Load reference design'), clr = el('button', 'iv-btn', 'Start empty');
      ref.onclick = () => sdp.load(TEMPLATES[step.template]);
      clr.onclick = () => sdp.load({ nodes: [], edges: [], name: '', note: '' });
      row.append(ref, clr); box.appendChild(row);
      const list = el('div', 'iv-checks'); list.id = 'iv-checks'; box.appendChild(list); renderChecks(list, step);
      reveal(box, key, 'reference answer', step.model);
    } else if (step.kind === 'drill') {
      step.drills.forEach((d, i) => {
        const card = el('div', 'iv-drill'); card.appendChild(el('p', 'iv-q', `<b>${i + 1}.</b> ${d.q}`));
        const row = el('div', 'iv-row');
        if (d.run) { const b = el('button', 'iv-btn', d.runLabel + ' ▸'); b.onclick = () => sdp.run(d.run[0], d.run[1]); row.appendChild(b); }
        card.appendChild(row); reveal(row, key + i, 'answer', d.a);
        box.appendChild(card);
      });
    }
  }

  function renderPills() {
    const p = root.querySelector('.iv-pills'); if (!p) return;
    p.innerHTML = '';
    iv.steps.forEach((s, i) => {
      const done = (S.answers[iv.id + ':' + s.id] || '').trim().length > 0;
      const b = el('button', 'iv-pill' + (i === S.step ? ' cur' : '') + (done ? ' done' : ''), String(i + 1)); b.title = s.title;
      b.onclick = () => { S.step = i; save(); render(); }; p.appendChild(b);
    });
  }

  function render() {
    root.innerHTML = '';
    root.appendChild(el('h2', 'iv-title', iv.title));
    root.appendChild(el('p', 'iv-said', '<b>Interviewer:</b> ' + iv.prompt));
    root.appendChild(el('div', 'iv-pills'));
    const step = iv.steps[S.step], box = el('div', 'iv-card'); renderStep(box, step); root.appendChild(box);
    const nav = el('div', 'iv-nav'), back = el('button', 'iv-btn', '← Back'), next = el('button', 'iv-btn primary', S.step === iv.steps.length - 1 ? 'Start over' : 'Next: ' + iv.steps[S.step + 1].title + ' →');
    back.disabled = S.step === 0;
    back.onclick = () => { S.step--; save(); render(); };
    next.onclick = () => { S.step = S.step === iv.steps.length - 1 ? 0 : S.step + 1; save(); render(); root.scrollTop = 0; };
    nav.append(back, next); root.appendChild(nav);
    renderPills();
  }
  render();
  document.addEventListener('sdp-change', () => {
    const list = document.getElementById('iv-checks'); if (list) renderChecks(list, iv.steps[S.step]);
  });
})();

// ---------- welcome + remembered tab ----------
(function () {
  const dlg = document.getElementById('welcome'); if (!dlg) return;
  let seen = false; try { seen = !!localStorage.getItem('sdp-seen'); } catch {}
  const tab = (() => { try { return localStorage.getItem('sdp-tab'); } catch { return null; } })();
  sdp.openTab(['interview', 'concepts', 'review'].includes(tab) ? tab : 'interview');
  const close = () => { try { localStorage.setItem('sdp-seen', '1'); } catch {} dlg.close(); };
  dlg.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
    const go = b.dataset.go; close();
    if (go === 'interview') sdp.openTab('interview');
    else if (go === 'explore') sdp.openTab('concepts');
    else { sdp.load({ name: '', note: '', nodes: [], edges: [] }); sdp.openTab('concepts'); }
  });
  dlg.addEventListener('cancel', () => { try { localStorage.setItem('sdp-seen', '1'); } catch {} });
  document.getElementById('btn-help').onclick = () => dlg.showModal();
  if (!seen) dlg.showModal();
})();
