/* Medal drawings. The shape says the area (a plate for strength, a shield for bodyweight, a
   finisher's medal for cardio, a target for goals, a laurel for consistency), the metal says
   how far up its ladder a step is, and an earned medal hangs from the area's ribbon. Ranks are
   pennants that get darker and richer level by level, with a frame that goes from none to
   steel, silver, gold, and gold with wings for Elite. Gradients are defined once per page. */
(function (root) {
  'use strict';

  const f = (n) => n.toFixed(2);
  const polar = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function burst(cx, cy, outer, inner, points) {
    let d = '';
    for (let i = 0; i < points * 2; i++) {
      const [x, y] = polar(cx, cy, i % 2 ? inner : outer, (i / (points * 2)) * Math.PI * 2 - Math.PI / 2);
      d += `${i ? 'L' : 'M'}${f(x)} ${f(y)}`;
    }
    return `${d}Z`;
  }
  // A grip slot cut into a plate's rim.
  function slot(a) {
    const [r1, r2, span] = [17.6, 21.4, 0.42];
    const [x1, y1] = polar(32, 43, r2, a - span);
    const [x2, y2] = polar(32, 43, r2, a + span);
    const [x3, y3] = polar(32, 43, r1, a + span * 0.8);
    const [x4, y4] = polar(32, 43, r1, a - span * 0.8);
    return `M${f(x1)} ${f(y1)}A${r2} ${r2} 0 0 1 ${f(x2)} ${f(y2)}L${f(x3)} ${f(y3)}A${r1} ${r1} 0 0 0 ${f(x4)} ${f(y4)}Z`;
  }
  function leaves(side) {
    let out = '';
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + side * (0.5 + i * 0.4);
      const [x, y] = polar(32, 43, 21.5, a);
      out += `<ellipse class="dt" cx="${f(x)}" cy="${f(y)}" rx="2.1" ry="4.4" transform="rotate(${f((a * 180) / Math.PI + side * 118)} ${f(x)} ${f(y)})"/>`;
    }
    return out;
  }
  const fontSize = (text, base) => base - [0, 0, 0, 2, 3.5][Math.min(4, String(text).length)] - (String(text).length > 4 ? 1.5 : 0);
  const label = (t, y, base) => `<text x="32" y="${y}" font-size="${fontSize(t, base)}">${esc(t)}</text>`;
  const shine = (d) => `<path class="shine" d="${d}"/>`;

  const FACES = {
    strength: (t) => `<circle class="face" cx="32" cy="43" r="23"/>${[-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6].map((a) => `<path class="dt" d="${slot(a)}"/>`).join('')}
      <circle class="rim" cx="32" cy="43" r="15.6"/>${shine('M19.5 38A13.5 13.5 0 0 1 27 30.2')}${label(t, 43.5, 13.5)}`,
    bodyweight: (t) => `<path class="face" d="M10 21H54V41C54 54 44 62 32 67C20 62 10 54 10 41Z"/>
      <path class="rim" d="M14.5 25.5H49.5V41C49.5 51 42 57.5 32 62C22 57.5 14.5 51 14.5 41Z"/>${shine('M18 29.5H30')}${label(t, 42, 14)}`,
    cardio: (t) => `<path class="face" d="${burst(32, 43, 24, 21, 18)}"/><circle class="rim" cx="32" cy="43" r="17"/>${shine('M20.5 38.5A12.5 12.5 0 0 1 27.5 31')}${label(t, 43.5, 14)}`,
    goals: (t) => `<circle class="face" cx="32" cy="43" r="23"/><circle class="rim" cx="32" cy="43" r="19.6"/><circle class="rim thin" cx="32" cy="43" r="16.2"/>
      ${shine('M20 38A13 13 0 0 1 27 30.8')}${label(t, 43.5, 13.5)}`,
    consistency: (t) => `${leaves(1)}${leaves(-1)}<circle class="face" cx="32" cy="43" r="17.5"/><circle class="rim" cx="32" cy="43" r="14.5"/>
      ${shine('M22.5 39A10.5 10.5 0 0 1 28 33.2')}${label(t, 43.5, 12.5)}`,
  };
  const RIBBON = '<path class="rib" d="M14 0H25L35 22L29 25Z"/><path class="rib rib-back" d="M50 0H39L29 22L35 25Z"/>';
  const STATE = { earned: 'is-e', next: 'is-n', locked: 'is-l' };
  const box = (size, cls, body) => `<svg class="ms-medal ${cls}" width="${size}" height="${Math.round((size * 68) / 64)}" viewBox="0 0 64 68" aria-hidden="true">${body}</svg>`;

  // metal: bronze | silver | gold. Next and not-yet medals are drawn as outlines.
  function medal(area, text, state, metal, size) {
    return box(size, `${STATE[state]} m-${metal} a-${area}`, `${RIBBON}${(FACES[area] || FACES.strength)(text)}`);
  }

  const PENNANT = 'M9 3H39Q44 3 44 8V36L24 49L4 36V8Q4 3 9 3Z';
  const PENNANT_RIM = 'M10.5 6.8H37.5Q40.2 6.8 40.2 9.5V34L24 44.6L7.8 34V9.5Q7.8 6.8 10.5 6.8Z';
  const FRAME = ['', '', 'steel', 'silver', 'gold', 'gold'];
  // The pennant for levels 1 (Beginner) to 5 (Elite), in a 48 x 52 box.
  function pennant(level, wings) {
    if (!(level >= 1)) return `<path class="pen-off" d="${PENNANT}"/>`;
    const y = (i) => 15.5 + i * 6.6;
    const chevron = (i, cls) => `<path class="${cls}" d="M14.5 ${f(y(i))}L24 ${f(y(i) + 5.4)}L33.5 ${f(y(i))}"/>`;
    const mid = (i) => i - (level - 1) / 2 + 1.5;
    const marks = level >= 5
      ? `<path class="mark-shadow" d="${burst(24, 25.3, 10, 4.5, 5)}"/><path class="mark star" d="${burst(24, 24, 10, 4.5, 5)}"/>`
      : Array.from({ length: level }, (_, i) => (level >= 3 ? chevron(mid(i) + 0.18, 'chev-shadow') : '') + chevron(mid(i), 'chev')).join('');
    const extra = level >= 5 && wings
      ? `<path class="rays" d="${burst(24, 25, 31, 20, 16)}"/>${[[3, 12, -30], [1.5, 18, -12], [2.5, 24, 6]].map(([x, yy, d]) => `<ellipse class="wing" cx="${x}" cy="${yy}" rx="6.5" ry="2.4" transform="rotate(${d} ${x} ${yy})"/><ellipse class="wing" cx="${48 - x}" cy="${yy}" rx="6.5" ry="2.4" transform="rotate(${-d} ${48 - x} ${yy})"/>`).join('')}`
      : '';
    const frame = FRAME[level] ? ` frame-${FRAME[level]}` : '';
    return `${extra}<path class="pen${frame}" d="${PENNANT}"/>${level >= 2 ? `<path class="pen-rim" d="${PENNANT_RIM}"/><path class="shine" d="M11.5 10.5H${level >= 3 ? 20 : 16}"/>` : ''}${marks}`;
  }
  function crest(level, size) {
    return `<svg class="ms-crest lv-${level || 0}" width="${size}" height="${Math.round((size * 60) / 58)}" viewBox="-5 -6 58 60" aria-hidden="true">${pennant(level, true)}</svg>`;
  }
  // A rank medal: the crest on the area's ribbon.
  function rankMedal(area, level, state, size) {
    const body = state === 'earned' ? pennant(level, true) : `<path class="pen-${state === 'next' ? 'next' : 'off'}" d="${PENNANT}"/>`;
    return box(size, `${STATE[state]} is-rank lv-${level} a-${area}`, `${RIBBON}<g transform="translate(9 17) scale(0.96)">${body}</g>`);
  }

  const stops = (id, list, dir = 'x1="0" y1="0" x2="1" y2="1"') => `<linearGradient id="${id}" ${dir}>${list.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const RANKS = [
    ['#eceef0', '#bcc2c8', '#949ba3'], ['#d4e6da', '#86ad95', '#587d65'], ['#93bef1', '#2f73cc', '#1a488c'],
    ['#ad8ff2', '#5a2fc4', '#2f137a'], ['#4b4380', '#1d1840', '#0b0920'],
  ];
  const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
    ${stops('ms-gold', [[0, '#fbe6a6'], [0.42, '#e0ae47'], [1, '#a5701a']])}
    ${stops('ms-silver', [[0, '#ffffff'], [0.3, '#eef2f6'], [0.62, '#c4ccd6'], [1, '#8d99a8']])}
    ${stops('ms-bronze', [[0, '#dcb497'], [0.45, '#b07d5a'], [1, '#7a5136']])}
    ${RANKS.map((c, i) => stops(`ms-rank-${i + 1}`, [[0, c[0]], [0.5, c[1]], [1, c[2]]], 'x1="0" y1="0" x2=".9" y2="1"')).join('')}
    ${stops('ms-frame-steel', [[0, '#e3e7eb'], [1, '#7d858e']])}
    ${stops('ms-frame-silver', [[0, '#ffffff'], [0.45, '#d5dbe2'], [1, '#8592a1']])}
    ${stops('ms-frame-gold', [[0, '#fff0b8'], [0.4, '#e8b64c'], [1, '#9c6512']])}
    <radialGradient id="ms-rays" cx=".5" cy=".5" r=".5"><stop offset=".35" stop-color="#ffd36b" stop-opacity=".9"/><stop offset="1" stop-color="#ffb23d" stop-opacity="0"/></radialGradient>
  </defs></svg>`;
  function install(doc) {
    if (!doc.getElementById('ms-gold')) doc.body.insertAdjacentHTML('afterbegin', DEFS);
  }

  const api = { medal, crest, rankMedal, install };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FitMedalArt = api;
})(typeof window !== 'undefined' ? window : globalThis);
