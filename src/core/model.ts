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
  /** Persönliche Zielwerte je Wert (in der Haupteinheit des Werts), z. B. ein strengeres LDL-Ziel laut Arzt. */
  targets?: Record<string, Target>;
}

export interface Target { low?: number; high?: number; note?: string }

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
  /** Aus Apple Health oder Withings übernommener Wert. Weicht `value` davon ab, wurde er danach von Hand geändert. */
  imported?: number;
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

export interface Medication extends Rec {
  personId: string;
  name: string;
  /** z. B. „10 mg, 1× abends“ */
  dose?: string;
  /** Wofür, z. B. „Cholesterin“ */
  reason?: string;
  start?: ISODate;
  /** Leer = wird noch eingenommen */
  end?: ISODate;
  note?: string;
}

export type ConditionKind = 'diagnose' | 'allergie';
export interface Condition extends Rec {
  personId: string;
  kind: ConditionKind;
  name: string;
  since?: ISODate;
  /** Leer = besteht weiterhin */
  until?: ISODate;
  /** Bei Allergien: Reaktion, z. B. „Hautausschlag“ */
  reaction?: string;
  note?: string;
}

export interface Visit extends Rec {
  personId: string;
  date: ISODate;
  doctor?: string;
  specialty?: string;
  reason?: string;
  result?: string;
  /** Vereinbarter nächster Termin */
  nextDate?: ISODate;
  note?: string;
}

export type DocCategory = 'befund' | 'arztbrief' | 'impfpass' | 'rezept' | 'sonstiges';
/** Beschreibung eines Dokuments (Foto oder PDF). Der Inhalt liegt getrennt und verschlüsselt im Gerätespeicher („file:<id>“). */
export interface DocumentMeta extends Rec {
  personId: string;
  date: ISODate;
  title: string;
  category: DocCategory;
  mime: string;
  size: number;
  note?: string;
}

export interface HealthData {
  format: 'gesundheit';
  version: 1;
  persons: Person[];
  vaccinations: Vaccination[];
  measurements: Measurement[];
  checkups: Checkup[];
  medications: Medication[];
  conditions: Condition[];
  visits: Visit[];
  documents: DocumentMeta[];
}

export type Collection = 'persons' | 'vaccinations' | 'measurements' | 'checkups' | 'medications' | 'conditions' | 'visits' | 'documents';
export const COLLECTIONS: Collection[] = ['persons', 'vaccinations', 'measurements', 'checkups', 'medications', 'conditions', 'visits', 'documents'];
/** Sammlungen der ersten Version – ältere Austauschdateien enthalten nur diese. */
const CORE: Collection[] = ['persons', 'vaccinations', 'measurements', 'checkups'];

export const emptyData = (): HealthData => ({ format: 'gesundheit', version: 1, persons: [], vaccinations: [], measurements: [], checkups: [], medications: [], conditions: [], visits: [], documents: [] });

/** Ergänzt fehlende (neuere) Sammlungen, z. B. bei Daten oder Austauschdateien einer älteren App-Version. */
export function normalizeData(d: HealthData): HealthData {
  for (const c of COLLECTIONS) if (!Array.isArray(d[c])) (d as unknown as Record<string, unknown[]>)[c] = [];
  return d;
}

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
  return !!d && d.format === 'gesundheit' && CORE.every((c) => Array.isArray(d[c]));
}
