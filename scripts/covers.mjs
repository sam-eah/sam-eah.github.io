/**
 * Article covers, drawn as SVG.
 *
 * - public/covers/<slug>.svg     always inlined in the page (inlineCover in lib/posts.ts), so it
 *                                follows the theme and reacts to hover (`.cover svg`, tailwind.css).
 * - public/covers/dark/<slug>.svg  dark copy with fixed colors, for the <img> thumbnails.
 * - public/covers/og/<slug>.png  raster copy for social previews (they don't accept SVG).
 *
 * Hover conventions: <g class="hl hN"> groups light up together and show the caption .cN,
 * .wire paths flow, .dim elements fade, .bg is hidden when inlined.
 *
 * Run: node scripts/covers.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const OUT = path.resolve('public/covers');
const OG = path.join(OUT, 'og');
const DARK = path.join(OUT, 'dark');

// ---------------------------------------------------------------- palette & primitives

// Every color is a CSS variable from tailwind.css, so inlined covers follow the theme.
// The fallback is the light theme's value: it is what the PNG copies are drawn with.
const token = (name, r, g, b) => `rgb(var(--${name}, ${r} ${g} ${b}))`;

const C = {
  teal: token('apricot-deep', 164, 74, 20),
  blue: token('denim-deep', 43, 92, 124),
  indigo: token('accent', 161, 44, 82),
  violet: token('lilac-deep', 111, 73, 138),
  amber: token('butter-deep', 122, 91, 0),
  rose: token('accent', 161, 44, 82),
  green: token('pistachio-deep', 82, 99, 24),
  ink: token('ink', 53, 32, 43),
  text: token('text', 78, 58, 68),
  muted: token('muted', 118, 93, 104),
  dim: token('muted', 118, 93, 104),
  panel: token('bg', 250, 236, 231),
  deep: token('panel', 255, 247, 243),
};
// Boxes are filled with the pastel of their color, strokes and text use the deep one.
const PASTEL = {
  [C.teal]: token('apricot-tint', 246, 184, 143),
  [C.blue]: token('denim-tint', 175, 200, 218),
  [C.violet]: token('lilac-tint', 205, 182, 223),
  [C.amber]: token('butter-tint', 242, 212, 121),
  [C.green]: token('pistachio-tint', 196, 208, 143),
};
const MONO = "'Recursive Mono', 'Cascadia Code', Consolas, monospace";
const SANS = "'Recursive Sans', 'Segoe UI', system-ui, sans-serif";

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ');

function text(x, y, s, { size = 14, fill = C.text, weight, mono, anchor, opacity } = {}) {
  return `<text ${attrs({
    x,
    y,
    'font-size': size,
    fill,
    'font-weight': weight,
    'font-family': mono ? MONO : undefined,
    'text-anchor': anchor,
    'fill-opacity': opacity,
  })}>${esc(s)}</text>`;
}

function rect(x, y, w, h, { fill = C.ink, fo = 0.035, stroke = C.ink, so = 0.08, sw = 1, dash } = {}) {
  if (PASTEL[fill]) {
    fill = PASTEL[fill];
    fo = Math.min(1, +(fo * 4).toFixed(2));
  }
  so = Math.min(1, +(so * 2).toFixed(2));
  return `<rect ${attrs({
    x,
    y,
    width: w,
    height: h,
    fill,
    'fill-opacity': fo,
    stroke,
    'stroke-opacity': stroke === 'none' ? undefined : so,
    'stroke-width': stroke === 'none' ? undefined : sw,
    'stroke-dasharray': dash,
  })}/>`;
}

/** An editor / browser window, reduced to a frame and a title. */
function win(x, y, w, h, title = '') {
  return `<g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${C.panel}" stroke="${C.ink}" stroke-opacity="0.45"/>
    <line x1="${x}" y1="${y + 36}" x2="${x + w}" y2="${y + 36}" stroke="${C.ink}" stroke-opacity="0.2"/>
    ${text(x + 18, y + 23, title, { size: 12.5, fill: C.muted, mono: true })}
  </g>`;
}

/** Opaque backing, so that wires stop at the edge of a box. */
const back = (x, y, w, h) => rect(x, y, w, h, { fill: C.deep, fo: 1, stroke: 'none' });

/** Box tinted with a color, optional title and mono subtitle. */
function box(x, y, w, h, color, { title, sub, fo = 0.1, so = 0.55, dash, size = 15 } = {}) {
  const ty = sub ? y + h / 2 - 3 : y + h / 2 + 5;
  return `<g>${back(x, y, w, h)}${rect(x, y, w, h, { fill: color, fo, stroke: color, so, dash })}${
    title ? text(x + w / 2, ty, title, { size, fill: C.ink, weight: 600, anchor: 'middle' }) : ''
  }${sub ? text(x + w / 2, ty + 19, sub, { size: 12, fill: C.text, mono: true, anchor: 'middle' }) : ''}</g>`;
}

const pill = (x, y, w, label, color, { h = 28, size = 12.5, fo = 0.12, mono = true, ink = C.ink } = {}) =>
  `<g>${back(x, y, w, h)}${rect(x, y, w, h, { fill: color, fo, stroke: color, so: 0.6 })}${text(x + w / 2, y + h / 2 + size / 2.8, label, {
    size,
    fill: ink,
    mono,
    anchor: 'middle',
    weight: 600,
  })}</g>`;

const wire = (d, color, w = 2) =>
  `<path class="wire" d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-dasharray="3 6" stroke-linecap="round"/>`;
