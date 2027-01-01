// Kleine DOM-Helfer (gleiche Bauweise wie in der Renten-App).

type Child = Node | string | number | null | undefined | false | Child[];
type Attrs = Record<string, unknown> & { class?: string; style?: string };

export function h(tag: string, attrs: Attrs | null = null, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'value' && (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) el.value = String(v);
      else if (k === 'checked' && el instanceof HTMLInputElement) el.checked = !!v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...children: Node[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  children.forEach((c) => el.appendChild(c));
  return el;
}

/** Kleine Symbole (inline SVG, keine externen Dateien). */
const ICONS: Record<string, string> = {
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5z',
  shield: 'M12 2l8 3v6c0 5-3.5 9.5-8 11-4.5-1.5-8-6-8-11V5z',
  check: 'M5 12l5 5 9-10',
  warn: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  pulse: 'M2 12h4l3-8 4 16 3-8h6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  doc: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h7M9 17h7',
  back: 'M15 18l-6-6 6-6',
  expand: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  close: 'M6 6l12 12M18 6L6 18',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15',
  upload: 'M12 15V3M7 8l5-5 5 5M4 15v6h16v-6',
  dice: 'M4 4h16v16H4zM9 9h.01M15 15h.01M15 9h.01M9 15h.01',
  calendar: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a7 7 0 0 1 14 0v1M17 3a4 4 0 0 1 0 8M22 21v-1a6 6 0 0 0-4-5.6',
  down: 'M3 3l7 9 4-5 7 13',
  briefcase: 'M3 7h18v13H3zM9 7V4h6v3',
  person: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  bank: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18',
  gift: 'M4 11h16v10H4zM2 7h20v4H2zM12 7v14M12 7C9 2 5 4 8 7M12 7c3-5 7-3 4 0',
  house: 'M3 11l9-8 9 8M5 9v12h14V9',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 12h.01',
  face: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9v1M15 9v1M12 9v4h-1M9 16c2 1.5 4 1.5 6 0',
  touch: 'M6 19c1.5-2 2-4.5 2-7a4 4 0 0 1 8 0c0 3-.5 6-1.5 8M12 12c0 3.5-.7 6-2.2 8.5M4 15c.7-1.5 1-2.5 1-4a7 7 0 0 1 11-5.7M19 9c.4 3 .2 6-.5 9',
  key: 'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z',
  wifioff: 'M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-2.5-1.8M12 20h.01',
  phone: 'M7 2h10v20H7zM11 18h2',
  heart: 'M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z',
  syringe: 'M18 2l4 4M20 4l-3.5 3.5M14 5l5 5M15.5 6.5L7 15l-2 4 4-2 8.5-8.5M9 11l2 2M11.5 8.5l2 2M5 19l-3 3',
  drop: 'M12 2.7l5.7 7.3a7 7 0 1 1-11.4 0z',
  stethoscope: 'M5 3v5a5 5 0 0 0 10 0V3M10 13v3a5 5 0 0 0 10 0v-2M20 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  plus: 'M12 5v14M5 12h14',
  share: 'M12 15V3M7 8l5-5 5 5M5 12v9h14v-9',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  text: 'M4 6h16M4 12h16M4 18h10',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  checkCircle: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12l3 3 5-6',
  alert: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v6M12 16.5v.5',
  sync: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5',
  folder: 'M3 6h6l2 2h10v12H3z',
  pill: 'M10.5 20.5a4.95 4.95 0 0 1-7-7l7-7a4.95 4.95 0 0 1 7 7zM7 10l7 7',
  plane: 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z',
  print: 'M6 9V2h12v7M6 18H4v-7h16v7h-2M6 14h12v8H6z',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  image: 'M3 3h18v18H3zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  trendUp: 'M3 17l6-6 4 4 8-8M14 7h7v7',
  clipboard: 'M9 3h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h6',
  allergy: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
};

export function icon(name: string, cls = 'icon'): SVGElement {
  const el = svg('svg', { viewBox: '0 0 24 24', class: cls, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  el.appendChild(svg('path', { d: ICONS[name] ?? ICONS.info }));
  return el;
}

/** Liest eine deutsch geschriebene Zahl („1.234,5“ oder „4.5“). Punkt gilt als Dezimaltrenner, wenn kein Komma vorkommt. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/\s/g, '');
  if (!t) return null;
  const s = t.includes(',') ? t.replaceAll('.', '').replace(',', '.') : t;
  const n = Number(s);
  return isFinite(n) ? n : null;
}
