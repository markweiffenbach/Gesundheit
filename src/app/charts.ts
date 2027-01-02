// Kleine SVG-Grafiken ohne externe Bibliothek: Verlauf eines Werts mit Normbereich, Mini-Verlauf, Bereichsbalken.
// Farben: eine Datenreihe (Blau), Status-Farben nur zusammen mit Text (Tooltip, Liste darunter).
import { Evaluation, Level, Range, evaluate, formatValue, rangePosition } from '../core/analytes';
import { formatDE, formatShort, parts } from '../core/dates';
import type { Measurement, Medication, Person } from '../core/model';
import { h, svg } from './dom';

const dark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;
const C = {
  series: () => (dark() ? '#338ced' : '#257de0'),
  band: () => (dark() ? 'rgba(10,172,35,0.20)' : 'rgba(10,172,35,0.12)'),
  bandLine: () => (dark() ? 'rgba(10,172,35,0.7)' : 'rgba(10,140,30,0.6)'),
  grid: () => (dark() ? '#303030' : '#e7e7e7'),
  axis: () => (dark() ? '#9c9c9c' : '#666666'),
  surface: () => (dark() ? '#1c1c1e' : '#ffffff'),
  target: () => (dark() ? '#bf8cff' : '#8a4fd8'),
  med: () => (dark() ? 'rgba(191,140,255,0.30)' : 'rgba(138,79,216,0.18)'),
  medText: () => (dark() ? '#d6b8ff' : '#6a33b5'),
};
export const LEVEL_COLOR: Record<Level, string> = { ok: '#0aac23', info: '#8e8e93', warn: '#fbb315', bad: '#dc3c3d' };

interface Pt { m: Measurement; e: Evaluation; t: number; v: number }

const time = (d: string) => { const p = parts(d); return Date.UTC(p.y, p.m - 1, p.d); };

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= step0) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

/** Verlauf mit grünem Normbereich; Antippen zeigt Datum, Wert und Bewertung.
 *  Optional: persönlicher Zielwert (lila gestrichelt) und Medikamente als Balken unter der Zeitachse. */