const dot = (x, y, color, r = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const skel = (x, y, w, { fill = C.text, o = 0.5, h = 8 } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${o}"/>`;
const hl = (i, color, ...parts) => `<g class="hl h${i}" color="${color}">${parts.join('')}</g>`;
const dim = (...parts) => `<g class="dim">${parts.join('')}</g>`;

/** Horizontal message arrow (sequence diagrams). */
function msg(x1, x2, y, label, color) {
  const d = Math.sign(x2 - x1);
  return `${wire(`M${x1} ${y} H${x2 - 6 * d}`, color)}<polygon points="${x2},${y} ${x2 - 9 * d},${y - 5} ${x2 - 9 * d},${y + 5}" fill="${color}"/>${text(
    (x1 + x2) / 2,
    y - 9,
    label,
    { size: 12.5, fill: C.text, mono: true, anchor: 'middle' },
  )}`;
}

/** Database cylinder. */
function cyl(cx, y, w, h, color, label, sub) {
  const rx = w / 2;
  const ry = 12;
  return `<g>
    <path d="M${cx - rx} ${y} v${h} a${rx} ${ry} 0 0 0 ${w} 0 v${-h}" fill="${color}" fill-opacity="0.12" stroke="${color}" stroke-opacity="0.6"/>
    <path d="M${cx - rx} ${y + h * 0.45} a${rx} ${ry} 0 0 0 ${w} 0" fill="none" stroke="${color}" stroke-opacity="0.3"/>
    <ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-opacity="0.7"/>
    ${text(cx, y + h * 0.3 + 6, label, { size: 15, fill: C.ink, weight: 600, anchor: 'middle' })}
    ${sub ? text(cx, y + h * 0.3 + 26, sub, { size: 11.5, fill: C.muted, mono: true, anchor: 'middle' }) : ''}
  </g>`;
}

// ---------------------------------------------------------------- code with light highlighting

const TOKEN =
  /("[^"]*"|'[^']*')|(\/\/.*$)|\b(const|let|await|async|class|interface|for|of|return|resource|module|provider|import|export|type|from|query|def|SELECT|FROM|WHERE|AND|ORDER|BY|LIMIT|OFFSET|ILIKE|true|false)\b|\b(\d+(?:\.\d+)?)\b/g;
const TOKEN_COLORS = [C.green, C.dim, C.rose, C.teal];

function highlight(line) {
  let out = '';
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    out += esc(line.slice(last, m.index));
    const kind = m.slice(1).findIndex((g) => g !== undefined);
    out += `<tspan fill="${TOKEN_COLORS[kind]}">${esc(m[0])}</tspan>`;
    last = m.index + m[0].length;
  }
  return out + esc(line.slice(last));
}

/** One line of code; `line` is a string (auto-highlighted) or { t, c } for a flat color. */
function codeLine(x, y, line, size = 13) {
  const body = typeof line === 'string' ? highlight(line) : esc(line.t);
  const fill = typeof line === 'string' ? C.text : line.c;
  return `<text x="${x}" y="${y}" font-size="${size}" font-family="${MONO}" fill="${fill}" xml:space="preserve" style="white-space:pre">${body}</text>`;
}
const code = (x, y, lines, { size = 13, lh = 20 } = {}) => lines.map((l, i) => codeLine(x, y + i * lh, l, size));

// ---------------------------------------------------------------- stylised city map

function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** City map clipped to a rect. */
function cityMap(id, x, y, w, h, seed = 3) {
  const r = rng(seed);
  const x2 = x + w;
  const y2 = y + h;
  let s = `<clipPath id="@-${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>`;
  s += `<g clip-path="url(#@-${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${C.deep}"/>`;
  for (let i = 0; i < 4; i++) {
    const px = x + r() * w;
    const py = y + r() * h;
    const pw = 50 + r() * 90;
    const ph = 40 + r() * 70;
    s += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="${PASTEL[C.green]}" fill-opacity="0.6" transform="rotate(${-8 + r() * 16} ${px} ${py})"/>`;
  }
  for (let gx = x + 20; gx < x2; gx += 38 + r() * 18) {
    s += `<line x1="${gx + (r() - 0.5) * 30}" y1="${y}" x2="${gx + (r() - 0.5) * 30}" y2="${y2}" stroke="${C.ink}" stroke-opacity="0.13" stroke-width="1.5"/>`;
  }
  for (let gy = y + 20; gy < y2; gy += 34 + r() * 18) {
    s += `<line x1="${x}" y1="${gy + (r() - 0.5) * 24}" x2="${x2}" y2="${gy + (r() - 0.5) * 24}" stroke="${C.ink}" stroke-opacity="0.13" stroke-width="1.5"/>`;
  }
  s += `<path d="M${x - 20} ${y + h * 0.78} C${x + w * 0.3} ${y + h * 0.55} ${x + w * 0.55} ${y + h * 0.95} ${x2 + 20} ${y + h * 0.42}" fill="none" stroke="${PASTEL[C.blue]}" stroke-width="22"/>`;
  s += `<path d="M${x - 20} ${y + h * 0.78} C${x + w * 0.3} ${y + h * 0.55} ${x + w * 0.55} ${y + h * 0.95} ${x2 + 20} ${y + h * 0.42}" fill="none" stroke="${C.blue}" stroke-opacity="0.2" stroke-width="8"/>`;
  s += `<path d="M${x} ${y + h * 0.2} C${x + w * 0.4} ${y + h * 0.3} ${x + w * 0.6} ${y + h * 0.1} ${x2} ${y + h * 0.25}" fill="none" stroke="${C.ink}" stroke-opacity="0.28" stroke-width="4"/>`;
  s += `<path d="M${x + w * 0.35} ${y} C${x + w * 0.4} ${y + h * 0.4} ${x + w * 0.3} ${y + h * 0.7} ${x + w * 0.42} ${y2}" fill="none" stroke="${C.ink}" stroke-opacity="0.28" stroke-width="4"/>`;
  return s + '</g>';
}

const marker = (x, y, color, r = 6) =>
  `<g><circle cx="${x}" cy="${y}" r="${r * 2.2}" fill="${color}" fill-opacity="0.2"/><circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${C.panel}" stroke-width="2"/></g>`;

// ---------------------------------------------------------------- frame

function frame(id, body, captions) {
  const caps = captions
    .map((c, i) => {
      const [label, color] = Array.isArray(c) ? c : [c, C.muted];
      return `<text class="cap c${i}" x="600" y="572" font-size="15" text-anchor="middle" font-family="${MONO}" fill="${color}"${
        i ? ' opacity="0"' : ''
      }>${esc(label)}</text>`;
    })
    .join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 600" width="1200" height="600" font-family="${SANS}">
  <rect class="bg" width="1200" height="600" fill="${C.deep}"/>
  ${body.join('\n  ')}
  ${caps}
</svg>
`.replaceAll('@-', `${id}-`);
}

// ---------------------------------------------------------------- covers

const covers = {};

covers['asg-fargate'] = () => {
  const az = (y, name) =>
    rect(560, y, 530, 205, { fo: 0.02, stroke: C.muted, so: 0.35, dash: '5 6' }) +
    text(1072, y + 28, name, { size: 12.5, fill: C.muted, mono: true, anchor: 'end' });
  const task = (x, y) => box(x, y, 90, 70, C.blue, { title: 'task', sub: 'app:v42', size: 14 });
  const ghost = (x, y) => box(x, y, 90, 70, C.amber, { title: '+1', sub: 'scaling', fo: 0.06, dash: '4 5' });
  return frame(
    'asg',
    [
      dim(az(70, 'eu-west-1a'), az(295, 'eu-west-1b'), task(580, 120), task(685, 120), task(580, 345), task(685, 345)),
      hl(
        1,
        C.teal,
        box(110, 250, 150, 70, C.teal, { title: 'Users', sub: 'HTTPS' }),
        wire('M260 285 H330', C.teal),
        box(330, 250, 170, 70, C.teal, { title: 'Load balancer', sub: 'ALB · :443' }),
        wire('M500 285 C540 285 540 155 580 155', C.teal),
        wire('M500 285 C540 285 540 380 580 380', C.teal),
        dot(580, 155, C.teal),
        dot(580, 380, C.teal),
      ),
      hl(
        2,
        C.amber,
        box(330, 380, 170, 125, C.amber, { fo: 0.08 }),
        text(415, 405, 'Auto scaling', { size: 15, fill: C.ink, weight: 600, anchor: 'middle' }),
        `<line x1="345" y1="445" x2="485" y2="445" stroke="${C.amber}" stroke-opacity="0.5" stroke-dasharray="4 4"/>`,
        text(347, 438, 'target CPU 70%', { size: 11, fill: C.amber, mono: true }),
        `<polyline points="345,488 365,478 385,482 405,462 425,442 445,434 465,458 485,474" fill="none" stroke="${C.amber}" stroke-width="2.2" stroke-linejoin="round"/>`,
        ghost(790, 120),
        ghost(790, 345),
        wire('M500 470 C650 480 835 480 835 415', C.amber),
      ),
      hl(
        3,
        C.violet,
        box(910, 120, 160, 70, C.violet, { title: 'RDS MySQL', sub: 'primary' }),
        box(910, 345, 160, 70, C.violet, { title: 'RDS MySQL', sub: 'standby' }),
        wire('M990 190 V345', C.violet),
        text(1002, 272, 'sync', { size: 12, fill: C.violet, mono: true }),
      ),
      hl(4, C.indigo, box(330, 95, 170, 70, C.indigo, { title: 'ECR', sub: 'app:v42' }), wire('M500 130 C560 130 600 100 625 120', C.indigo)),
    ],
    [
      'Fargate tasks behind a load balancer, spread over two availability zones',
      ['the ALB spreads traffic over healthy tasks in both zones', C.teal],
      ['CPU above target → the service adds tasks, then scales back in', C.amber],
      ['Multi-AZ RDS: a synchronous standby takes over if a zone fails', C.violet],
      ['tasks pull the image from ECR: no server to patch', C.indigo],
    ],
  );
};

covers['aws-cost-optimization'] = () => {
  const sun = (x, y) => `<circle cx="${x}" cy="${y}" r="6" fill="${C.amber}"/>`;
  const moon = (x, y) => `<path d="M${x + 3} ${y - 8}a8 8 0 1 0 6 12a6.5 6.5 0 0 1-6-12z" fill="${C.violet}"/>`;
  const resources = [
    ['Auto Scaling group', 'desired 2 → 0'],
    ['EC2 instances', 'running → stopped'],
    ['RDS', 'available → stopped'],
    ['Redshift', 'available → paused'],
    ['CloudWatch alarms', 'actions disabled'],
  ];
  const rows = resources.map(([name, sub], i) => {
    const y = 80 + i * 62;
    return `${box(780, y, 320, 52, C.violet, { fo: 0.07 })}${text(798, y + 22, name, { size: 14, fill: C.ink, weight: 600 })}${text(798, y + 40, sub, {
      size: 12,
      fill: C.muted,
      mono: true,
    })}${rect(1030, y + 15, 46, 22, { fill: C.dim, fo: 0.5, stroke: 'none' })}<circle cx="1042" cy="${y + 26}" r="8" fill="${C.muted}"/>`;
  });
  const bars = Array.from({ length: 24 }, (_, h) => {
    const x = 125 + h * 40;
    const day = h >= 7 && h < 20;
    const after = day ? 70 : 12;
    return `${rect(x, 445, 28, 70, { fill: 'none', stroke: C.muted, so: 0.3, dash: '3 3' })}${rect(x, 515 - after, 28, after, {
     
      fill: C.green,
      fo: 0.55,
      stroke: 'none',
    })}`;
  });
  return frame(
    'cost',
    [
      hl(
        1,
        C.teal,
        box(100, 90, 240, 170, C.teal, { fo: 0.07 }),
        text(220, 122, 'EventBridge', { size: 16, fill: C.ink, weight: 600, anchor: 'middle' }),
        sun(128, 166),
        text(146, 170, 'cron(0 7 ? * MON-FRI *)', { size: 12, fill: C.text, mono: true }),
        moon(124, 206),
        text(146, 210, 'cron(0 20 ? * MON-FRI *)', { size: 12, fill: C.text, mono: true }),
        text(220, 244, 'start · stop', { size: 12, fill: C.muted, mono: true, anchor: 'middle' }),
        wire('M340 175 H390', C.teal),
      ),
      hl(
        2,
        C.blue,
        `<g>${win(390, 80, 340, 300, 'resource_handler.py')}</g>`,
        pill(660, 87, 60, 'λ', C.blue, { h: 22, size: 13 }),
        ...code(408, 140, [
          '@dataclass(frozen=True)',
          'class ResourceHandler:',
          '    fetch: Callable[[str], list]',
          '    start: Callable[[list], list]',
          '    stop: Callable[[list], list]',
          '    tag: Callable[[list, str], list]',
          '    to_list: Callable[[list], list]',
          '',
          'def lambda_handler(event, context):',
          '    return ACTIONS[event["action"]]()',
        ], { size: 12.5 }),
        ...resources.map((_, i) => wire(`M730 230 C755 230 755 ${106 + i * 62} 780 ${106 + i * 62}`, C.blue)),
      ),
      hl(3, C.violet, ...rows),
      hl(
        4,
        C.green,
        rect(100, 415, 1000, 120, { fo: 0.02 }),
        text(125, 436, 'hourly cost · one weekday', { size: 12, fill: C.muted, mono: true }),
        pill(1010, 420, 70, '−55%', C.green, { h: 22, size: 12 }),
        ...bars,
      ),
    ],
    [
      'turn non-production resources off at night with one scheduled Lambda',
      ['EventBridge triggers the Lambda every evening and every morning', C.teal],
      ['one ResourceHandler per service: fetch, start, stop, tag', C.blue],
      ['ASG to 0, EC2 and RDS stopped, Redshift paused, alarms muted', C.violet],
      ['nights off: most of the compute bill of these environments disappears', C.green],
    ],
  );
};

covers['enhancing-component-performance'] = () => {
  const nodes = [
    ['App', 285, 130, 110],
    ['Header', 125, 220, 110],
    ['List', 285, 220, 110],
    ['Footer', 445, 220, 110],
    ['Item', 180, 310, 100],
    ['Item', 290, 310, 100],
    ['Item', 400, 310, 100],
  ];
  const edges = (dx) =>
    [
      [340, 170, 180, 220],
      [340, 170, 340, 220],
      [340, 170, 500, 220],
      [340, 260, 230, 310],
      [340, 260, 340, 310],
      [340, 260, 450, 310],
    ]
      .map(([a, b, c, d]) => `<line x1="${a + dx}" y1="${b}" x2="${c + dx}" y2="${d}" stroke="${C.ink}" stroke-opacity="0.15"/>`)
      .join('');
  const tree = (dx) =>
    edges(dx) +
    nodes
      .map(([n, x, y, w]) => rect(x + dx, y, w, 40, { fo: 0.04, so: 0.12 }) + text(x + dx + w / 2, y + 25, n, { size: 14, fill: C.ink, anchor: 'middle' }))
      .join('');
  const rerender = nodes.map(([, x, y, w]) => rect(x, y, w, 40, { fill: C.amber, fo: 0.09, stroke: C.amber, so: 0.8 })).join('');
  const memo = [nodes[1], nodes[3], nodes[4], nodes[5], nodes[6]].map(([, x, y, w]) => pill(x + w - 34, y - 11, 46, 'memo', C.teal, { h: 18, size: 10.5 })).join('');
  return frame(
    'perf',
    [
      win(90, 70, 500, 460, 'React · setCount(c + 1)'),
      win(610, 70, 500, 460, 'Solid · setCount(c + 1)'),
      dim(tree(0), tree(520)),
      hl(
        1,
        C.amber,
        `<g>${rerender}</g>`,
        pill(150, 140, 110, 'setCount', C.amber, { h: 22, size: 11.5 }),
        text(115, 400, '7 components re-render', { size: 14, fill: C.amber, mono: true }),
      ),
      hl(2, C.teal, memo, ...code(115, 445, ['const Header = memo(HeaderImpl)', 'const items = useMemo(() => build(list), [list])'], { size: 12.5 })),
      hl(
        3,
        C.violet,
        pill(640, 135, 100, 'count()', C.violet, { h: 30, size: 13 }),
        wire('M740 150 C760 150 760 160 760 200 L760 290 Q760 300 770 300 L850 300 Q860 300 860 310', C.violet),
        `<g>${rect(830, 318, 60, 24, { fill: C.violet, fo: 0.35, stroke: C.violet, so: 0.9 })}</g>`,
        text(635, 400, '1 text node updates', { size: 14, fill: C.violet, mono: true }),
        ...code(635, 445, ['const [count, setCount] = createSignal(0)', '<span>{count()}</span> // only this'], { size: 12.5 }),
      ),
    ],
    [
      'the same state change, a very different amount of work',
      ['React re-renders the component and its whole subtree', C.amber],
      ['memo, composition and stable props cut the cascade short', C.teal],
      ['signals update the one DOM node that reads them, no re-render', C.violet],
    ],
  );
};

covers['exploring-aws-services'] = () =>
  frame(
    'aws',
    [
      hl(
        1,
        C.teal,
        rect(100, 60, 1000, 470, { fill: C.teal, fo: 0.02, stroke: C.teal, so: 0.4, dash: '6 6' }),
        text(120, 88, 'Region · eu-west-1', { size: 13, fill: C.teal, mono: true }),
        rect(255, 135, 405, 360, { fill: 'none', stroke: C.teal, so: 0.45, dash: '4 6' }),
        rect(670, 135, 395, 360, { fill: 'none', stroke: C.teal, so: 0.45, dash: '4 6' }),
        text(645, 157, 'eu-west-1a', { size: 11.5, fill: C.teal, mono: true, anchor: 'end' }),
        text(1050, 157, 'eu-west-1b', { size: 11.5, fill: C.teal, mono: true, anchor: 'end' }),
      ),
      hl(
        2,
        C.blue,
        rect(240, 100, 840, 410, { fill: C.blue, fo: 0.03, stroke: C.blue, so: 0.5 }),
        text(258, 124, 'VPC 10.0.0.0/16', { size: 13, fill: C.blue, mono: true }),
        rect(270, 170, 375, 90, { fill: C.blue, fo: 0.05, stroke: C.blue, so: 0.3 }),
        rect(685, 170, 365, 90, { fill: C.blue, fo: 0.05, stroke: C.blue, so: 0.3 }),
        rect(270, 275, 375, 205, { fill: C.blue, fo: 0.03, stroke: C.blue, so: 0.25 }),
        rect(685, 275, 365, 205, { fill: C.blue, fo: 0.03, stroke: C.blue, so: 0.25 }),
        text(282, 187, 'public subnet', { size: 11, fill: C.muted, mono: true }),
        text(697, 187, 'public subnet', { size: 11, fill: C.muted, mono: true }),
        text(282, 292, 'private subnet', { size: 11, fill: C.muted, mono: true }),
        text(697, 292, 'private subnet', { size: 11, fill: C.muted, mono: true }),
        box(150, 195, 110, 50, C.blue, { title: 'IGW', sub: 'internet' }),
      ),
      hl(
        3,
        C.amber,
        rect(280, 296, 595, 76, { fill: 'none', stroke: C.amber, so: 0.6, dash: '5 5' }),
        box(290, 300, 160, 64, C.amber, { title: 'EC2', sub: '+ EBS 30 GB' }),
        box(705, 300, 160, 64, C.amber, { title: 'EC2', sub: '+ EBS 30 GB' }),
        text(578, 337, 'Auto Scaling group', { size: 12, fill: C.amber, mono: true, anchor: 'middle' }),
      ),
      hl(
        4,
        C.violet,
        box(120, 400, 110, 64, C.violet, { title: 'ECR', sub: 'images' }),
        wire('M230 427 H290', C.violet),
        wire('M230 445 C260 492 640 492 705 440', C.violet),
        box(290, 395, 160, 64, C.violet, { title: 'Fargate task', sub: 'ECS service' }),
        box(705, 395, 160, 64, C.violet, { title: 'Fargate task', sub: 'ECS service' }),
      ),
      hl(
        5,
        C.indigo,
        box(400, 195, 540, 48, C.indigo, { title: 'Application Load Balancer' }),
        wire('M370 243 V300', C.indigo),
        wire('M785 243 V300', C.indigo),
      ),
    ],
    [
      'the building blocks most AWS applications start from',
      ['a region holds several isolated availability zones', C.teal],
      ['a VPC with a public and a private subnet in each zone', C.blue],
      ['EC2 instances with EBS volumes, kept at the right count by an Auto Scaling group', C.amber],
      ['images in ECR, run as Fargate tasks: containers without servers', C.violet],
      ['one load balancer in the public subnets, targets in both zones', C.indigo],
    ],
  );

covers['exploring-terraform'] = () => {
  const steps = ['init', 'validate', 'plan', 'apply', 'destroy'];
  const stepPill = (i, color) => pill(105 + i * 210, 455, 160, `$ terraform ${steps[i]}`, color, { h: 40, size: 13 });
  const arrows = steps
    .slice(1)
    .map((_, i) => `<line x1="${265 + i * 210}" y1="475" x2="${315 + i * 210}" y2="475" stroke="${C.ink}" stroke-opacity="0.18" stroke-dasharray="3 5"/>`)
    .join('');
  const res = [
    ['aws_instance.web', 't3.micro'],
    ['aws_security_group', 'web'],
    ['aws_s3_bucket', 'logs'],
    ['module.network', 'vpc + subnets'],
  ];
  return frame(
    'tf',
    [
      dim(arrows, stepPill(0, C.muted), stepPill(1, C.muted), stepPill(4, C.muted)),
      hl(
        1,
        C.teal,
        `<g>${win(90, 80, 390, 330, 'main.tf')}</g>`,
        ...code(110, 140, [
          'provider "aws" {',
          '  region = "eu-west-1"',
          '}',
          '',
          'module "network" {',
          '  source = "./modules/vpc"',
          '}',
          '',
          'resource "aws_instance" "web" {',
          '  ami           = var.ami',
          '  instance_type = "t3.micro"',
          '  subnet_id     = module.network.id',
          '}',
        ]),
      ),
      hl(
        2,
        C.blue,
        wire('M480 180 H520', C.blue),
        `<g>${win(520, 80, 300, 210, '$ terraform plan')}</g>`,
        ...code(540, 140, [
          { t: '+ aws_instance.web', c: C.green },
          { t: '+ aws_security_group.web', c: C.green },
          { t: '~ aws_s3_bucket.logs', c: C.amber },
          { t: '- aws_eip.old', c: C.rose },
          '',
          { t: 'Plan: 2 to add, 1 to change,', c: C.muted },
          { t: '      1 to destroy.', c: C.muted },
        ], { lh: 21 }),
        stepPill(2, C.blue),
      ),
      hl(
        3,
        C.violet,
        wire('M820 180 H860', C.violet),
        rect(860, 80, 240, 330, { fill: C.violet, fo: 0.04, stroke: C.violet, so: 0.4 }),
        text(880, 106, 'AWS · eu-west-1', { size: 12.5, fill: C.violet, mono: true }),
        ...res.map(([t, s], i) => box(880, 122 + i * 66, 200, 54, C.violet, { title: t, sub: s, size: 13.5 })),
        stepPill(3, C.violet),
      ),
      hl(
        4,
        C.amber,
        box(520, 330, 300, 80, C.amber, { title: 'terraform.tfstate', sub: 'S3 backend · DynamoDB lock' }),
        wire('M670 290 V330', C.amber),
        wire('M860 372 H820', C.amber),
      ),
    ],
    [
      'describe the infrastructure, review the diff, apply it',
      ['providers, modules and resources: infrastructure as plain code', C.teal],
      ['plan compares code, state and reality before anything changes', C.blue],
      ['apply calls the AWS APIs to create, update or destroy resources', C.violet],
      ['remote state in S3, locked so two applies never collide', C.amber],
    ],
  );
};

covers['graphql-and-alternatives'] = () => {
  const col = (x, title, sub, color) =>
    rect(x, 70, 310, 455, { fill: color, fo: 0.04, stroke: color, so: 0.35 }) +
    text(x + 24, 110, title, { size: 22, fill: color, weight: 700 }) +
    text(x + 24, 132, sub, { size: 12, fill: C.muted, mono: true });
  const client = (x, color) => box(x + 24, 155, 262, 46, color, { title: 'client', size: 14, fo: 0.08 });
  const note = (x, s) => text(x + 24, 505, s, { size: 12, fill: C.muted, mono: true });
  const rest = 95;
  const gql = 445;
  const trpc = 795;
  return frame(
    'gql',
    [
      hl(
        1,
        C.amber,
        col(rest, 'REST', 'one URL per resource', C.amber),
        client(rest, C.amber),
        wire(`M${rest + 36} 201 V376`, C.amber),
        ...['GET /users/1', 'GET /users/1/posts', 'GET /posts/7/comments'].map(
          (e, i) => dot(rest + 36, 247 + i * 50, C.amber) + pill(rest + 56, 233 + i * 50, 230, e, C.amber, { h: 30, size: 12.5 }),
        ),
        rect(rest + 24, 390, 262, 86, { fo: 0.03 }),
        skel(rest + 40, 406, 140),
        skel(rest + 40, 424, 200, { o: 0.15 }),
        skel(rest + 40, 442, 170, { o: 0.15 }),
        text(rest + 270, 466, 'over-fetching', { size: 11, fill: C.amber, mono: true, anchor: 'end' }),
        note(rest, '3 requests · fixed shapes'),
      ),
      hl(
        2,
        C.violet,
        col(gql, 'GraphQL', 'one endpoint, client-shaped', C.violet),
        client(gql, C.violet),
        ...code(gql + 40, 232, ['query {', '  user(id: 1) {', '    name', '    posts { title }', '  }', '}'], { size: 12.5, lh: 18 }),
        wire(`M${gql + 155} 201 C${gql + 280} 230 ${gql + 280} 300 ${gql + 210} 352`, C.violet),
        pill(gql + 90, 340, 130, 'POST /graphql', C.violet, { h: 28, size: 12 }),
        ...['User', 'Post', 'Comment'].map(
          (r, i) => wire(`M${gql + 155} 368 L${gql + 63 + i * 92} 410`, C.violet) + box(gql + 24 + i * 92, 410, 78, 40, C.violet, { title: r, size: 12.5 }),
        ),
        note(gql, '1 request · resolvers, N+1, cache'),
      ),
      hl(
        3,
        C.teal,
        col(trpc, 'tRPC', 'typed function calls', C.teal),
        client(trpc, C.teal),
        ...code(trpc + 40, 232, ['const user = await trpc', '  .user.byId.query(1)', '', 'user.posts[0].title', '//   ^? string'], { size: 12.5, lh: 18 }),
        wire(`M${trpc + 155} 330 V350`, C.teal),
        box(trpc + 24, 350, 262, 50, C.teal, { title: 'AppRouter', sub: 'import type', size: 14 }),
        wire(`M${trpc + 155} 400 V420`, C.teal),
        box(trpc + 24, 420, 262, 46, C.teal, { title: 'server', size: 14, fo: 0.06 }),
        note(trpc, 'typed calls · TS end to end'),
      ),
    ],
    [
      'three ways for a client to ask a server for data',
      ['REST: several round trips, responses shaped by the server', C.amber],
      ['GraphQL: one query shaped by the client, complexity moves to the backend', C.violet],
      ['tRPC: plain function calls, types shared from server to client', C.teal],
    ],
  );
};

covers['just_show_a_spinner'] = () => {
  const spinner = (x, y, color) =>
    `<g transform="translate(${x} ${y})"><circle r="11" fill="none" stroke="${C.ink}" stroke-opacity="0.15" stroke-width="3"/><path d="M0 -11A11 11 0 0 1 11 0" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="0.9s" repeatCount="indefinite"/></path></g>`;
  return frame(
    'spin',
    [
      hl(
        1,
        C.teal,
        rect(90, 70, 1020, 200, { fill: C.teal, fo: 0.03, stroke: C.teal, so: 0.3 }),
        text(115, 102, 'Just show a spinner', { size: 17, fill: C.teal, weight: 700 }),
        box(140, 155, 150, 56, C.teal, { title: 'Save', fo: 0.08 }),
        wire('M290 183 H420', C.teal),
        box(420, 155, 190, 56, C.teal, { fo: 0.14 }),
        spinner(452, 183, C.teal),
        text(530, 189, 'Saving…', { size: 15, fill: C.ink, weight: 600, anchor: 'middle' }),
        wire('M610 183 H860', C.teal),
        text(735, 172, 'await save()', { size: 12, fill: C.muted, mono: true, anchor: 'middle' }),
        box(860, 155, 180, 56, C.teal, { title: '✓ Saved', fo: 0.08 }),
        text(115, 252, 'one state to show, nothing to undo', { size: 12, fill: C.muted, mono: true }),
      ),
      hl(
        2,
        C.rose,
        rect(90, 295, 1020, 235, { fill: C.rose, fo: 0.03, stroke: C.rose, so: 0.3 }),
        text(115, 327, 'Optimistic update', { size: 17, fill: C.rose, weight: 700 }),
        box(140, 380, 150, 56, C.rose, { title: 'Save', fo: 0.08 }),
        wire('M290 408 H330', C.rose),
        box(330, 380, 190, 56, C.rose, { title: 'UI updated', sub: 'before the server' }),
        wire('M520 408 H560', C.rose),
        box(560, 380, 170, 56, C.rose, { title: 'request', sub: 'in flight', fo: 0.06 }),
        wire('M730 408 C775 408 775 358 820 358', C.green),
        wire('M730 408 C775 408 775 416 820 416', C.rose),
        wire('M730 408 C775 408 775 474 820 474', C.amber),
        box(820, 335, 250, 46, C.green, { title: '✓ confirmed', size: 14 }),
        box(820, 393, 250, 46, C.rose, { title: '↺ rollback + error toast', size: 14 }),
        box(820, 451, 250, 46, C.amber, { title: '⚠ conflict · refetch', size: 14 }),
        wire('M1070 416 H1085 Q1095 416 1095 426 V505 Q1095 515 1085 515 H435 Q425 515 425 505 V436', C.rose),
      ),
    ],
    [
      'a spinner is honest, simple feedback',
      ['click, spinner, result: one state to handle, nothing to roll back', C.teal],
      ['optimistic UI feels instant, but every failure path needs a rollback', C.rose],
    ],
  );
};

covers['navigating_serverless_microservices_landscape'] = () => {
  const col = (x, title, sub, color) =>
    rect(x, 70, 310, 455, { fill: color, fo: 0.04, stroke: color, so: 0.35 }) +
    text(x + 24, 110, title, { size: 22, fill: color, weight: 700 }) +
    text(x + 24, 132, sub, { size: 12, fill: C.muted, mono: true });
  const note = (x, s) => text(x + 24, 505, s, { size: 12, fill: C.muted, mono: true });
  const m = 95;
  const ms = 445;
  const sl = 795;
  const svc = [
    ['auth', ms + 30, 225],
    ['orders', ms + 180, 225],
    ['billing', ms + 30, 315],
    ['catalog', ms + 180, 315],
    ['notify', ms + 105, 400],
  ];
  const center = (i) => [svc[i][1] + 50, svc[i][2] + 22];
  const mesh = [
    [0, 1],
    [1, 2],
    [1, 3],
    [2, 4],
    [3, 4],
    [0, 2],
  ]
    .map(([a, b]) => {
      const [x1, y1] = center(a);
      const [x2, y2] = center(b);
      return wire(`M${x1} ${y1} L${x2} ${y2}`, C.blue, 1.6);
    })
    .join('');
  return frame(
    'srv',
    [
      hl(
        1,
        C.teal,
        col(m, 'Monolith', 'one app, one database', C.teal),
        box(m + 40, 160, 230, 210, C.teal, { fo: 0.07 }),
        text(m + 60, 186, 'app', { size: 14, fill: C.ink, weight: 600, mono: true }),
        ...['auth', 'orders', 'billing', 'catalog'].map((s, i) => rect(m + 60, 200 + i * 40, 190, 30, { fill: C.teal, fo: 0.12, stroke: 'none' }) + text(m + 76, 220 + i * 40, s, { size: 12.5, fill: C.text, mono: true })),
        wire(`M${m + 155} 370 V398`, C.teal),
        cyl(m + 155, 410, 120, 40, C.teal, 'Postgres'),
        note(m, 'one deploy · one bill · one repo'),
      ),
      hl(
        2,
        C.blue,
        col(ms, 'Microservices', 'one service per domain', C.blue),
        pill(ms + 105, 160, 100, 'gateway', C.blue, { h: 30 }),
        ...svc.slice(0, 4).map((_, i) => wire(`M${ms + 155} 190 L${center(i)[0]} ${svc[i][2]}`, C.blue, 1.6)),
        mesh,
        ...svc.map(([n, x, y]) => box(x, y, 100, 44, C.blue, { title: n, size: 13.5, fo: 0.14 })),
        note(ms, 'network · tracing · versioning'),
      ),
      hl(
        3,
        C.violet,
        col(sl, 'Serverless', 'functions + managed services', C.violet),
        ...['HTTP', 'queue', 'cron'].map((e, i) => pill(sl + 24, 165 + i * 60, 80, e, C.violet, { h: 30, fo: 0.06 })),
        ...['λ createOrder', 'λ charge', 'λ report'].map((f, i) => wire(`M${sl + 104} ${180 + i * 60} H${sl + 150}`, C.violet) + box(sl + 150, 162 + i * 60, 136, 36, C.violet, { title: f, size: 12.5 })),
        ...['DynamoDB', 'S3', 'SQS'].map((s, i) => wire(`M${sl + 218} 318 L${sl + 64 + i * 90} 395`, C.violet, 1.6) + pill(sl + 24 + i * 90, 395, 80, s, C.violet, { h: 28, size: 11.5, fo: 0.06 })),
        text(sl + 24, 462, 'cost', { size: 11, fill: C.muted, mono: true }),
        `<polyline points="${sl + 60},480 ${sl + 120},477 ${sl + 170},471 ${sl + 215},462 ${sl + 255},450 ${sl + 285},436" fill="none" stroke="${C.violet}" stroke-width="2.2"/>`,
        `<line x1="${sl + 60}" y1="482" x2="${sl + 286}" y2="482" stroke="${C.ink}" stroke-opacity="0.15"/>`,
        note(sl, 'pay per call · lock-in'),
      ),
    ],
    [
      'pick the architecture that fits the team, not the hype',
      ['a monolith: one deploy, one bill, easy to reason about', C.teal],
      ['microservices: independent teams, at the price of a distributed system', C.blue],
      ['serverless: no servers to run, but costs and lock-in grow with usage', C.violet],
    ],
  );
};

covers['nuxt-auth'] = () => {
  const life = (x, label, sub) =>
    box(x - 100, 75, 200, 46, C.muted, { title: label, sub, size: 14, fo: 0.06, so: 0.3 }) +
    `<line x1="${x}" y1="121" x2="${x}" y2="525" stroke="${C.ink}" stroke-opacity="0.14" stroke-dasharray="4 6"/>`;
  const B = 260;
  const S = 600;
  const K = 940;
  return frame(
    'auth',
    [
      dim(life(B, 'Browser', 'cookie jar'), life(S, 'Nuxt server', 'server/api'), life(K, 'Session store', 'useStorage()')),
      hl(1, C.teal, msg(B, S, 168, 'POST /api/login', C.teal), msg(S, K, 205, 'setItem(sessionId, user)', C.teal), msg(S, B, 245, 'Set-Cookie: sessionId; HttpOnly', C.teal)),
      hl(2, C.blue, msg(B, S, 305, 'GET /api/orders + cookie', C.blue), msg(S, K, 342, 'getItem(sessionId)', C.blue), msg(K, S, 378, 'user', C.blue)),
      hl(
        3,
        C.violet,
        box(40, 300, 170, 130, C.violet, { fo: 0.08 }),
        `<circle cx="80" cy="340" r="16" fill="${C.violet}" fill-opacity="0.5"/>`,
        skel(104, 332, 86, { o: 0.7 }),
        skel(104, 348, 60, { o: 0.35 }),
        text(58, 386, 'useUser()', { size: 13, fill: C.ink, mono: true }),
        text(58, 410, '<UserMenu />', { size: 13, fill: C.muted, mono: true }),
      ),
      hl(
        4,
        C.amber,
        box(S - 22, 402, 44, 54, C.amber, { fo: 0.2 }),
        text(S + 36, 434, "can(user, 'orders:read')", { size: 12.5, fill: C.amber, mono: true }),
        msg(S, B, 492, '200 · or 403', C.amber),
      ),
    ],
    [
      'cookie sessions in Nuxt: no JWT, no client-side secrets',
      ['login stores the session server-side and sets an HttpOnly cookie', C.teal],
      ['every request carries the cookie; the server resolves the user', C.blue],
      ['a useUser() composable shares the user with every component', C.violet],
      ['permissions are checked on the server, the UI only mirrors them', C.amber],
    ],
  );
};

covers['nuxt-search-pagination'] = () => {
  const rows = ['Dune', 'Dune Messiah', 'Children of Dune', 'God Emperor of Dune', 'Heretics of Dune'];
  return frame(
    'search',
    [
      win(90, 70, 520, 460, '/books?q=dune&status=read&page=2'),
      win(650, 70, 460, 230, 'server/api/books.get.ts'),
      win(650, 330, 460, 200, 'SQL'),
      dim(
        ...rows.map(
          (r, i) =>
            rect(115, 190 + i * 46, 470, 38, { fo: 0.03 }) +
            text(135, 214 + i * 46, r, { size: 14, fill: C.ink }) +
            pill(505, 197 + i * 46, 60, 'read', C.muted, { h: 22, size: 11, fo: 0.08, ink: C.text }),
        ),
        codeLine(670, 130, 'const Query = z.object({', 12.5),
        codeLine(670, 218, '})', 12.5),
        codeLine(670, 240, 'getValidatedQuery(event, Query.parse)', 12.5),
        codeLine(670, 390, 'SELECT * FROM books', 13),
        codeLine(670, 456, 'ORDER BY title', 13),
      ),
      hl(
        1,
        C.teal,
        `<g>${rect(115, 125, 220, 40, { fill: C.teal, fo: 0.08, stroke: C.teal, so: 0.6 })}</g>`,
        `<circle cx="138" cy="143" r="7" fill="none" stroke="${C.teal}" stroke-width="2"/><path d="m143 148 5 5" stroke="${C.teal}" stroke-width="2" stroke-linecap="round"/>`,
        text(158, 150, 'dune', { size: 15, fill: C.ink }),
        codeLine(670, 152, "  q: z.string().optional(),", 12.5),
        codeLine(670, 412, "WHERE title ILIKE '%dune%'", 13),
      ),
      hl(
        2,
        C.blue,
        `<g>${rect(350, 125, 130, 40, { fill: C.blue, fo: 0.1, stroke: C.blue, so: 0.6 })}</g>`,
        text(368, 150, 'read', { size: 14, fill: C.ink }),
        text(462, 150, '▾', { size: 13, fill: C.muted, anchor: 'end' }),
        codeLine(670, 174, "  status: z.enum(['read', 'todo']),", 12.5),
        codeLine(670, 434, "  AND status = 'read'", 13),
      ),
      hl(
        3,
        C.violet,
        ...[1, 2, 3, 4, 5].map((p) =>
          p === 2
            ? `<g>${rect(115 + (p - 1) * 44, 440, 36, 36, { fill: C.violet, fo: 0.2, stroke: C.violet, so: 0.8 })}${text(133 + (p - 1) * 44, 463, '2', {
                size: 14,
                fill: C.ink,
                weight: 600,
                anchor: 'middle',
              })}</g>`
            : rect(115 + (p - 1) * 44, 440, 36, 36, {}) + text(133 + (p - 1) * 44, 463, String(p), { size: 14, fill: C.muted, anchor: 'middle' }),
        ),
        text(585, 463, 'page 2 of 5 · 48 results', { size: 12, fill: C.muted, mono: true, anchor: 'end' }),
        codeLine(670, 196, '  page: z.coerce.number().default(1),', 12.5),
        codeLine(670, 478, 'LIMIT 10 OFFSET 10', 13),
      ),
    ],
    [
      'query params in, validated, turned into one SQL query',
      ['q → an ILIKE search on the title', C.teal],
      ['status → a validated enum, then a WHERE clause', C.blue],
      ['page → LIMIT / OFFSET, plus a total count for the pager', C.violet],
    ],
  );
};

covers['rethinking_redux'] = () => {
  const steps = ['View', 'action', 'dispatch', 'middleware', 'reducer', 'store', 'selector'];
  const pos = steps.map((_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / steps.length;
    return [350 + 170 * Math.cos(a), 255 + 112 * Math.sin(a)];
  });
  const files = ['actions.ts', 'types.ts', 'reducer.ts', 'selectors.ts', 'store.ts', 'hooks.ts', 'thunks.ts', 'slice.test.ts'];
  return frame(
    'redux',
    [
      win(90, 70, 520, 460, 'redux · one counter'),
      hl(
        1,
        C.amber,
        ...pos.map(([x, y], i) => {
          const [nx, ny] = pos[(i + 1) % pos.length];
          return wire(`M${x} ${y} L${nx} ${ny}`, C.amber, 1.6);
        }),
        ...pos.map(([x, y], i) => pill(x - 55, y - 16, 110, steps[i], C.amber, { h: 32, size: 12.5, fo: 0.14 })),
        ...files.map((f, i) => pill(115 + (i % 4) * 122, 420 + Math.floor(i / 4) * 40, 112, f, C.muted, { h: 28, size: 11, fo: 0.06, ink: C.text })),
      ),
      hl(
        2,
        C.teal,
        box(650, 70, 460, 140, C.teal, { fo: 0.05 }),
        text(674, 100, 'Zustand', { size: 18, fill: C.teal, weight: 700 }),
        ...code(674, 130, ['const useCart = create((set) => ({', '  items: [],', '  add: (item) => set(push(item)),', '}))'], { size: 12.5, lh: 19 }),
      ),
      hl(
        3,
        C.blue,
        box(650, 225, 460, 140, C.blue, { fo: 0.05 }),
        text(674, 255, 'Jotai', { size: 18, fill: C.blue, weight: 700 }),
        wire('M780 312 H830', C.blue),
        wire('M950 312 H990', C.blue),
        pill(674, 296, 106, 'countAtom', C.blue, { h: 32, size: 12 }),
        pill(830, 296, 120, 'doubledAtom', C.blue, { h: 32, size: 12 }),
        pill(990, 296, 96, '<Count/>', C.blue, { h: 32, size: 12, fo: 0.05 }),
        text(674, 350, 'derived atoms, subscribed per component', { size: 12, fill: C.muted, mono: true }),
      ),
      hl(
        4,
        C.violet,
        box(650, 380, 460, 150, C.violet, { fo: 0.05 }),
        text(674, 410, 'Nano Stores', { size: 18, fill: C.violet, weight: 700 }),
        codeLine(674, 442, 'export const $cart = atom<Item[]>([])', 12.5),
        ...['React', 'Vue', 'Svelte', 'Astro'].map((f, i) => pill(674 + i * 84, 470, 74, f, C.violet, { h: 28, size: 12, fo: 0.08 })),
      ),
    ],
    [
      'global state without the ceremony',
      ['Redux: actions, reducers, selectors and many files for one value', C.amber],
      ['Zustand: a store is a hook, updates are plain functions', C.teal],
      ['Jotai: small atoms, derived atoms, components read only what they need', C.blue],
      ['Nano Stores: tiny framework-agnostic atoms, ideal for islands', C.violet],
    ],
  );
};

const CITY_POINTS = [
  [0.22, 0.3],
  [0.38, 0.22],
  [0.55, 0.42],
  [0.7, 0.28],
  [0.3, 0.62],
  [0.62, 0.7],
  [0.82, 0.55],
  [0.46, 0.58],
  [0.15, 0.8],
];

covers['simple-web-gis-app'] = () =>
  frame(
    'gis',
    [
      win(660, 70, 440, 460, 'Angular · OpenLayers'),
      dim(cityMap('map', 661, 107, 438, 422, 5)),
      hl(1, C.teal, cyl(200, 190, 170, 160, C.teal, 'PostGIS', 'POINT · SRID 4326'), text(200, 410, 'geometry next to columns', { size: 12, fill: C.muted, mono: true, anchor: 'middle' })),
      hl(
        2,
        C.blue,
        wire('M285 270 H350', C.blue),
        `<g>${win(350, 150, 270, 240, 'GET /api/cities/')}</g>`,
        ...code(368, 210, ['{ "type": "Feature",', '  "geometry": {', '    "type": "Point",', '    "coordinates":', '      [2.35, 48.85] },', '  "properties": {', '    "name": "Paris" } }'], { size: 12, lh: 22 }),
        wire('M620 270 H660', C.blue),
      ),
      hl(3, C.violet, ...CITY_POINTS.map(([px, py]) => marker(661 + px * 438, 107 + py * 422, C.violet))),
    ],
    [
      'a full web GIS stack: database, API, map',
      ['PostGIS stores real geometries next to regular columns', C.teal],
      ['Django and DRF serve the features as GeoJSON', C.blue],
      ['Angular and OpenLayers draw them on an interactive map', C.violet],
    ],
  );

covers['web-gis-app-part-1-back'] = () => {
  const table = [
    ['1', 'Paris', 'POINT(2.35 48.85)'],
    ['2', 'Lyon', 'POINT(4.83 45.76)'],
    ['3', 'Marseille', 'POINT(5.37 43.29)'],
  ];
  return frame(
    'back',
    [
      hl(
        1,
        C.amber,
        ...['cities.shp', 'cities.shx', 'cities.dbf', 'cities.prj'].map((f, i) => pill(100, 95 + i * 42, 170, f, C.amber, { h: 32, size: 12.5, fo: 0.08 })),
        wire('M270 175 H320', C.amber),
        box(320, 115, 220, 120, C.amber, { fo: 0.07 }),
        text(340, 146, 'Import', { size: 15, fill: C.ink, weight: 600 }),
        text(340, 178, '$ ogrinfo cities.shp', { size: 12.5, fill: C.text, mono: true }),
        text(340, 204, 'LayerMapping(City, …)', { size: 12.5, fill: C.text, mono: true }),
        wire('M540 175 H580', C.amber),
      ),
      hl(
        2,
        C.teal,
        box(580, 80, 520, 190, C.teal, { fo: 0.05 }),
        text(600, 106, 'PostGIS · cities_city', { size: 12.5, fill: C.teal, mono: true }),
        ...['id', 'name', 'location (geometry)'].map((h, i) => text([600, 650, 790][i], 138, h, { size: 12, fill: C.muted, mono: true })),
        `<line x1="596" y1="148" x2="1084" y2="148" stroke="${C.ink}" stroke-opacity="0.12"/>`,
        ...table.flatMap((row, r) => row.map((c, i) => text([600, 650, 790][i], 176 + r * 32, c, { size: 13, fill: i === 2 ? C.teal : C.ink, mono: true }))),
      ),
      hl(
        3,
        C.blue,
        wire('M640 270 C640 288 420 282 420 300', C.blue),
        `<g>${win(90, 300, 490, 230, 'models.py · serializers.py')}</g>`,
        ...code(110, 360, [
          'class City(models.Model):',
          '    name = models.CharField(max_length=100)',
          '    location = models.PointField(srid=4326)',
          '',
          'class CitySerializer(GeoFeatureModelSerializer):',
          '    class Meta:',
          '        model = City',
          '        geo_field = "location"',
        ], { size: 12.5, lh: 19 }),
      ),
      hl(
        4,
        C.violet,
        wire('M580 415 H620', C.violet),
        `<g>${win(620, 300, 480, 230, 'GET /api/cities/')}</g>`,
        ...code(640, 360, [
          '{',
          '  "type": "FeatureCollection",',
          '  "features": [{',
          '    "type": "Feature",',
          '    "geometry": { "type": "Point",',
          '      "coordinates": [2.35, 48.85] },',
          '    "properties": { "name": "Paris" }',
          '  }]',
          '}',
        ], { size: 12.5, lh: 18.5 }),
      ),
    ],
    [
      'from a shapefile to a GeoJSON API with Django and PostGIS',
      ['inspect the shapefile with ogrinfo, load it with LayerMapping', C.amber],
      ['PostGIS keeps a real, indexed geometry column', C.teal],
      ['a GeoDjango model and a DRF-GIS serializer', C.blue],
      ['the API answers with a standard GeoJSON FeatureCollection', C.violet],
    ],
  );
};

covers['web-gis-app-part-2-front'] = () => {
  const mx = 91;
  const my = 97;
  const mw = 718;
  const mh = 432;
  const P = (px, py) => [mx + px * mw, my + py * mh];
  const [popX, popY] = P(0.55, 0.42);
  const layerRow = (y, name, type, color) =>
    `${rect(862, y, 18, 18, { fill: color, fo: 0.5, stroke: color, so: 0.9 })}<path d="M866 ${y + 9} l4 4 l7 -8" fill="none" stroke="${C.panel}" stroke-width="2"/>${text(
      892,
      y + 9,
      name,
      { size: 14, fill: C.ink, weight: 600 },
    )}${text(892, y + 27, type, { size: 11.5, fill: C.muted, mono: true })}`;
  return frame(
    'front',
    [
      win(90, 60, 720, 470, 'localhost:4200 · OpenLayers'),
      dim(cityMap('map', mx, my, mw, mh, 11)),
      rect(840, 60, 260, 470, { fill: C.panel, fo: 1, stroke: C.ink, so: 0.1 }),
      text(862, 92, 'Layers', { size: 16, fill: C.ink, weight: 700 }),
      dim(layerRow(312, 'OSM tiles', 'XYZ', C.muted)),
      hl(
        3,
        C.violet,
        `<g clip-path="url(#@-map)">
          <path d="M${mx + 40} ${my + 60} L${mx + 300} ${my + 30} L${mx + 340} ${my + 210} L${mx + 120} ${my + 260} Z" fill="${C.violet}" fill-opacity="0.14" stroke="${C.violet}" stroke-opacity="0.7" stroke-dasharray="6 4"/>
          <path d="M${mx + 420} ${my + 250} L${mx + 690} ${my + 200} L${mx + 700} ${my + 420} L${mx + 470} ${my + 430} Z" fill="${C.violet}" fill-opacity="0.14" stroke="${C.violet}" stroke-opacity="0.7" stroke-dasharray="6 4"/>
          <path d="M${mx + 340} ${my + 210} L${mx + 420} ${my + 250}" stroke="${C.violet}" stroke-opacity="0.7" stroke-dasharray="6 4"/>
        </g>`,
        layerRow(216, 'Districts', 'WFS · GeoServer', C.violet),
        layerRow(264, 'Land use', 'WMS · GeoServer', C.violet),
      ),
      hl(1, C.teal, ...CITY_POINTS.map(([px, py]) => marker(...P(px, py), C.teal)), layerRow(120, 'Cities', 'GeoJSON · Django API', C.teal)),
      hl(
        2,
        C.blue,
        marker(popX, popY, C.blue, 7),
        `<g>${rect(popX - 85, popY - 84, 170, 62, { fill: C.deep, fo: 1, stroke: C.blue, so: 0.8 })}<path d="M${popX - 8} ${popY - 22.5} L${popX} ${popY - 12} L${popX + 8} ${popY - 22.5}" fill="${C.deep}" stroke="${C.blue}" stroke-opacity="0.8"/></g>`,
        text(popX - 70, popY - 58, 'Paris', { size: 15, fill: C.ink, weight: 700 }),
        text(popX - 70, popY - 36, 'pop. 2.1M', { size: 12, fill: C.muted, mono: true }),
        layerRow(168, 'Popup', 'ol/Overlay', C.blue),
      ),
      hl(
        4,
        C.amber,
        `<g>${rect(110, 120, 34, 66, { fill: C.deep, fo: 0.95, stroke: C.amber, so: 0.7 })}</g>`,
        text(127, 146, '+', { size: 18, fill: C.ink, anchor: 'middle', weight: 600 }),
        text(127, 176, '−', { size: 18, fill: C.ink, anchor: 'middle', weight: 600 }),
        `<path d="M112 505 V511 H212 V505 M162 511 V507" fill="none" stroke="${C.amber}" stroke-width="2"/>`,
        text(220, 512, '2 km', { size: 11.5, fill: C.amber, mono: true }),
        pill(862, 430, 110, 'OpenLayers', C.amber, { h: 30, size: 12, fo: 0.08 }),
        pill(982, 430, 96, 'MapLibre', C.amber, { h: 30, size: 12, fo: 0.08 }),
        text(862, 488, 'same layers, two libraries', { size: 11.5, fill: C.muted, mono: true }),
      ),
    ],
    [
      'OpenLayers and MapLibre on top of the Django API',
      ['features from the API drawn as a vector layer', C.teal],
      ['overlays and popups anchored to map coordinates', C.blue],
      ['WMS images and WFS features served by GeoServer', C.violet],
      ['zoom and scale controls, and the same map in MapLibre', C.amber],
    ],
  );
};

covers['queryparams'] = () => {
  // every token has a fixed x so wires line up whatever the font
  const token = (x, s, color) => text(x, 96, s, { size: 15, fill: color, weight: 600, mono: true });
  const amp = (x) => text(x, 96, '&', { size: 15, fill: C.muted, mono: true });
  const row = (y, color, w1, w2, fo = 0.035) =>
    rect(190, y, 496, 58, color === C.violet ? { fill: color, fo, stroke: color, so: 0.5 } : {}) +
    rect(204, y + 12, 26, 34, { fill: color, fo: 0.25, stroke: 'none' }) +
    skel(246, y + 17, w1, { h: 10, o: 0.75 }) +
    skel(246, y + 35, w2, { fill: C.muted });
  const tab = (x, label) => rect(x, 172, 78, 40) + text(x + 39, 197, label, { fill: C.muted, weight: 600, anchor: 'middle' });
  const page = (x, n) => rect(x, 458, 36, 36) + text(x + 18, 481, n, { fill: C.muted, weight: 600, anchor: 'middle' });
  return frame(
    'qp',
    [
      win(150, 60, 900, 470),
      dim(
        text(336, 96, '/books?', { size: 15, fill: C.muted, mono: true }),
        amp(466),
        amp(588),
        amp(664),
        row(236, C.teal, 190, 120),
        row(372, C.blue, 170, 100),
        page(466, '1'),
        page(578, '3'),
      ),
      hl(
        1,
        C.teal,
        token(404, 'q=dune', C.teal),
        wire('M431 110 C431 140 300 140 300 172', C.teal),
        dot(431, 110, C.teal),
        box(190, 172, 230, 40, C.teal),
        `<circle cx="213" cy="190" r="7" fill="none" stroke="${C.teal}" stroke-width="2"/><path d="m218 195 5 5" stroke="${C.teal}" stroke-width="2"/>`,
        text(234, 197, 'dune', { size: 16, fill: C.ink }),
      ),
      hl(
        2,
        C.blue,
        token(480, 'status=read', C.blue),
        wire('M529 110 C529 140 563 140 563 172', C.blue),
        dot(529, 110, C.blue),
        tab(440, 'All'),
        box(524, 172, 78, 40, C.blue, { title: 'Read', size: 14, fo: 0.16 }),
        tab(608, 'To read'),
      ),
      hl(
        3,
        C.amber,
        token(602, 'page=2', C.amber),
        wire('M629 110 C629 140 704 140 704 180 V512 H540 V496', C.amber),
        dot(629, 110, C.amber),
        box(522, 458, 36, 36, C.amber, { title: '2', size: 14, fo: 0.2 }),
      ),
      hl(
        4,
        C.violet,
        token(678, 'book=42', C.violet),
        wire('M710 110 C710 140 820 140 820 182', C.violet),
        dot(710, 110, C.violet),
        row(304, C.violet, 230, 140, 0.1),
        box(722, 182, 290, 312, C.violet, { fo: 0.08 }),
        rect(744, 206, 74, 100, { fill: C.violet, fo: 0.25, stroke: 'none' }),
        skel(834, 212, 150, { fill: C.ink, o: 0.85, h: 12 }),
        skel(834, 234, 96, { fill: C.muted, o: 0.6, h: 9 }),
        pill(834, 258, 64, 'Read', C.blue, { h: 22, size: 11 }),
        ...[246, 226, 236, 150].map((w, i) => skel(744, 330 + i * 18, w, { fill: C.muted, o: 0.4 })),
        text(744, 466, '// opened from ?book=42', { size: 12.5, fill: C.violet, mono: true }),
      ),
    ],
    [
      'every piece of UI state lives in the URL: shareable, bookmarkable, back-button friendly',
      ['q=dune → the search field is filled on load', C.teal],
      ['status=read → the right filter tab is selected', C.blue],
      ['page=2 → a shared link lands on the same page', C.amber],
      ['book=42 → even the open detail panel survives a reload', C.violet],
    ],
  );
};

covers['reactivly-live-queries'] = () => {
  const client = (y, color, search, rows) =>
    box(930, y, 180, 74, color, { fo: 0.08 }) +
    rect(944, y + 12, 152, 20, { fill: C.ink, fo: 0.03 }) +
    text(952, y + 26, search, { size: 11.5, fill: C.text, mono: true }) +
    rows.map((w, i) => skel(944, y + 42 + i * 14, w, { fill: C.text, o: 0.35, h: 7 })).join('');
  const query = (y, color, arg) => box(530, y, 250, 84, color, { title: `searchItems(${arg})`, sub: '1 query, shared' });
  return frame(
    'rx',
    [
      hl(
        1,
        C.amber,
        pill(90, 130, 250, "INSERT INTO items …", C.amber, { h: 40, size: 14 }),
        wire('M215 170 V236', C.amber),
      ),
      hl(
        2,
        C.green,
        cyl(215, 250, 190, 150, C.green, 'Postgres', 'items'),
        wire('M310 320 C420 320 420 182 530 182', C.green),
        wire('M310 340 C420 340 420 402 530 402', C.green),
        pill(372, 280, 104, 'NOTIFY', C.green),
      ),
      hl(
        3,
        C.violet,
        query(140, C.violet, '"lamp"'),
        wire('M780 182 C860 182 860 107 930 107', C.violet),
        wire('M780 182 C860 182 860 201 930 201', C.violet),
        client(70, C.violet, 'lamp', [120, 96]),
        client(164, C.violet, 'lamp', [120, 96]),
      ),
      hl(
        4,
        C.blue,
        query(360, C.blue, '""'),
        wire('M780 402 C860 402 860 315 930 315', C.blue),
        wire('M780 402 H930', C.blue),
        wire('M780 402 C860 402 860 503 930 503', C.blue),
        client(278, C.blue, 'search…', [130, 88]),
        client(372, C.blue, 'search…', [130, 88]),
        client(466, C.blue, 'search…', [130, 88]),
      ),
    ],
    [
      'one write, one run per distinct query, every client up to date',
      ['a write from anywhere: your app, a script, psql', C.amber],
      ['a trigger notifies; only the queries that read the table run again', C.green],
      ['same argument, same query: these clients share one run', C.violet],
      ['another argument is another query, whatever the number of clients', C.blue],
    ],
  );
};

// ---------------------------------------------------------------- write files

fs.mkdirSync(OG, { recursive: true });
fs.mkdirSync(DARK, { recursive: true });

// Dark theme values, read from the stylesheet so there is a single source.
const darkBlock = fs.readFileSync('src/assets/styles/tailwind.css', 'utf-8').match(/^\.dark \{([\s\S]*?)^\}/m)[1];
const darkVars = Object.fromEntries([...darkBlock.matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
const darkValue = (name) => darkVars[name].replace(/^var\(--([\w-]+)\)$/, (_, ref) => darkVars[ref]);
const VAR = /var\(--([\w-]+), ([^)]+)\)/g;

const only = process.argv.slice(2);
for (const [slug, draw] of Object.entries(covers)) {
  if (only.length && !only.includes(slug)) continue;
  fs.writeFileSync(path.join(OUT, `${slug}.svg`), draw());
}

// Dark copies for thumbnails, raster ones for social previews.
for (const file of fs.readdirSync(OUT).filter((f) => f.endsWith('.svg'))) {
  const source = fs.readFileSync(path.join(OUT, file), 'utf-8');
  fs.writeFileSync(path.join(DARK, file), source.replace(VAR, (_, name) => darkValue(name)));
  // sharp doesn't know CSS variables: resolve them to their fallback
  const svg = source.replace(VAR, (_, name, rgb) => rgb.split(' ').join(', '));
  await sharp(Buffer.from(svg)).resize(1200, 600).png({ compressionLevel: 9 }).toFile(path.join(OG, file.replace(/\.svg$/, '.png')));
}

console.log(`covers: ${Object.keys(covers).length} generated, PNGs in ${path.relative(process.cwd(), OG)}`);
