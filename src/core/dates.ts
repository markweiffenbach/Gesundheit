// Kalenderdaten als „JJJJ-MM-TT“-Text – ohne Zeitzonen-Fallstricke.
export type ISODate = string;

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (y: number, m: number, d: number): ISODate => `${y}-${pad(m)}-${pad(d)}`;

export function parts(d: ISODate): { y: number; m: number; d: number } {
  const [y, m, day] = d.split('-').map(Number);
  return { y, m, d: day };
}

export function todayISO(now = new Date()): ISODate { return iso(now.getFullYear(), now.getMonth() + 1, now.getDate()); }

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function addMonths(date: ISODate, months: number): ISODate {
  const p = parts(date);
  const total = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(total / 12), m = total - y * 12 + 1;
  return iso(y, m, Math.min(p.d, daysInMonth(y, m)));
}
export const addYears = (date: ISODate, years: number) => addMonths(date, Math.round(years * 12));

const utc = (d: ISODate) => { const p = parts(d); return Date.UTC(p.y, p.m - 1, p.d); };
export function addDays(date: ISODate, days: number): ISODate {
  const t = new Date(utc(date) + days * 86_400_000);
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const daysBetween = (a: ISODate, b: ISODate) => Math.round((utc(b) - utc(a)) / 86_400_000);

/** Volle Lebensjahre am Stichtag. */
export function ageOn(birth: ISODate, on: ISODate): number {
  const b = parts(birth), o = parts(on);
  return o.y - b.y - (o.m < b.m || (o.m === b.m && o.d < b.d) ? 1 : 0);
}

export function isValidISO(d: string | undefined | null): d is ISODate {
  if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const p = parts(d);
  return p.m >= 1 && p.m <= 12 && p.d >= 1 && p.d <= daysInMonth(p.y, p.m);
}

export function formatDE(d: ISODate): string { const p = parts(d); return `${pad(p.d)}.${pad(p.m)}.${p.y}`; }
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export function formatMonth(d: ISODate): string { const p = parts(d); return `${MONTHS[p.m - 1]} ${p.y}`; }
export function formatShort(d: ISODate): string { const p = parts(d); return `${pad(p.m)}/${String(p.y).slice(2)}`; }

/** Liest „11.12.2026“, „1.3.26“, „2026-12-11“. Zweistellige Jahre: bis 2 Jahre in die Zukunft, sonst 19xx. */
export function parseDateDE(text: string, today = todayISO()): ISODate | null {
  const t = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) { const r = iso(+m[1], +m[2], +m[3]); return isValidISO(r) ? r : null; }
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(t);
  if (!m) return null;
  let y = +m[3];
  if (m[3].length === 2) { const cy = parts(today).y; y += 2000; if (y > cy + 2) y -= 100; }
  const r = iso(y, +m[2], +m[1]);
  return isValidISO(r) ? r : null;
}

/** Relative Beschreibung: „in 3 Monaten“, „seit 2 Jahren“. */
export function relative(target: ISODate, today: ISODate): string {
  const days = daysBetween(today, target);
  const abs = Math.abs(days);
  let text: string;
  if (abs < 1) return 'heute';
  if (abs < 45) text = `${abs} ${abs === 1 ? 'Tag' : 'Tagen'}`;
  else if (abs < 365 * 2) { const mo = Math.round(abs / 30.44); text = `${mo} ${mo === 1 ? 'Monat' : 'Monaten'}`; }
  else { const y = Math.floor(abs / 365.25); text = `${y} Jahren`; }
  return days > 0 ? `in ${text}` : `seit ${text}`;
}
