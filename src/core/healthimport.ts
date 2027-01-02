// Import aus Apple Health („Alle Gesundheitsdaten exportieren“ → Export.zip) und Withings (ZIP oder CSV).
//
// Apple-Exporte sind entpackt oft mehrere hundert MB groß. Die Datei wird deshalb stückweise gelesen und entpackt
// und nie als Ganzes in den Speicher geladen. Aus vielen Einzelmessungen wird ein Mittelwert je Tag, Woche oder Monat.
// Jeder übernommene Wert hat eine feste ID (Quelle, Abstand, Person, Wert, Zeitraum) – erneutes Übernehmen erzeugt
// keine Doppelungen. In der App geänderte oder gelöschte Werte bleiben, wie sie sind.
import { ISODate, addDays, addMonths, isValidISO } from './dates';
import type { HealthData, Measurement } from './model';

export class HealthImportError extends Error {}

export type HealthSource = 'apple' | 'withings';
export type Interval = 'd' | 'w' | 'm';
export const SOURCE_NAME: Record<HealthSource, string> = { apple: 'Apple Health', withings: 'Withings' };

/** Eine Einzelmessung, bereits in der Haupteinheit des Werts. */
export interface Reading { analyteId: string; date: ISODate; value: number }
export interface HealthFile {
  source: HealthSource;
  readings: Reading[];
  /** Geburtsdatum aus dem Apple-Export – hilft, die richtige Person zu wählen. */
  birthDate?: ISODate;
  /** Messungen mit unlesbarem Datum, unbekannter Einheit oder unmöglichem Wert */
  rejected: number;
  warnings: string[];
}

/** Übernommene Werte mit Einheit, Nachkommastellen und Grenzen, außerhalb derer ein Messfehler vorliegt. */
export const IMPORTED: Record<string, { unit: string; decimals: number; min: number; max: number }> = {
  weight: { unit: 'kg', decimals: 1, min: 20, max: 400 },
  bodyfat: { unit: '%', decimals: 1, min: 2, max: 75 },
  muscle: { unit: 'kg', decimals: 1, min: 5, max: 200 },
  waist: { unit: 'cm', decimals: 0, min: 30, max: 250 },
  bp_sys: { unit: 'mmHg', decimals: 0, min: 50, max: 300 },
  bp_dia: { unit: 'mmHg', decimals: 0, min: 20, max: 200 },
  pulse: { unit: '/min', decimals: 0, min: 25, max: 250 },
  spo2: { unit: '%', decimals: 0, min: 50, max: 100 },
};

const MASS: Record<string, number> = { kg: 1, g: 0.001, lb: 0.45359237, lbs: 0.45359237, st: 6.35029318 };
const LENGTH: Record<string, number> = { cm: 1, m: 100, mm: 0.1, in: 2.54, ft: 30.48 };

class Collector {
  readings: Reading[] = [];
  rejected = 0;
  add(analyteId: string, date: string, value: number) {
    const a = IMPORTED[analyteId];
    if (!isValidISO(date) || !isFinite(value) || value < a.min || value > a.max) { this.rejected++; return; }
    this.readings.push({ analyteId, date, value });
  }
}

// ---------- Datei stückweise lesen ----------

const CHUNK = 1024 * 1024;

function chunks(blob: Blob, onRead: (bytes: number) => void): ReadableStream<Uint8Array<ArrayBuffer>> {
  let pos = 0;
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(c) {
      if (pos >= blob.size) { c.close(); return; }
      const part = new Uint8Array(await blob.slice(pos, pos + CHUNK).arrayBuffer());
      pos += part.length;
      onRead(pos);
      c.enqueue(part);
    },
  }, { highWaterMark: 1 });
}

interface Entry { name: string; method: number; compressed: number; size: number; offset: number }

const viewOf = async (b: Blob) => new DataView(await b.arrayBuffer());

