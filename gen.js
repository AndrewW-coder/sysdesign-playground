// Prompt -> design. Keyword/rule based (runs fully in the browser, no AI service, no network).
function generateDesign(prompt) {
  const p = ' ' + prompt.toLowerCase() + ' ';
  const has = re => re.test(p);
  const why = [];
  const f = {
    media: has(/image|photo|video|file|upload|media|document|attachment|stream(ing)? video|podcast|music/),
    global: has(/global|worldwide|multi-?region|international|everywhere|cdn|static/) || has(/video|streaming/),
    chat: has(/chat|messag|websocket|real-?time|live |multiplayer|presence|collaborat/),
    search: has(/search|autocomplete|typeahead|find /),
    async: has(/notif|email|async|background|job|queue|order|payment|transcod|batch|report|schedul/),
    events: has(/analytics|event|kafka|log|metric|click|telemetry|iot|sensor|feed|timeline/),
    limit: has(/rate.?limit|throttl|abuse|public api|quota|ddos/),
    micro: has(/microservice|services|service-oriented|many teams/),
    api: has(/api|mobile|app\b/),
    readHeavy: has(/read.?heavy|fast|low.?latency|popular|hot |viral|cache|millions? of (users|reads)|high traffic|trending/),
    scale: has(/scal|million|billion|high traffic|large|thousands|concurrent|peak|global|availab|reliab|fault|resilien|uptime|99\./),
    huge: has(/billion|petabyte|terabyte|massive|huge|shard|partition|global scale/),
    nosql: has(/nosql|chat|messag|feed|timeline|time.?series|iot|sensor|click|log|high.?write|write.?heavy|document store|key.?value/),
    ha: has(/availab|reliab|fault|resilien|uptime|failover|99\.|backup|disaster|redundan/),
    monitor: has(/monitor|observab|alert|dashboard|metric/),
  };
  const nodes = [], edges = [], cols = [];
  let id = 0; const mk = (type, label) => { const n = { id: 'g' + ++id, type, label }; nodes.push(n); return n; };
  const link = (a, b) => edges.push([a.id, b.id]);
  const col = (...ns) => { cols.push(ns.filter(Boolean)); return ns.filter(Boolean); };

  const client = mk('client', has(/mobile/) ? 'Mobile / web clients' : 'Clients');
  why.push('Clients send the requests.'); col(client);
  let entry = client, chain = [];
  const step = n => { link(entry, n); entry = n; chain.push(n); col(n); };
  if (f.global && !f.media) { step(mk('dns', 'DNS')); why.push('DNS routes users to the nearest healthy entry point.'); }
  if (f.limit) { step(mk('limiter', 'Rate limiter')); why.push('A rate limiter protects the backend from abuse and spikes.'); }
  const lb = mk('lb', 'Load balancer'); step(lb);
  why.push('A load balancer spreads traffic across servers and removes the single point of failure of one server.');
  if (f.micro || (f.api && f.scale)) { step(mk('gateway', 'API gateway')); why.push('An API gateway is the single front door for auth, routing and limits.'); }

  const stateful = f.chat;
  const n = f.scale || f.ha ? 2 : 1;
  const apps = [];
  for (let i = 1; i <= n; i++) {
    const a = mk(f.micro ? 'micro' : stateful ? 'stateful' : 'web', f.micro ? 'Service ' + String.fromCharCode(64 + i) : (stateful ? 'Chat server ' : 'App server ') + i);
    apps.push(a); link(entry, a);
  }
  col(...apps);
  why.push(stateful ? 'Chat/real-time needs long-lived connections, so servers are stateful and a routing layer must find the right one.'
    : 'Stateless app servers can be cloned behind the load balancer, so adding capacity is just adding servers.');

  // data tier
  const mid = [], data = [];
  let cache = null, db;
  if (f.readHeavy || f.scale) { cache = mk('cache', 'Cache (Redis)'); mid.push(cache); why.push('A cache answers hot reads from memory so the database sees far fewer requests.'); }
  if (f.huge) { db = mk('shard', 'Sharded DB'); why.push('Sharding splits data across many databases by key so no single node holds everything.'); }
  else if (f.nosql) { db = mk('nosql', 'NoSQL store'); why.push('A NoSQL store handles high write volume and flexible data and scales horizontally.'); }
  else { db = mk('sql', 'SQL database'); why.push('A relational database gives transactions and consistent data for the core records.'); }
  data.push(db);
  let replica = null;
  if ((f.readHeavy || f.ha) && db.type === 'sql') { replica = mk('replica', 'Read replica'); data.push(replica); why.push('A read replica serves reads and acts as a standby if the primary fails.'); }
  let queue = null, worker = null;
  if (f.async) { queue = mk('queue', 'Job queue'); worker = mk('worker', 'Workers'); mid.push(queue); data.push(worker); why.push('A queue lets slow work (email, payments, processing) happen in the background without making users wait; workers drain it at their own pace.'); }
  let stream = null;
  if (f.events && !queue) { stream = mk('stream', 'Event stream'); mid.push(stream); worker = mk('worker', 'Stream consumers'); data.push(worker); why.push('An event stream (Kafka-style) records events once and lets several consumers process them independently.'); }
  let blob = null, cdn = null;
  if (f.media) { blob = mk('blob', 'Object storage'); data.push(blob); why.push('Large files go to object storage, not the database.'); }
  if (f.media || f.global) { cdn = mk('cdn', 'CDN'); why.push('A CDN caches static content near users so most requests never reach your servers.'); }
  let search = null;
  if (f.search) { search = mk('search', 'Search index'); data.push(search); why.push('A search index answers text queries the database is poor at.'); }
  let monitor = null;
  if (f.monitor) { monitor = mk('monitor', 'Monitoring'); data.push(monitor); why.push('Monitoring and alerting tell you something is wrong before users do.'); }

  if (mid.length) col(...mid);
  col(...data);
  if (cdn) cdn._top = true;

  // edges
  apps.forEach(a => {
    if (cache) link(a, cache); else link(a, db);
    if (queue) link(a, queue);
    if (stream) link(a, stream);
    if (blob) link(a, blob);
    if (search) link(a, search);
  });
  if (cache) link(cache, db);
  if (replica) link(db, replica);
  if (queue) { link(queue, worker); link(worker, db); }
  if (stream) { link(stream, worker); link(worker, db); }
  if (cdn) { link(client, cdn); if (blob) link(blob, cdn); }
  if (monitor) apps.forEach(a => link(a, monitor));

  // layout: columns left to right, each centred vertically
  const body = cols.map(c => c.filter(n => n !== cdn));
  const tall = Math.max(...body.map(c => c.length));
  const mid_row = 6 + (tall * 6) / 2;
  const out = [];
  body.forEach((c, ci) => c.forEach((nd, ri) => out.push([nd.id, nd.type, 2 + ci * 10, Math.round(mid_row - (c.length * 6) / 2 + ri * 6), nd.label])));
  if (cdn) out.push([cdn.id, cdn.type, 2 + (body.length - 1) * 10, 0, cdn.label]);

  const title = prompt.trim().replace(/\s+/g, ' ');
  return {
    name: 'Generated: ' + (title.length > 48 ? title.slice(0, 45) + '…' : title),
    note: '<b>Why each piece:</b> <ul class="why">' + why.map(w => '<li>' + w + '</li>').join('') + '</ul><i>Generated by keyword rules from your prompt, not an AI model. Treat it as a starting point and edit freely.</i>',
    nodes: out, edges,
  };
}
