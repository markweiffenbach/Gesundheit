// Excel-Export: Personen, Impfungen, Blutwerte, Vorsorge, Medikamente, Diagnosen und Arztbesuche als .xlsx im selben
// Aufbau wie der Import („Gesundheit.xlsx“). So kann die Excel-Datei in Google Drive die Datenbank bleiben: in der App
// pflegen → als Excel sichern → in Drive ersetzen. Die Spalte „ID (nicht ändern)“ verbindet jede Zeile mit dem
// Eintrag in der App. Dokumente (Fotos, PDFs) und persönliche Zielwerte bleiben nur in der App.
//
// Die Zeilen-Definitionen werden auch beim Import benutzt: Eine Zeile, die genau so aussieht, wie die App sie
// schreiben würde, gilt als unverändert – auch wenn das Einlesen einzelne Angaben anders deuten würde.
import { analyteName } from './analytes';
import { checkupName } from './checkups';
import type { Checkup, Collection, Condition, HealthData, Measurement, Medication, Person, Rec, Vaccination, Visit } from './model';
import { alive } from './model';
import { disease } from './vaccines';
import { XCell, XSheet, buildXlsx } from '../shared/xlsxwrite';

export const ID_HEADER = 'ID (nicht ändern)';

const date = (d?: string): XCell => (d ? { date: d } : undefined);
const num = (n?: number) => (n === undefined ? undefined : String(n).replace('.', ','));

export interface RowDef<T extends Rec> {
  sheet: string;
  header: string[];
  widths: number[];
  row: (r: T, nameOf: (id?: string) => string | undefined) => XCell[];
  sort: (a: T, b: T) => number;
}

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

export const ROWS: { [C in Exclude<Collection, 'persons' | 'documents'>]: RowDef<Rec> } = {
  vaccinations: {
    sheet: 'Impfungen',
    header: ['Person', 'Datum', 'Impfung gegen', 'Impfstoff', 'Charge', 'Arzt / Praxis', 'Hinweis', 'Vorlage', ID_HEADER],
    widths: [14, 12, 34, 22, 14, 22, 30, 12, 22],
    sort: (a, b) => byDate(a as Vaccination, b as Vaccination),
    row: (r, nameOf) => {
      const v = r as Vaccination;
      const other = v.productId === 'other';
      return [nameOf(v.personId), date(v.date), other ? undefined : v.components.map((c) => disease(c)?.name ?? c).join(', '),
        v.product, v.batch, v.doctor, v.note, v.productId, v.id];
    },
  },
  measurements: {
    sheet: 'Blutwerte',
    header: ['Person', 'Datum', 'Wert', 'Ergebnis', 'Einheit', 'Referenz von', 'Referenz bis', 'Labor', 'Hinweis', ID_HEADER],
    widths: [14, 12, 26, 12, 12, 13, 13, 20, 30, 22],
    sort: (a, b) => byDate(a as Measurement, b as Measurement) || analyteName(a as Measurement).localeCompare(analyteName(b as Measurement), 'de'),
    row: (r, nameOf) => {
      const m = r as Measurement;
      const result: XCell = m.text ?? (m.value === undefined ? undefined : m.qualifier ? `${m.qualifier}${num(m.value)}` : m.value);
      return [nameOf(m.personId), date(m.date), analyteName(m), result, m.unit, m.refLow, m.refHigh, m.source, m.note, m.id];
    },
  },
  checkups: {
    sheet: 'Vorsorge',
    header: ['Person', 'Datum', 'Untersuchung', 'Ergebnis', 'Nächster Termin', 'Hinweis', ID_HEADER],
    widths: [14, 12, 30, 30, 16, 30, 22],
    sort: (a, b) => byDate(a as Checkup, b as Checkup),
    row: (r, nameOf) => {
      const c = r as Checkup;
      return [nameOf(c.personId), date(c.date), checkupName(c), c.result, date(c.nextDue), c.note, c.id];
    },
  },
  medications: {
    sheet: 'Medikamente',
    header: ['Person', 'Medikament', 'Dosierung', 'Grund', 'Seit', 'Bis', 'Hinweis', ID_HEADER],
    widths: [14, 24, 22, 22, 12, 12, 30, 22],
    sort: (a, b) => (a as Medication).name.localeCompare((b as Medication).name, 'de'),
    row: (r, nameOf) => {
      const m = r as Medication;
      return [nameOf(m.personId), m.name, m.dose, m.reason, date(m.start), date(m.end), m.note, m.id];
    },
  },
  conditions: {
    sheet: 'Diagnosen',
    header: ['Person', 'Art', 'Bezeichnung', 'Reaktion', 'Seit', 'Bis', 'Hinweis', ID_HEADER],
    widths: [14, 12, 28, 22, 12, 12, 30, 22],
    sort: (a, b) => (a as Condition).kind.localeCompare((b as Condition).kind) || (a as Condition).name.localeCompare((b as Condition).name, 'de'),
    row: (r, nameOf) => {
      const c = r as Condition;
      return [nameOf(c.personId), c.kind === 'allergie' ? 'Allergie' : 'Diagnose', c.name, c.reaction, date(c.since), date(c.until), c.note, c.id];
    },
  },
  visits: {
    sheet: 'Arztbesuche',
    header: ['Person', 'Datum', 'Arzt / Praxis', 'Fachrichtung', 'Anlass', 'Ergebnis', 'Nächster Termin', 'Hinweis', ID_HEADER],
    widths: [14, 12, 24, 18, 24, 30, 16, 30, 22],
    sort: (a, b) => byDate(a as Visit, b as Visit),
    row: (r, nameOf) => {
      const v = r as Visit;
      return [nameOf(v.personId), date(v.date), v.doctor, v.specialty, v.reason, v.result, date(v.nextDate), v.note, v.id];
    },
  },
};