/** Inhaltsverzeichnis einer ZIP-Datei, ohne die Datei ganz zu laden (auch ZIP64). */
async function zipEntries(file: Blob): Promise<Entry[]> {
  const broken = new HealthImportError('Die ZIP-Datei ist unvollständig oder beschädigt. Bitte den Export noch einmal erstellen.');
  try {
    const tailStart = Math.max(0, file.size - 65557 - 20);
    const tail = await viewOf(file.slice(tailStart));
    let e = tail.byteLength - 22;
    while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw broken;
    let size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
    if (e >= 20 && tail.getUint32(e - 20, true) === 0x07064b50) {
      const at = Number(tail.getBigUint64(e - 20 + 8, true));
      const z = await viewOf(file.slice(at, at + 56));
      size = Number(z.getBigUint64(40, true)); start = Number(z.getBigUint64(48, true));
    }
    const dir = await viewOf(file.slice(start, start + size));
    const out: Entry[] = [];
    for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
      const n = dir.getUint16(p + 28, true), x = dir.getUint16(p + 30, true), k = dir.getUint16(p + 32, true);
      const entry: Entry = {
        name: new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, n)), method: dir.getUint16(p + 10, true),
        compressed: dir.getUint32(p + 20, true), size: dir.getUint32(p + 24, true), offset: dir.getUint32(p + 42, true),
      };
      for (let q = p + 46 + n; q + 4 <= p + 46 + n + x;) {
        const id = dir.getUint16(q, true), len = dir.getUint16(q + 2, true);
        if (id === 1) {
          let v = q + 4;
          const next = () => { const r = Number(dir.getBigUint64(v, true)); v += 8; return r; };
          if (entry.size === 0xffffffff) entry.size = next();
          if (entry.compressed === 0xffffffff) entry.compressed = next();
          if (entry.offset === 0xffffffff) entry.offset = next();
        }
        q += 4 + len;
      }
      out.push(entry);
      p += 46 + n + x + k;
    }
    return out;
  } catch (e) { throw e instanceof HealthImportError ? e : broken; }
}

async function entryStream(file: Blob, e: Entry, onProgress: (share: number) => void): Promise<ReadableStream<Uint8Array>> {
  const head = await viewOf(file.slice(e.offset, e.offset + 30));
  if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50 || (e.method !== 0 && e.method !== 8)) throw new HealthImportError('Die ZIP-Datei ist beschädigt.');
  const start = e.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = chunks(file.slice(start, start + e.compressed), (n) => onProgress(n / (e.compressed || 1)));
  return e.method === 0 ? raw : raw.pipeThrough(new DecompressionStream('deflate-raw'));
}

async function readText(stream: ReadableStream<Uint8Array>, onText: (t: string) => void) {
  const dec = new TextDecoder();
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      onText(dec.decode(value, { stream: true }));
    }
  } catch { throw new HealthImportError('Die Datei ließ sich nicht vollständig lesen. Bitte den Export noch einmal erstellen.'); }
  onText(dec.decode());
}

