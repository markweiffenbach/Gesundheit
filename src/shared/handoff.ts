// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
// Weitergabe zwischen den Apps, ohne Netz: Eine App schreibt eine Excel-Datei im Import-Aufbau einer anderen
// App und legt das Blatt „Weitergabe“ dazu. Daran erkennt die Ziel-App die Herkunft und übernimmt die Datei so,
// dass sie nur Einträge dieser Herkunft anlegt, ändert oder entfernt – alles andere bleibt, wie es ist.
import type { XSheet } from './xlsxwrite';

export const HANDOFF_SHEET = 'Weitergabe';

export type HandoffSource = 'versicherungen' | 'gesundheit';
export const HANDOFF_LABEL: Record<HandoffSource, string> = { versicherungen: 'Versicherungs-App', gesundheit: 'Gesundheits-App' };

/** Anfang der IDs, die Einträge aus dieser Herkunft in der Ziel-App tragen. */
export const handoffPrefix = (source: HandoffSource) => `von-${source}:`;

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export const isHandoffSheet = (name: string) => norm(name) === 'weitergabe';

/** Blatt „Weitergabe“ für die Datei. */
export function handoffSheet(source: HandoffSource, target: string, today: string): XSheet {
  return {
    name: HANDOFF_SHEET,
    widths: [16, 90],
    rows: [
      ['Weitergabe', ''],
      ['Von', HANDOFF_LABEL[source]],
      ['An', target],
      ['Erstellt am', { date: today }],
      ['So geht es', `In der App „${target}“ unter „Daten → Excel-Datei übernehmen“ diese Datei wählen. Die App zeigt vorher, was sie ändert.`],
      ['Was passiert', `Nur Einträge aus der ${HANDOFF_LABEL[source]} werden angelegt, aktualisiert oder entfernt. Alles andere bleibt unverändert.`],
    ],
  };
}

/** Herkunft einer Datei, wenn sie das Blatt „Weitergabe“ enthält. */
export function readHandoff(tables: { name: string; rows: unknown[][] }[]): HandoffSource | null {
  const t = tables.find((x) => isHandoffSheet(x.name));
  if (!t) return null;
  for (const row of t.rows) {
    if (norm(String(row?.[0] ?? '')) !== 'von') continue;
    const v = norm(String(row?.[1] ?? ''));
    for (const [key, label] of Object.entries(HANDOFF_LABEL) as [HandoffSource, string][]) if (v === key || v === norm(label)) return key;
  }
  return null;
}
