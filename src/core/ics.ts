// Kalender-Export: fällige Impfungen, Vorsorge und vereinbarte Arzttermine als .ics-Datei
// (wird auf dem iPhone direkt in den Kalender übernommen). Erzeugt nur Text – es wird nichts gesendet.
import { checkupStatus } from './checkups';
import { ISODate, addDays, addYears, formatDE } from './dates';
import { HealthData, Person, alive } from './model';
import { vaccinationStatus } from './vaccines';

export interface CalEvent { uid: string; date: ISODate; title: string; detail: string; personName: string; overdue: boolean }

/** Termine der nächsten zwei Jahre. Bereits Fälliges wird auf „in einer Woche“ gelegt, als Erinnerung zum Vereinbaren. */
export function upcomingEvents(persons: Person[], data: HealthData, today: ISODate, horizonYears = 2): CalEvent[] {
  const end = addYears(today, horizonYears);
  const soon = addDays(today, 7);
  const out: CalEvent[] = [];
  const push = (p: Person, key: string, date: ISODate | undefined, title: string, detail: string) => {
    if (!date || date > end) return;
    const overdue = date < soon;
    out.push({ uid: `${p.id}-${key}`, date: overdue ? soon : date, title, detail: overdue ? `Seit ${formatDE(date)} fällig – bitte Termin vereinbaren. ${detail}` : detail, personName: p.name, overdue });
  };
  for (const p of persons) {
    for (const s of vaccinationStatus(p, data.vaccinations, today)) {
      if (!s.nextDue || !(s.recommended || s.doses.length) || s.level === 'info') continue;
      push(p, 'impfung-' + s.disease.id, s.nextDue, `Impfung: ${s.disease.name}`, `${s.title}. ${s.detail}`);
    }
    for (const c of checkupStatus(p, data.checkups, today)) {
      if (!c.nextDue || !c.applicable || c.level === 'info') continue;
      push(p, 'vorsorge-' + c.type.id, c.nextDue, `Vorsorge: ${c.type.name}`, c.title);
    }
    for (const v of alive(data.visits ?? []).filter((x) => x.personId === p.id && x.nextDate && x.nextDate >= today)) {
      push(p, 'termin-' + v.id, v.nextDate, `Arzttermin${v.doctor ? ': ' + v.doctor : v.specialty ? ': ' + v.specialty : ''}`, [v.reason, v.note].filter(Boolean).join(' · '));
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.personName.localeCompare(b.personName));
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const day = (d: ISODate) => d.replace(/-/g, '');

/** Zeilen über 75 Byte umbrechen (RFC 5545), ohne Umlaute zu zerteilen. */
function fold(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '', bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 74) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

/** .ics-Text. Mit „neutral“ stehen keine Gesundheitsdetails im Kalender (Kalender werden oft in iCloud/Google synchronisiert). */
export function buildICS(events: CalEvent[], neutral: boolean, stamp = new Date()): string {
  const ts = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gesundheit//Termine//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  // Ohne Details: mehrere Punkte derselben Person am selben Tag zu einem Termin zusammenfassen
  const list: (CalEvent & { count: number })[] = [];
  for (const e of events) {
    const same = neutral ? list.find((x) => x.date === e.date && x.personName === e.personName) : undefined;
    if (same) { same.count++; same.uid += '+' + e.uid.split('-').slice(-1)[0]; } else list.push({ ...e, count: 1 });
  }
  for (const e of list) {
    const summary = neutral ? `Gesundheit: ${e.count > 1 ? `${e.count} Punkte` : 'Termin'} prüfen (${e.personName})` : `${e.personName}: ${e.title}`;
    const desc = neutral ? 'Details in der Gesundheits-App.' : e.detail;
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@gesundheit.app`, `DTSTAMP:${ts}`, `DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`,
      fold(`SUMMARY:${esc(summary)}`), fold(`DESCRIPTION:${esc(desc)}`), 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', fold(`DESCRIPTION:${esc(summary)}`), 'TRIGGER;RELATED=START:PT9H', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