export async function readHealthFile(file: Blob & { name?: string }, onProgress: (share: number) => void = () => {}): Promise<HealthFile> {
  const name = (file.name ?? '').toLowerCase();
  const magic = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (magic[0] === 0x50 && magic[1] === 0x4b) {
    const entries = (await zipEntries(file)).filter((e) => !e.name.endsWith('/') && !e.name.startsWith('__MACOSX'));
    // Der Name der Hauptdatei hängt von der Sprache ab (Export.xml, export.xml …): die größte XML-Datei außer der CDA-Fassung
    const xml = entries.filter((e) => /\.xml$/i.test(e.name) && !/_cda\.xml$/i.test(e.name) && !/^(xl|docprops|word|_rels)\//i.test(e.name)).sort((a, b) => b.size - a.size)[0];
    if (xml) return readApple(await entryStream(file, xml, onProgress));
    const csv = entries.filter((e) => /\.csv$/i.test(e.name));
    if (!csv.length) throw new HealthImportError('In der ZIP-Datei steckt weder ein Apple-Health- noch ein Withings-Export.');
    const files: { name: string; text: string }[] = [];
    for (const [i, e] of csv.entries()) {
      // Rohdaten der Uhr (Puls im Sekundentakt usw.) werden nicht übernommen
      if (!/(^|\/)raw_/i.test(e.name)) {
        let text = '';
        await readText(await entryStream(file, e, () => {}), (t) => { text += t; });
        files.push({ name: e.name, text });
      }
      onProgress((i + 1) / csv.length);
    }
    return readWithings(files);
  }
  const start = (await file.slice(0, 200).text()).trimStart();
  if (name.endsWith('.xml') || start.startsWith('<')) return readApple(chunks(file, (n) => onProgress(n / file.size)));
  if (name.endsWith('.csv') || /^["\w ]+[,;]/.test(start)) return readWithings([{ name, text: await file.text() }]);
  throw new HealthImportError('Diese Datei ist kein Export aus Apple Health (ZIP oder XML) oder Withings (ZIP oder CSV).');
}

// ---------- Apple Health ----------

const HK = 'HKQuantityTypeIdentifier';
type Convert = (v: number, unit: string) => number;
const mass: Convert = (v, u) => v * (MASS[u.toLowerCase()] ?? NaN);
// Apple speichert Prozentwerte als Anteil (0,97 = 97 %)
const percent: Convert = (v, u) => (u === '%' ? (v <= 1 ? v * 100 : v) : NaN);
const pressure: Convert = (v, u) => (u === 'mmHg' ? v : u === 'kPa' ? v * 7.50062 : NaN);
const APPLE: Record<string, { id: string; convert: Convert }> = {
  [HK + 'BodyMass']: { id: 'weight', convert: mass },
  [HK + 'BodyFatPercentage']: { id: 'bodyfat', convert: percent },
  [HK + 'WaistCircumference']: { id: 'waist', convert: (v, u) => v * (LENGTH[u.toLowerCase()] ?? NaN) },
  [HK + 'BloodPressureSystolic']: { id: 'bp_sys', convert: pressure },
  [HK + 'BloodPressureDiastolic']: { id: 'bp_dia', convert: pressure },
  [HK + 'RestingHeartRate']: { id: 'pulse', convert: (v, u) => (u === 'count/min' ? v : NaN) },
  [HK + 'OxygenSaturation']: { id: 'spo2', convert: percent },
};

const attr = (tag: string, key: string) => new RegExp(`\\s${key}="([^"]*)"`).exec(tag)?.[1];

/** Ende des Elements ab `from`; „>“ innerhalb von Anführungszeichen zählt nicht (kommt in device="…" vor). -1 = noch nicht vollständig. */
function tagEnd(s: string, from: number): number {
  let quoted = false;
  for (let i = from; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 34) quoted = !quoted;
    else if (c === 62 && !quoted) return i;
  }
  return -1;
}

async function readApple(stream: ReadableStream<Uint8Array>): Promise<HealthFile> {
  const col = new Collector();
  // Blutdruckwerte stehen doppelt in der Datei (einzeln und als Paar) – gleiche Messung nur einmal zählen
  const seen = new Set<string>();
  let buf = '', isHealth = false, complete = false, birthDate: string | undefined;
  const OPEN = '<Record ', TYPE = 'type="';
  await readText(stream, (t) => {
    buf += t;
    if (!isHealth) isHealth = buf.includes('<HealthData');
    if (!birthDate) {
      const me = /<Me\s[^>]*HKCharacteristicTypeIdentifierDateOfBirth="(\d{4}-\d{2}-\d{2})"/.exec(buf);
      if (me) birthDate = me[1];
    }
    if (buf.includes('</HealthData>')) complete = true;
    let pos = 0;
    for (;;) {
      const i = buf.indexOf(OPEN, pos);
      if (i < 0) { pos = Math.max(pos, buf.length - 20); break; }
      // Schnellweg: Der Typ steht vorn. Uninteressante Einträge (Schritte, Puls …) werden sofort übersprungen.
      const at = i + OPEN.length;
      if (buf.startsWith(TYPE, at)) {
        const q = buf.indexOf('"', at + TYPE.length);
        if (q < 0) { pos = i; break; }
        if (!APPLE[buf.slice(at + TYPE.length, q)]) { pos = q; continue; }
      }
      const end = tagEnd(buf, at);
      if (end < 0) { pos = i; break; }
      const tag = buf.slice(i, end);
      pos = end;
      const type = attr(tag, 'type') ?? '', def = APPLE[type];
      if (!def) continue;
      const when = attr(tag, 'startDate') ?? '', raw = attr(tag, 'value') ?? '';
      const key = `${def.id}|${when}|${raw}`;
      if (seen.has(key)) continue;
      seen.add(key);
      col.add(def.id, when.slice(0, 10), def.convert(raw === '' ? NaN : Number(raw), attr(tag, 'unit') ?? ''));
    }
    // Das <Me>-Element (Geburtsdatum) steht ganz vorn; der Rest des Puffers wird für das nächste Stück aufgehoben
    buf = buf.slice(pos);
  });
  if (!isHealth) throw new HealthImportError('Diese XML-Datei ist kein Apple-Health-Export. Bitte die „Export.zip“ aus der Health-App wählen.');
  return { source: 'apple', readings: col.readings, birthDate, rejected: col.rejected,
    warnings: complete ? [] : ['Die Datei endet vorzeitig – neuere Messungen können fehlen. Am besten den Export noch einmal erstellen.'] };
}

// ---------- Withings ----------

/** CSV mit Komma oder Semikolon, Felder optional in Anführungszeichen. */
export function parseCSV(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.slice(0, src.search(/[\r\n]|$/)).replace(/"[^"]*"/g, '');
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell); cell = ''; if (row.some((c) => c.trim())) rows.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}

const num = (s: string | undefined) => { const t = (s ?? '').trim().replace(',', '.'); return t ? Number(t) : NaN; };
function csvDate(s: string): string {
  const t = s.trim();
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(t);
  return de ? `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}` : t.slice(0, 10);
}

type Column = 'date' | 'weight' | 'fat' | 'muscle' | 'sys' | 'dia' | 'pulse' | 'spo2';
const COLUMNS: [Column, RegExp][] = [
  ['date', /^(date|datum)\b/], ['weight', /^(weight|gewicht)\b/], ['fat', /^(fat mass|fettmasse|fettanteil|körperfett)/],
  ['muscle', /^(muscle mass|muskelmasse)/], ['sys', /^(systol|systole)/], ['dia', /^(diastol|diastole)/],
  ['pulse', /^(heart rate|herzfrequenz|puls)/], ['spo2', /^(spo2|spo₂|sauerstoffsättigung|oxygen saturation)/],
];

function readWithings(files: { name: string; text: string }[]): HealthFile {
  const col = new Collector();
  let known = 0;
  const heads: string[] = [];
  for (const f of files) {
    const rows = parseCSV(f.text);
    const head = (rows[0] ?? []).map((c) => c.trim().toLowerCase());
    if (head.length) heads.push(head.slice(0, 6).join(', '));
    const at: Partial<Record<Column, number>> = {};
    for (const [key, re] of COLUMNS) { const i = head.findIndex((c) => re.test(c)); if (i >= 0) at[key] = i; }
    // Puls nur zusammen mit dem Blutdruck (in Ruhe gemessen)
    if (at.date === undefined || (at.weight === undefined && at.sys === undefined && at.spo2 === undefined)) continue;
    known++;
    const unit = (c: Column) => /\(([^)]+)\)/.exec(head[at[c]!] ?? '')?.[1].trim() ?? 'kg';
    for (const r of rows.slice(1)) {
      const date = csvDate(r[at.date] ?? '');
      const get = (c: Column) => (at[c] === undefined ? NaN : num(r[at[c]!]));
      const filled = (c: Column) => at[c] !== undefined && !!r[at[c]!]?.trim();
      const kg = filled('weight') ? get('weight') * (MASS[unit('weight')] ?? NaN) : NaN;
      if (filled('weight')) col.add('weight', date, kg);
      // Withings nennt die Fettmasse in kg; die App zeigt den Anteil am Gewicht
      if (filled('fat')) {
        if (unit('fat') === '%') col.add('bodyfat', date, get('fat'));
        else if (isFinite(kg)) col.add('bodyfat', date, (get('fat') * (MASS[unit('fat')] ?? NaN) / kg) * 100);
      }
      if (filled('muscle') && unit('muscle') !== '%') col.add('muscle', date, get('muscle') * (MASS[unit('muscle')] ?? NaN));
      if (filled('sys')) col.add('bp_sys', date, get('sys'));
      if (filled('dia')) col.add('bp_dia', date, get('dia'));
      if (at.sys !== undefined && filled('pulse')) col.add('pulse', date, get('pulse'));
      if (filled('spo2')) col.add('spo2', date, get('spo2'));
    }
  }
  if (!known) throw new HealthImportError(`Keine Withings-Messwerte gefunden. Gesucht werden Spalten für Datum und Gewicht oder Blutdruck.${heads.length ? ` Gefunden: ${heads.slice(0, 3).join(' | ')}` : ''}`);
  return { source: 'withings', readings: col.readings, rejected: col.rejected, warnings: [] };
}