export function trendChart(points: Measurement[], person: Person, decimals: number, extra: { meds?: Medication[]; target?: Range | null } = {}): HTMLElement {
  const evs = points.map((m) => ({ m, e: evaluate(m, person) }));
  const unit = evs[evs.length - 1]?.e.unit;
  const pts: Pt[] = evs.filter((x) => x.e.value !== null && x.e.unit === unit).map((x) => ({ ...x, t: time(x.m.date), v: x.e.value! }));
  const box = h('div', { class: 'trend' });
  if (!pts.length) return box;
  const range: Range | null = [...pts].reverse().find((p) => p.e.range)?.e.range ?? null;
  const target = extra.target ?? null;
  let tmin0 = Math.min(...pts.map((p) => p.t)), tmax0 = Math.max(...pts.map((p) => p.t));
  if (tmin0 === tmax0) { tmin0 -= 86_400_000 * 180; tmax0 += 86_400_000 * 180; }
  // Medikamente, die im dargestellten Zeitraum eingenommen wurden (max. 4 Spuren)
  const meds = (extra.meds ?? []).filter((m) => (!m.start || time(m.start) <= tmax0) && (!m.end || time(m.end) >= tmin0)).slice(0, 4);
  const LANE = 15;
  const W = 340, PH = 190, L = 40, R = 12, T = 14, B = 26;
  const H = PH + (meds.length ? meds.length * LANE + 6 : 0);
  let ymin = Math.min(...pts.map((p) => p.v)), ymax = Math.max(...pts.map((p) => p.v));
  for (const b of [...(range ?? []), ...(target ?? [])]) if (b !== null) { ymin = Math.min(ymin, b); ymax = Math.max(ymax, b); }
  const pad = (ymax - ymin || Math.abs(ymax) || 1) * 0.15;
  ymin -= pad; ymax += pad;
  if (ymin < 0 && pts.every((p) => p.v >= 0)) ymin = 0;
  const tmin = tmin0, tmax = tmax0;
  const x = (t: number) => L + ((t - tmin) / (tmax - tmin)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - ymin) / (ymax - ymin)) * (PH - T - B);

  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend-svg', role: 'img', 'aria-label': 'Verlauf' });
  // Gitter & Achse
  for (const v of niceTicks(ymin, ymax)) {
    root.appendChild(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: C.grid(), 'stroke-width': 1 }));
    const label = svg('text', { x: L - 6, y: y(v) + 3.5, 'text-anchor': 'end', 'font-size': 10, fill: C.axis() });
    label.textContent = formatValue(v, Math.max(0, Math.min(2, -Math.floor(Math.log10(Math.abs(v) || 1)) + 1)));
    root.appendChild(label);
  }
  // Normbereich
  if (range) {
    const top = range[1] !== null ? y(Math.min(range[1], ymax)) : T;
    const bottom = range[0] !== null ? y(Math.max(range[0], ymin)) : PH - B;
    root.appendChild(svg('rect', { x: L, y: top, width: W - L - R, height: Math.max(0, bottom - top), fill: C.band() }));
    for (const b of [range[0], range[1]]) {
      if (b === null || b < ymin || b > ymax) continue;
      root.appendChild(svg('line', { x1: L, x2: W - R, y1: y(b), y2: y(b), stroke: C.bandLine(), 'stroke-width': 1, 'stroke-dasharray': '4 3' }));
    }
  }
  // Zeitachse: erstes und letztes Datum, dazwischen Jahre
  const ticks: number[] = [tmin, tmax];
  const y0 = new Date(tmin).getUTCFullYear(), y1 = new Date(tmax).getUTCFullYear();
  // Jahreszahlen: nur so viele, dass sie sich nicht überlappen (mind. ~36 px Abstand, bei langen Verläufen z. B. alle 5 Jahre)
  if (y1 - y0 >= 2) {
    const perYear = (x(Date.UTC(y1, 0, 1)) - x(Date.UTC(y0, 0, 1))) / Math.max(1, y1 - y0);
    const step = [1, 2, 5, 10, 20].find((s) => s * perYear >= 36) ?? 50;
    let last = x(tmin);
    for (let yy = Math.ceil((y0 + 1) / step) * step; yy <= y1; yy += step) {
      const t = Date.UTC(yy, 0, 1);
      if (x(t) - last >= (ticks.length === 2 ? 48 : 36) && x(tmax) - x(t) > 48) { ticks.push(t); last = x(t); }
    }
  }
  for (const t of ticks) {
    const d = new Date(t);
    const lbl = svg('text', { x: x(t), y: PH - 8, 'text-anchor': t === tmin ? 'start' : t === tmax ? 'end' : 'middle', 'font-size': 10, fill: C.axis() });
    lbl.textContent = t === tmin || t === tmax ? formatShort(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`) : String(d.getUTCFullYear());
    root.appendChild(lbl);
  }
  root.appendChild(svg('line', { x1: L, x2: W - R, y1: PH - B, y2: PH - B, stroke: C.grid(), 'stroke-width': 1 }));
  // Persönlicher Zielwert
  if (target) {
    for (const b of target) {
      if (b === null || b < ymin || b > ymax) continue;
      root.appendChild(svg('line', { x1: L, x2: W - R, y1: y(b), y2: y(b), stroke: C.target(), 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
      const tl = svg('text', { x: W - R - 2, y: y(b) - 4, 'text-anchor': 'end', 'font-size': 9.5, fill: C.target() });
      tl.textContent = 'Ziel';
      root.appendChild(tl);
    }
  }
  // Medikamente als Balken unterhalb der Zeitachse, Beginn zusätzlich als senkrechte Linie im Verlauf
  meds.forEach((m, i) => {
    const a = Math.max(L, m.start ? x(time(m.start)) : L), b = Math.min(W - R, m.end ? x(time(m.end)) : W - R);
    const yy = PH + 2 + i * LANE;
    root.appendChild(svg('rect', { x: a, y: yy, width: Math.max(3, b - a), height: LANE - 4, rx: 3, fill: C.med() }));
    const label = svg('text', { x: Math.min(a + 4, W - R - 60), y: yy + LANE - 7.5, 'font-size': 9.5, fill: C.medText() });
    label.textContent = m.name.length > 28 ? m.name.slice(0, 27) + '…' : m.name;
    root.appendChild(label);
    if (m.start && time(m.start) > tmin) root.appendChild(svg('line', { x1: x(time(m.start)), x2: x(time(m.start)), y1: T, y2: PH - B, stroke: C.target(), 'stroke-width': 1, 'stroke-dasharray': '2 3', opacity: 0.7 }));
  });
  // Linie und Punkte
  if (pts.length > 1) {
    root.appendChild(svg('polyline', { points: pts.map((p) => `${x(p.t)},${y(p.v)}`).join(' '), fill: 'none', stroke: C.series(), 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  }
  // Viele Messungen (z. B. aus Apple Health): kleinere Punkte ohne Rand, bei sehr vielen nur Linie und letzter Punkt
  const many = pts.length > 40;
  for (const p of pts.length > 200 ? pts.slice(-1) : pts) {
    root.appendChild(svg('circle', { cx: x(p.t), cy: y(p.v), r: many ? 2.5 : 5, fill: LEVEL_COLOR[p.e.level], stroke: C.surface(), 'stroke-width': many ? 0 : 2 }));
  }
  // Fadenkreuz & Tooltip
  const cross = svg('line', { y1: T, y2: PH - B, stroke: C.axis(), 'stroke-width': 1, opacity: 0 });
  const ring = svg('circle', { r: 8, fill: 'none', stroke: C.series(), 'stroke-width': 2, opacity: 0 });
  root.append(cross, ring);
  const tip = h('div', { class: 'tooltip', hidden: true });
  const show = (clientX: number) => {
    const rect = root.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * W;
    const p = pts.reduce((best, q) => (Math.abs(x(q.t) - sx) < Math.abs(x(best.t) - sx) ? q : best));
    cross.setAttribute('x1', String(x(p.t))); cross.setAttribute('x2', String(x(p.t))); cross.setAttribute('opacity', '0.5');
    ring.setAttribute('cx', String(x(p.t))); ring.setAttribute('cy', String(y(p.v))); ring.setAttribute('opacity', '1');
    tip.replaceChildren(h('div', { class: 'caption' }, formatDE(p.m.date)), h('div', { class: 'strong' }, `${p.m.qualifier ?? ''}${formatValue(p.v, decimals)} ${p.e.unit}`), h('div', { class: 'caption' }, p.e.label));
    tip.hidden = false;
    const left = (x(p.t) / W) * rect.width;
    tip.style.left = `${Math.min(Math.max(left, 50), rect.width - 50)}px`;
    tip.style.top = `${(y(p.v) / H) * rect.height}px`;
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('opacity', '0'); ring.setAttribute('opacity', '0'); };
  root.addEventListener('pointerdown', (e) => show(e.clientX));
  root.addEventListener('pointermove', (e) => show(e.clientX));
  root.addEventListener('pointerleave', hide);
  box.append(root, tip);
  if (range || target || meds.length) box.append(h('div', { class: 'legend' },
    range ? h('span', { class: 'legend-item' }, h('span', { class: 'swatch fill band' }), 'Normbereich') : null,
    target ? h('span', { class: 'legend-item' }, h('span', { class: 'swatch dashed target' }), 'Persönlicher Zielwert') : null,
    meds.length ? h('span', { class: 'legend-item' }, h('span', { class: 'swatch fill med' }), 'Medikament (Einnahmezeitraum)') : null));
  return box;
}

/** Mini-Verlauf für Listen. */
export function sparkline(points: Measurement[], person: Person): SVGElement | null {
  const evs = points.map((m) => evaluate(m, person));
  const unit = evs[evs.length - 1]?.unit;
  const vals = evs.map((e, i) => ({ e, i })).filter((p) => p.e.value !== null && p.e.unit === unit).slice(-8);
  if (vals.length < 2) return null;
  const W = 56, H = 22;
  const min = Math.min(...vals.map((p) => p.e.value!)), max = Math.max(...vals.map((p) => p.e.value!));
  const x = (i: number) => 3 + (i / (vals.length - 1)) * (W - 6);
  const y = (v: number) => (max === min ? H / 2 : 3 + (1 - (v - min) / (max - min)) * (H - 6));
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'sparkline', 'aria-hidden': 'true' });
  el.appendChild(svg('polyline', { points: vals.map((p, i) => `${x(i)},${y(p.e.value!)}`).join(' '), fill: 'none', stroke: C.series(), 'stroke-width': 1.5, 'stroke-linejoin': 'round' }));
  const lastP = vals[vals.length - 1];
  el.appendChild(svg('circle', { cx: x(vals.length - 1), cy: y(lastP.e.value!), r: 3, fill: LEVEL_COLOR[lastP.e.level] }));
  return el;
}

/** Balken mit Normbereich und Markierung des Werts – „Wo liege ich?“ auf einen Blick. */
export function rangeBar(e: Evaluation, decimals: number): HTMLElement | null {
  if (e.value === null || !e.range || (e.range[0] === null && e.range[1] === null)) return null;
  const pos = rangePosition(e.value, e.range);
  const pct = (v: number) => `${Math.min(100, Math.max(0, ((v - pos.min) / (pos.max - pos.min)) * 100))}%`;
  const lo = pos.lo ?? pos.min, hi = pos.hi ?? pos.max;
  return h('div', { class: 'rangebar' },
    h('div', { class: 'rb-track' },
      h('div', { class: 'rb-normal', style: `left:${pct(lo)};right:calc(100% - ${pct(hi)})` }),
      h('div', { class: 'rb-marker', style: `left:${pct(e.value)};background:${LEVEL_COLOR[e.level]}` })),
    h('div', { class: 'rb-labels' },
      pos.lo !== null ? h('span', { style: `left:${pct(pos.lo)}` }, formatValue(pos.lo, decimals)) : null,
      pos.hi !== null ? h('span', { style: `left:${pct(pos.hi)}` }, formatValue(pos.hi, decimals)) : null));
}
