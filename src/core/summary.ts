// Auswertungen für Übersicht und Listen: aktuelle Werte je Person, Verlauf, offene Punkte.
import { ANALYTES, CATEGORIES, Evaluation, analyte, analyteCategory, analyteName, bmi, evaluate, toMain } from './analytes';
import { checkupStatus } from './checkups';
import { ISODate, daysBetween, formatDE } from './dates';
import { HealthData, Measurement, Person, alive } from './model';
import { isFromHealth } from './healthimport';
import { detectTrend, isRecent } from './trends';
import { VaxLevel, vaccinationStatus } from './vaccines';

/** Messwerte einer Person inkl. berechnetem BMI, nach Datum aufsteigend. */
export function measurementsOf(person: Person, data: HealthData): Measurement[] {
  const list = alive(data.measurements).filter((m) => m.personId === person.id && m.analyteId !== 'bmi');
  if (person.heightCm) {
    for (const w of list.filter((m) => m.analyteId === 'weight' && m.value !== undefined)) {
      const kg = toMain(analyte('weight')!, w.value!, w.unit) ?? w.value!;
      list.push({ id: 'bmi:' + w.id, updatedAt: w.updatedAt, personId: person.id, date: w.date, analyteId: 'bmi', value: Math.round(bmi(kg, person.heightCm) * 10) / 10, unit: 'kg/m²', batchId: w.batchId, source: w.source });
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt - b.updatedAt);
}

export interface Series { analyteId: string; name: string; category: string; points: Measurement[]; latest: Measurement; previous?: Measurement; evaluation: Evaluation }

export function seriesOf(person: Person, data: HealthData): Series[] {
  const groups = new Map<string, Measurement[]>();
  for (const m of measurementsOf(person, data)) {
    const g = groups.get(m.analyteId);
    if (g) g.push(m); else groups.set(m.analyteId, [m]);
  }
  const out: Series[] = [];
  for (const [id, points] of groups) {
    const latest = points[points.length - 1];
    if (analyte(id)?.sex && person.sex && analyte(id)!.sex !== person.sex) continue;
    out.push({ analyteId: id, name: analyteName(latest), category: analyteCategory(id), points, latest, previous: points[points.length - 2], evaluation: evaluate(latest, person) });
  }
  const order = new Map(ANALYTES.map((a, i) => [a.id, i]));
  return out.sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || (order.get(a.analyteId) ?? 999) - (order.get(b.analyteId) ?? 999) || a.name.localeCompare(b.name));
}

export interface Report { key: string; date: ISODate; source?: string; items: Measurement[] }

/** Befunde: Werte gruppiert nach batchId (bzw. Datum + Quelle). Neueste zuerst. Werte aus Apple Health und Withings
 *  erscheinen nur im Verlauf, sonst gingen die Laborbefunde in der Liste unter. */
export function reportsOf(person: Person, data: HealthData): Report[] {
  const map = new Map<string, Report>();
  for (const m of measurementsOf(person, data)) {
    if (isFromHealth(m.id)) continue;
    const key = m.batchId ?? `${m.date}|${m.source ?? ''}`;
    const r = map.get(key) ?? { key, date: m.date, source: m.source, items: [] };
    r.items.push(m);
    map.set(key, r);
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Verständliche Beschreibung der Veränderung zum vorigen Wert. */
export function trend(s: Series, person: Person): { arrow: '↑' | '↓' | '→'; text: string } | null {
  if (!s.previous) return null;
  const a = evaluate(s.latest, person), b = evaluate(s.previous, person);
  if (a.value === null || b.value === null || a.unit !== b.unit || b.value === 0) return null;
  const pct = (a.value - b.value) / Math.abs(b.value);
  if (Math.abs(pct) < 0.03) return { arrow: '→', text: 'etwa gleich wie zuletzt' };
  const p = Math.round(Math.abs(pct) * 100);
  return { arrow: pct > 0 ? '↑' : '↓', text: `${p} % ${pct > 0 ? 'höher' : 'niedriger'} als am ${formatDE(s.previous.date)}` };
}

export interface Todo { level: VaxLevel | 'warn' | 'bad'; kind: 'impfung' | 'vorsorge' | 'wert' | 'trend' | 'termin'; title: string; detail: string; date?: ISODate; ref: string }

const RANK: Record<Todo['level'], number> = { due: 0, bad: 1, soon: 2, open: 3, warn: 4, later: 5, ok: 6, info: 7 };

export function todosOf(person: Person, data: HealthData, today: ISODate): Todo[] {
  const out: Todo[] = [];
  for (const s of vaccinationStatus(person, data.vaccinations, today)) {
    if (s.level === 'due' || s.level === 'soon' || (s.level === 'open' && s.recommended)) {
      out.push({ level: s.level, kind: 'impfung', title: s.disease.name, detail: s.title, date: s.nextDue, ref: s.disease.id });
    }
  }
  for (const c of checkupStatus(person, data.checkups, today)) {
    if (c.level === 'due' || c.level === 'soon' || c.level === 'open') out.push({ level: c.level, kind: 'vorsorge', title: c.type.name, detail: c.title, date: c.nextDue, ref: c.type.id });
  }
  for (const s of seriesOf(person, data)) {
    const e = s.evaluation;
    const tr = isRecent(s, today) ? detectTrend(s, person) : null;
    const worse = tr?.worsening ? ` – ${tr.direction === 'up' ? 'steigt' : 'sinkt'} seit ${tr.count} ${analyte(s.analyteId)?.vital ? 'Messungen' : 'Befunden'}` : '';
    if (e.level === 'warn' || e.level === 'bad') out.push({ level: e.level, kind: 'wert', title: s.name, detail: `${e.label} (${formatDE(s.latest.date)})${worse}`, date: s.latest.date, ref: s.analyteId });
    else if (tr?.worsening) out.push({ level: 'open', kind: 'trend', title: s.name, detail: `${tr.text} – noch ${e.target?.met ? 'im Zielbereich' : 'im Normbereich'}`, date: s.latest.date, ref: s.analyteId });
  }
  for (const v of alive(data.visits ?? []).filter((x) => x.personId === person.id && x.nextDate && x.nextDate >= today)) {
    const days = daysBetween(today, v.nextDate!);
    if (days <= 60) out.push({ level: 'soon', kind: 'termin', title: `Termin${v.doctor ? ' bei ' + v.doctor : v.specialty ? ' ' + v.specialty : ''}`, detail: `${formatDE(v.nextDate!)} (${days === 0 ? 'heute' : `in ${days} ${days === 1 ? 'Tag' : 'Tagen'}`})${v.reason ? ' · ' + v.reason : ''}`, date: v.nextDate, ref: v.id });
  }
  return out.sort((a, b) => RANK[a.level] - RANK[b.level] || (a.date ?? '').localeCompare(b.date ?? ''));
}
