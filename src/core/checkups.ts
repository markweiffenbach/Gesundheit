// Vorsorge- und Früherkennungsuntersuchungen. Orientierung an den gesetzlichen Früherkennungsprogrammen
// (Stand 2025/2026); privat Versicherte erhalten diese Leistungen in der Regel ebenfalls.
import { ISODate, addYears, ageOn, daysBetween, formatDE, formatMonth } from './dates';
import type { Checkup, Person, Sex } from './model';
import type { VaxLevel } from './vaccines';

export interface CheckupType {
  id: string; name: string; about: string;
  sex?: Sex; minAge: number; maxAge?: number;
  /** Abstand in Jahren; 0 = einmalig */
  intervalYears: number;
  optional?: boolean;
}

export const CHECKUP_TYPES: CheckupType[] = [
  { id: 'checkup', name: 'Gesundheits-Check-up', minAge: 35, intervalYears: 3,
    about: 'Hausärztliche Untersuchung mit Blutdruck, Blutwerten (Cholesterin, Blutzucker) und Urin – zur Früherkennung von Herz-Kreislauf-Erkrankungen, Diabetes und Nierenerkrankungen. Ab 35 alle 3 Jahre (einmalig auch Hepatitis B/C-Test).' },
  { id: 'haut', name: 'Hautkrebs-Screening', minAge: 35, intervalYears: 2,
    about: 'Untersuchung der gesamten Haut auf verdächtige Muttermale. Ab 35 alle 2 Jahre.' },
  { id: 'darm', name: 'Darmspiegelung (Koloskopie)', minAge: 50, intervalYears: 10,
    about: 'Die zuverlässigste Darmkrebs-Vorsorge: Polypen werden direkt entfernt. Ab 50 möglich, bei unauffälligem Befund Wiederholung nach 10 Jahren.' },
  { id: 'stuhltest', name: 'Stuhltest auf Blut (iFOBT)', minAge: 50, intervalYears: 2,
    about: 'Alternative zur Darmspiegelung: Test auf verborgenes Blut im Stuhl, ab 50 alle 2 Jahre. Nicht nötig, solange die letzte unauffällige Darmspiegelung weniger als 10 Jahre zurückliegt.' },
  { id: 'prostata', name: 'Prostata-Früherkennung', sex: 'm', minAge: 45, intervalYears: 1,
    about: 'Jährliche Tastuntersuchung der Prostata und der äußeren Genitalien ab 45. Ein PSA-Test ist eine Zusatzleistung, deren Nutzen man individuell besprechen sollte.' },
  { id: 'aorta', name: 'Ultraschall der Bauchschlagader', sex: 'm', minAge: 65, intervalYears: 0,
    about: 'Einmalige Ultraschalluntersuchung ab 65 zur Früherkennung einer Aussackung der Bauchschlagader (Aortenaneurysma).' },
  { id: 'mammo', name: 'Mammographie-Screening', sex: 'w', minAge: 50, maxAge: 75, intervalYears: 2,
    about: 'Röntgenuntersuchung der Brust zur Brustkrebs-Früherkennung, von 50 bis 75 alle 2 Jahre.' },
  { id: 'gyn', name: 'Gynäkologische Früherkennung', sex: 'w', minAge: 20, intervalYears: 1,
    about: 'Jährliche Untersuchung; ab 35 Gebärmutterhalskrebs-Früherkennung mit Ko-Test (Abstrich + HPV-Test) alle 3 Jahre.' },
  { id: 'zahn', name: 'Zahnärztliche Kontrolle', minAge: 0, intervalYears: 1,
    about: 'Mindestens einmal im Jahr (wichtig auch fürs Bonusheft). Professionelle Zahnreinigung je nach Bedarf 1–2× jährlich.' },
  { id: 'augen', name: 'Augenärztliche Kontrolle', minAge: 40, intervalYears: 2, optional: true,
    about: 'Ab 40 sinnvoll zur Früherkennung von Grünem Star (Glaukom) und Makuladegeneration – meist eine Zusatzleistung.' },
];
const typeById = new Map(CHECKUP_TYPES.map((t) => [t.id, t]));
export const checkupType = (id: string) => typeById.get(id);
export const checkupName = (c: Checkup) => typeById.get(c.typeId)?.name ?? c.name ?? 'Untersuchung';