// ---------- Zusammenfassen und mit der App abgleichen ----------

const PREFIX = /^hk-([aw])-([dwm])-/;
const LETTER: Record<HealthSource, string> = { apple: 'a', withings: 'w' };

/** Stammt der Wert aus Apple Health oder Withings? (auch der daraus berechnete BMI) */
export const isFromHealth = (id: string) => PREFIX.test(id.replace(/^bmi:/, ''));

/** Erster und letzter Tag des Zeitraums, in dem das Datum liegt (Wochen beginnen am Montag). */
export function span(date: ISODate, interval: Interval): [ISODate, ISODate] {
  if (interval === 'd') return [date, date];
  if (interval === 'm') { const a = date.slice(0, 8) + '01'; return [a, addDays(addMonths(a, 1), -1)]; }
  const a = addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
  return [a, addDays(a, 6)];
}

export interface HealthOptions { personId: string; interval: Interval; /** nur Messungen ab diesem Tag */ from?: ISODate; /** in der App gelöschte Werte wieder aufnehmen */ restore?: boolean }
export interface HealthStat { analyteId: string; readings: number; values: number; added: number; updated: number; unchanged: number; first: ISODate; latest: Draft }
type Draft = Omit<Measurement, 'updatedAt'>;
export interface HealthPlan {
  upserts: Draft[]; removals: string[]; stats: HealthStat[];
  /** schon aus der anderen Quelle oder von Hand eingetragen */
  covered: number;
  /** in der App von Hand geändert – bleibt */
  edited: number;
  /** in der App gelöscht – bleibt gelöscht */
  deleted: number;
}

