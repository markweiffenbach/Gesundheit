// Weitergabe an den Notfallordner: je Person Allergien, Vorerkrankungen, Medikamente und Hausarzt als Excel-Datei im
// Import-Aufbau des Notfallordners (Blatt „Personen“). Das Blatt „Weitergabe“ sagt dem Notfallordner, woher die Datei
// kommt. Leere Angaben werden nicht geschrieben – leere Zellen ändern im Notfallordner nichts.
import { byDate, alive } from './model';
import type { HealthData } from './model';
import { XSheet, buildXlsx } from '../shared/xlsxwrite';
import { handoffSheet } from '../shared/handoff';

const current = (end: string | undefined, today: string) => !end || end >= today;
const join = (list: string[]) => (list.length ? list.join('; ') : undefined);

export function notfallSheets(data: HealthData, today: string): XSheet[] {
  const rows = alive(data.persons).map((p) => {
    const mine = <T extends { personId: string; deleted?: boolean }>(l: T[]) => alive(l as never[]).filter((r: T) => r.personId === p.id) as T[];
    const conds = mine(data.conditions).filter((c) => current(c.until, today));
    const allergies = join(conds.filter((c) => c.kind === 'allergie').map((c) => (c.reaction ? `${c.name} (${c.reaction})` : c.name)));
    const diagnoses = join(conds.filter((c) => c.kind === 'diagnose').map((c) => c.name));
    const meds = join(mine(data.medications).filter((m) => current(m.end, today))
      .map((m) => [m.name, m.dose, m.reason && `gegen ${m.reason}`].filter(Boolean).join(', ')));
    const gp = byDate(mine(data.visits), true).find((v) => v.doctor && /allgemein|haus/i.test(v.specialty ?? ''));
    return [p.name, allergies, diagnoses, meds, gp?.doctor];
  });
  return [
    handoffSheet('gesundheit', 'Notfallordner', today),
    { name: 'Personen', widths: [16, 40, 40, 50, 30], rows: [['Name', 'Allergien', 'Vorerkrankungen', 'Medikamente', 'Hausarzt'], ...rows] },
  ];
}

export const handoffFile = (sheets: XSheet[]) => buildXlsx(sheets);
