// Trends erkennen: Ein Wert, der über mehrere Befunde hinweg in dieselbe Richtung läuft – auch wenn er
// noch im Normbereich liegt (z. B. „GGT steigt seit drei Befunden“). Hinweis, keine Diagnose.
import { analyte, formatValue, decimalsOf, evaluate } from './analytes';
import { ISODate, addYears, formatDE } from './dates';
import type { Measurement, Person } from './model';
import type { Series } from './summary';

export interface Trend {
  direction: 'up' | 'down';
  /** Anzahl der Messungen in Folge, die in dieselbe Richtung gehen (mind. 3) */
  count: number;
  points: { m: Measurement; v: number }[];
  /** Entfernt sich der Wert vom Normbereich bzw. Zielwert (true), nähert er sich (false) oder ohne Bezug (null)? */
  worsening: boolean | null;
  /** Gesamtänderung in Prozent */
  pct: number;
  unit: string;
  text: string;
}

const MIN_STEP = 0.01;   // Schritte unter 1 % gelten als „gleich“
const MIN_TOTAL = 0.10;  // insgesamt mindestens 10 % Veränderung

export function detectTrend(s: Series, person: Person): Trend | null {
  const latest = evaluate(s.latest, person);
  if (latest.value === null) return null;
  const pts = s.points.map((m) => ({ m, e: evaluate(m, person) }))
    .filter((x) => x.e.value !== null && x.e.unit === latest.unit && !x.m.qualifier)
    .map((x) => ({ m: x.m, v: x.e.value! }));
  // Mehrere Messungen am selben Tag: die letzte zählt
  const byDay: typeof pts = [];
  for (const p of pts) { if (byDay.length && byDay[byDay.length - 1].m.date === p.m.date) byDay[byDay.length - 1] = p; else byDay.push(p); }
  if (byDay.length < 3) return null;
  let dir: 'up' | 'down' | null = null;
  let start = byDay.length - 1;
  for (let i = byDay.length - 1; i > 0; i--) {
    const a = byDay[i - 1].v, b = byDay[i].v;
    const step = (b - a) / (Math.abs(a) || 1);
    const d = step > MIN_STEP ? 'up' : step < -MIN_STEP ? 'down' : null;
    if (!d || (dir && d !== dir)) break;
    dir = d;
    start = i - 1;
  }
  const run = byDay.slice(start);
  if (!dir || run.length < 3) return null;
  const first = run[0].v, last = run[run.length - 1].v;
  const pct = (last - first) / (Math.abs(first) || 1);
  if (Math.abs(pct) < MIN_TOTAL) return null;

  // Richtung bewerten: Zielwert vor Normbereich
  const range = latest.target?.range ?? latest.range;
  let worsening: boolean | null = null;
  if (range) {
    const [lo, hi] = range;
    if (lo !== null && hi !== null) worsening = dir === 'up' ? last > (lo + hi) / 2 : last < (lo + hi) / 2;
    else if (hi !== null) worsening = dir === 'up';
    else if (lo !== null) worsening = dir === 'down';
  }
  const dec = decimalsOf(s.latest);
  const vals = run.length <= 4 ? run : [run[0], null, run[run.length - 2], run[run.length - 1]];
  const series = vals.map((p) => (p ? formatValue(p.v, dec) : '…')).join(' → ');
  const what = analyte(s.analyteId)?.vital ? 'Messungen' : 'Befunden';
  const text = `${dir === 'up' ? 'Steigt' : 'Sinkt'} seit ${run.length} ${what}: ${series} ${latest.unit} (${formatDE(run[0].m.date)} bis ${formatDE(run[run.length - 1].m.date)})`;
  return { direction: dir, count: run.length, points: run, worsening, pct: Math.round(pct * 100), unit: latest.unit, text };
}

/** Ist der letzte Wert aktuell genug, um als offener Punkt zu erscheinen? */
export const isRecent = (s: Series, today: ISODate) => addYears(s.latest.date, 3) >= today;