export function planHealthImport(file: HealthFile, o: HealthOptions, data: HealthData, today: ISODate): HealthPlan {
  const plan: HealthPlan = { upserts: [], removals: [], stats: [], covered: 0, edited: 0, deleted: 0 };
  const start = o.from ? span(o.from, o.interval)[0] : '';
  const readings = file.readings.filter((r) => r.date >= start && r.date <= today);
  const groups = new Map<string, Map<string, Reading[]>>();
  for (const r of readings) {
    let g = groups.get(r.analyteId);
    if (!g) groups.set(r.analyteId, g = new Map());
    const key = span(r.date, o.interval)[0];
    const list = g.get(key);
    if (list) list.push(r); else g.set(key, [r]);
  }
  const byId = new Map(data.measurements.map((m) => [m.id, m]));
  const mine = data.measurements.filter((m) => !m.deleted && m.personId === o.personId);
  const untouched = (m: Measurement) => m.imported !== undefined && m.imported === m.value;
  for (const analyteId of Object.keys(IMPORTED)) {
    const g = groups.get(analyteId);
    if (!g) continue;
    const def = IMPORTED[analyteId];
    const existing = mine.filter((m) => m.analyteId === analyteId);
    const last = [...g.values()].flat().reduce((a, r) => (r.date > a ? r.date : a), '');
    // Anderer Abstand als beim letzten Mal (z. B. erst je Tag, jetzt je Woche): die alten Werte werden ersetzt
    const replaced = existing.filter((m) => {
      const p = PREFIX.exec(m.id);
      return !!p && p[1] === LETTER[file.source] && p[2] !== o.interval && untouched(m) && m.date >= start && m.date <= span(last, o.interval)[1];
    });
    plan.removals.push(...replaced.map((m) => m.id));
    const restore = o.restore || replaced.length > 0;
    // Zeiträume, die schon aus der anderen Quelle belegt sind (Withings schreibt meist auch in Apple Health)
    const taken: [ISODate, ISODate][] = existing.flatMap((m) => {
      const p = PREFIX.exec(m.id);
      if (!p) return o.interval === 'd' ? [[m.date, m.date] as [ISODate, ISODate]] : [];
      return p[1] !== LETTER[file.source] ? [span(m.date, p[2] as Interval)] : [];
    }).sort((a, b) => a[0].localeCompare(b[0]));
    const stat = { analyteId, readings: 0, values: 0, added: 0, updated: 0, unchanged: 0 } as HealthStat;
    for (const [key, list] of [...g].sort((a, b) => a[0].localeCompare(b[0]))) {
      const f = 10 ** def.decimals;
      const value = Math.round((list.reduce((a, r) => a + r.value, 0) / list.length) * f) / f;
      const date = list.reduce((a, r) => (r.date > a ? r.date : a), '');
      const id = `hk-${LETTER[file.source]}-${o.interval}-${o.personId}-${analyteId}-${key}`;
      const draft: Draft = {
        id, personId: o.personId, date, analyteId, value, imported: value, unit: def.unit, source: SOURCE_NAME[file.source],
        batchId: `hk-${LETTER[file.source]}-${o.interval}-${o.personId}-${key}`,
        note: list.length > 1 ? `Mittelwert aus ${list.length} Messungen` : undefined,
      };
      const old = byId.get(id);
      const end = span(key, o.interval)[1];
      if (!old && taken.some(([a, b]) => a <= end && b >= key)) { plan.covered++; continue; }
      if (old?.deleted && !restore) { plan.deleted++; continue; }
      if (old && !old.deleted && !untouched(old)) { plan.edited++; continue; }
      stat.values++; stat.readings += list.length;
      stat.first ??= date;
      stat.latest = draft;
      if (!old || old.deleted) { stat.added++; plan.upserts.push(draft); }
      else if (old.value !== value || old.date !== date || old.note !== draft.note) { stat.updated++; plan.upserts.push(draft); }
      else stat.unchanged++;
    }
    if (stat.values) plan.stats.push(stat);
  }
  return plan;
}