export interface CheckupStatus { type: CheckupType; level: VaxLevel; title: string; detail: string; nextDue?: ISODate; entries: Checkup[]; applicable: boolean }

export function checkupStatus(person: Person, all: Checkup[], today: ISODate): CheckupStatus[] {
  const mine = all.filter((c) => !c.deleted && c.personId === person.id).sort((a, b) => a.date.localeCompare(b.date));
  const age = person.birthDate ? ageOn(person.birthDate, today) : null;
  const out: CheckupStatus[] = [];
  for (const t of CHECKUP_TYPES) {
    if (t.sex && person.sex && t.sex !== person.sex) continue;
    if (t.sex && !person.sex) continue;
    const entries = mine.filter((c) => c.typeId === t.id);
    const last = entries[entries.length - 1];
    const startDate = person.birthDate ? addYears(person.birthDate, t.minAge) : undefined;
    if (age !== null && age < t.minAge && !last) {
      out.push({ type: t, level: 'later', title: `Ab ${t.minAge} Jahren (${formatMonth(startDate!)})`, detail: t.about, nextDue: startDate, entries, applicable: false });
      continue;
    }
    if (t.maxAge !== undefined && age !== null && age > t.maxAge) {
      out.push({ type: t, level: 'info', title: `Programm endet mit ${t.maxAge}`, detail: 'Weitere Untersuchungen nach ärztlicher Absprache.', entries, applicable: false });
      continue;
    }
    if (t.id === 'stuhltest') {
      const colo = mine.filter((c) => c.typeId === 'darm').pop();
      const coloNext = colo ? colo.nextDue ?? addYears(colo.date, 10) : null;
      if (colo && coloNext && daysBetween(today, coloNext) > 0) {
        out.push({ type: t, level: 'ok', title: 'Nicht nötig', detail: `Darmspiegelung am ${formatDE(colo.date)} – ein Stuhltest ist bis ${formatMonth(coloNext)} nicht erforderlich.`, entries, applicable: false });
        continue;
      }
    }
    if (!last && t.id === 'stuhltest') {
      out.push({ type: t, level: 'info', title: 'Alternative zur Darmspiegelung', detail: t.about, entries, applicable: false });
      continue;
    }
    if (!last) {
      out.push({ type: t, level: t.optional ? 'info' : 'open', title: age === null ? 'Noch nicht erfasst' : 'Noch nicht erfasst', detail: t.about + (age === null ? ' (Geburtsdatum fehlt.)' : ''), entries, applicable: true });
      continue;
    }
    if (t.intervalYears === 0 && !last.nextDue) {
      out.push({ type: t, level: 'ok', title: `Erledigt (${formatDE(last.date)})`, detail: 'Einmalige Untersuchung.', entries, applicable: true });
      continue;
    }
    const next = last.nextDue ?? addYears(last.date, t.intervalYears);
    const d = daysBetween(today, next);
    const level: VaxLevel = d <= 0 ? (t.optional ? 'info' : 'due') : d <= 60 ? 'soon' : 'ok';
    out.push({ type: t, level, title: d <= 0 ? `Wieder fällig seit ${formatMonth(next)}` : `Nächster Termin ab ${formatMonth(next)}`,
      detail: `Zuletzt am ${formatDE(last.date)}. ${last.nextDue ? 'Termin laut ärztlicher Empfehlung.' : t.intervalYears === 1 ? 'Jährlich.' : `Alle ${t.intervalYears} Jahre.`}`, nextDue: next, entries, applicable: true });
  }
  // Freie Untersuchungen
  const free = new Map<string, Checkup[]>();
  for (const c of mine.filter((x) => !typeById.has(x.typeId))) free.set(c.name ?? 'Untersuchung', [...(free.get(c.name ?? 'Untersuchung') ?? []), c]);
  for (const [name, entries] of free) {
    out.push({ type: { id: 'other:' + name, name, about: 'Selbst erfasste Untersuchung.', minAge: 0, intervalYears: 0 }, level: 'info', title: `Zuletzt am ${formatDE(entries[entries.length - 1].date)}`, detail: '', entries, applicable: true });
  }
  return out;
}