const PERSON_HEADER = ['Name', 'Geburtsdatum', 'Geschlecht', 'Größe (cm)', 'Chronisch krank', 'FSME-Gebiet', 'Reisen'];
const yn = (p: Person, k: 'chronisch' | 'fsme' | 'reisen') => ((p.indications ?? []).includes(k) ? 'ja' : 'nein');

export function nameLookup(data: HealthData) {
  return (id?: string) => (id ? data.persons.find((p) => p.id === id && !p.deleted)?.name : undefined);
}

export function exportSheets(data: HealthData, today: string): XSheet[] {
  const nameOf = nameLookup(data);
  const persons = alive(data.persons).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const sheets: XSheet[] = [{
    name: 'Personen',
    rows: [PERSON_HEADER, ...persons.map((p) => [p.name, date(p.birthDate), p.sex, p.heightCm, yn(p, 'chronisch'), yn(p, 'fsme'), yn(p, 'reisen')])],
    widths: [16, 14, 12, 12, 16, 14, 10],
  }];
  for (const c of Object.keys(ROWS) as (keyof typeof ROWS)[]) {
    const def = ROWS[c];
    const list = alive(data[c] as Rec[]).filter((r) => nameOf((r as unknown as { personId: string }).personId))
      .sort((a, b) => (nameOf((a as unknown as { personId: string }).personId) ?? '').localeCompare(nameOf((b as unknown as { personId: string }).personId) ?? '', 'de') || def.sort(a, b));
    sheets.push({ name: def.sheet, rows: [def.header, ...list.map((r) => def.row(r, nameOf))], widths: def.widths });
  }
  sheets.push({
    name: 'Anleitung',
    rows: [['Gesundheit – Excel-Datei'],
      [`Aus der App gesichert am ${today.split('-').reverse().join('.')}.`],
      ['Diese Datei hat denselben Aufbau wie beim Import: Ihr könnt sie in Excel oder Google Tabellen weiterpflegen und in der App wieder übernehmen (Daten → Excel-Datei).'],
      ['Die Spalte „ID (nicht ändern)“ verbindet jede Zeile mit dem Eintrag in der App. Für neue Zeilen leer lassen; beim Kopieren einer Zeile die ID löschen.'],
      ['Eine gelöschte Zeile wird beim nächsten Übernehmen auch in der App entfernt (die App zeigt das vorher an). Dokumente und Zielwerte bleiben nur in der App.'],
      ['Impfungen: Die Spalte „Vorlage“ ist die Impfstoff-Vorlage der App (z. B. tdap, flu, other) – leer lassen, dann wird sie aus „Impfung gegen“ und „Impfstoff“ bestimmt.']],
    widths: [110],
  });
  return sheets;
}

export function exportXlsx(data: HealthData, today: string): Uint8Array {
  return buildXlsx(exportSheets(data, today));
}
