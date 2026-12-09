// Thin outline icons (neon line-art look) + one hue per component family.
const HEX = { CYAN: '#5FBED0', TEAL: '#74D3C3', AMBER: '#F2C14E', PINK: '#F27BA4', PURPLE: '#A99BEF', GREEN: '#4FC08D', RED: '#E5676B' };
const HUES = {
  client: HEX.CYAN, web: HEX.CYAN, stateful: HEX.CYAN, micro: HEX.CYAN, monitor: HEX.CYAN,
  worker: HEX.TEAL, sql: HEX.TEAL, nosql: HEX.TEAL, replica: HEX.TEAL, blob: HEX.TEAL, search: HEX.TEAL,
  cache: HEX.AMBER, localcache: HEX.AMBER, queue: HEX.AMBER, stream: HEX.AMBER,
  lb: HEX.PINK, shard: HEX.PINK, breaker: HEX.PINK,
  dns: HEX.PURPLE, cdn: HEX.PURPLE, gateway: HEX.PURPLE, limiter: HEX.PURPLE,
};
const cyl = '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>';
const ICONS = {
  client: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/><circle cx="12" cy="9" r="2"/>',
  dns: '<circle cx="12" cy="12" r="9"/><path d="M12 5l2.2 6.2L12 19l-2.2-7.8z"/>',
  cdn: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  lb: '<circle cx="12" cy="4.5" r="2"/><path d="M12 6.5v4M12 10.5L5 16M12 10.5V16M12 10.5L19 16"/><rect x="3" y="16" width="4" height="4" rx="1"/><rect x="10" y="16" width="4" height="4" rx="1"/><rect x="17" y="16" width="4" height="4" rx="1"/>',
  gateway: '<path d="M12 2.5l8 4.5v10l-8 4.5-8-4.5V7z"/><path d="M8 12h8M13 9l3 3-3 3"/>',
  web: '<rect x="3.5" y="4" width="17" height="6.5" rx="1.8"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.8"/><path d="M7 7.25h.01M7 16.75h.01M11 7.25h6M11 16.75h6"/>',
  stateful: '<rect x="3.5" y="4" width="17" height="6.5" rx="1.8"/><rect x="3.5" y="13.5" width="17" height="6.5" rx="1.8"/><circle cx="7" cy="7.25" r="1" fill="currentColor"/><circle cx="7" cy="16.75" r="1" fill="currentColor"/><path d="M11 7.25h6M11 16.75h3"/>',
  micro: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="14.5" y="14.5" width="5" height="5" rx="1" transform="rotate(12 17 17)"/>',
  worker: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="6.5"/>',
  cache: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
  localcache: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9.5 2.5v3.5M14.5 2.5v3.5M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/><path d="M13 8.5l-3 4h3l-1 3 3-4h-3z"/>',
  sql: cyl + '<path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>',
  nosql: '<rect x="8" y="3" width="12" height="14" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h10M11.5 8h5M11.5 11.5h5"/>',
  replica: cyl + '<path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" stroke-dasharray="2.5 2.5"/>',
  shard: '<rect x="2.5" y="6" width="5.5" height="12" rx="1.5"/><rect x="9.25" y="6" width="5.5" height="12" rx="1.5"/><rect x="16" y="6" width="5.5" height="12" rx="1.5"/><path d="M5.25 10h.01M12 10h.01M18.75 10h.01"/>',
  blob: '<ellipse cx="12" cy="6" rx="8" ry="2.8"/><path d="M4 6l2 13c.2 1.2 2.7 2.2 6 2.2s5.8-1 6-2.2L20 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
  queue: '<rect x="2.5" y="8" width="19" height="8" rx="2"/><path d="M8 8v8M13 8v8M18 8v8"/><rect x="3.5" y="9.2" width="3.5" height="5.6" rx="0.6" fill="currentColor" stroke="none"/>',
  stream: '<path d="M3 7c3-3 6 3 9 0s6 3 9 0M3 12c3-3 6 3 9 0s6 3 9 0M3 17c3-3 6 3 9 0s6 3 9 0"/>',
  limiter: '<rect x="7" y="2.5" width="10" height="19" rx="3"/><circle cx="12" cy="8" r="1.8"/><circle cx="12" cy="12.5" r="1.8"/><circle cx="12" cy="17" r="1.8"/>',
  breaker: '<circle cx="5" cy="14" r="1.8"/><circle cx="19" cy="14" r="1.8"/><path d="M2 14h1.2M20.8 14H22M6.5 12.5L16 6"/>',
  monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M6 13l3-3.5 3 2.5 4-5M8 21h8M12 17v4"/>',
};
const ico = type => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${ICONS[type]}</svg>`;
const hueOf = type => HUES[type] || HEX.CYAN;
