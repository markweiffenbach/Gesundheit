// Datenmodell. Jeder Datensatz hat eine ID und einen Änderungszeitpunkt, damit zwei iPhones ihre Stände
// zusammenführen können (neuere Änderung gewinnt). Gelöschte Einträge bleiben als „deleted“ markiert erhalten,
// damit das Löschen auch auf dem anderen iPhone ankommt.
import type { ISODate } from './dates';

export type Sex = 'm' | 'w';
export type Indication = 'chronisch' | 'fsme' | 'reisen';

export interface Rec { id: string; updatedAt: number; deleted?: boolean }

export interface Person extends Rec {
  name: string;
  birthDate?: ISODate;
  /** Für geschlechtsabhängige Referenzbereiche und Vorsorge. */
  sex?: Sex;
  heightCm?: number;
  indications?: Indication[];
}

export interface Vaccination extends Rec {
  personId: string;
  date: ISODate;
  /** Vorlage aus dem Katalog (z. B. „tdap“) oder „other“. */
  productId: string;
  /** Freitext, z. B. Handelsname „Boostrix“ oder Name einer anderen Impfung. */
  product?: string;
  /** Krankheiten, gegen die geimpft wurde (z. B. tetanus, diphtherie, pertussis). */
  components: string[];
  batch?: string;
  doctor?: string;
  note?: string;
}

export interface Measurement extends Rec {
  personId: string;
  date: ISODate;
  /** Katalog-ID (z. B. „ldl“) oder „custom:<name>“. */
  analyteId: string;
  customName?: string;
  value?: number;
  /** „<0,5“ → qualifier „<“, value 0.5 */
  qualifier?: '<' | '>';
  /** Nicht-numerische Ergebnisse, z. B. „negativ“. */
  text?: string;
  unit?: string;
  /** Referenzbereich laut Befund (in der Einheit des Werts). */
  refLow?: number;
  refHigh?: number;
  /** Labor / Praxis */
  source?: string;
  /** Werte eines Befunds teilen sich eine batchId. */
  batchId?: string;
  note?: string;
}

export interface Checkup extends Rec {
  personId: string;
  date: ISODate;
  typeId: string;
  name?: string;
  result?: string;
  /** Nächster Termin laut Ärztin/Arzt (überschreibt den Standardabstand, z. B. Kontrolle nach Polypen). */
  nextDue?: ISODate;
  note?: string;
}

export interface HealthData {
  format: 'gesundheit';
  version: 1;
  persons: Person[];
  vaccinations: Vaccination[];
  measurements: Measurement[];
  checkups: Checkup[];
}

export type Collection = 'persons' | 'vaccinations' | 'measurements' | 'checkups';
export const COLLECTIONS: Collection[] = ['persons', 'vaccinations', 'measurements', 'checkups'];

export const emptyData = (): HealthData => ({ format: 'gesundheit', version: 1, persons: [], vaccinations: [], measurements: [], checkups: [] });

export function uid(): string {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export const alive = <T extends Rec>(list: T[]) => list.filter((r) => !r.deleted);

export function byDate<T extends { date: ISODate }>(list: T[], desc = false): T[] {
  return [...list].sort((a, b) => (desc ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
}

/** Prüft eingelesene Daten grob auf die erwartete Form. */
export function isHealthData(v: unknown): v is HealthData {
  const d = v as HealthData;
  return !!d && d.format === 'gesundheit' && COLLECTIONS.every((c) => Array.isArray(d[c]));
}
