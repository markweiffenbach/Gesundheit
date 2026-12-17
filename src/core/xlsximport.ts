// Excel-Import (wie bei der Renten-App): Eine .xlsx-Datei – z. B. aus Google Drive – mit den Blättern
// „Personen“, „Impfungen“, „Blutwerte“, „Vorsorge“ sowie optional „Medikamente“, „Diagnosen“ und „Arztbesuche“ wird gelesen und mit den Daten in der App abgeglichen.
//
// Regeln:
// • Jede Zeile bekommt eine feste ID aus Person, Datum und Inhalt. Wird dieselbe Datei erneut übernommen,
//   entstehen keine Doppelungen; geänderte Zeilen werden aktualisiert.
// • Fehlt eine früher übernommene Zeile in der Datei, wird sie auch in der App entfernt – aber nur für Blätter,
//   die in der Datei vorhanden sind. Direkt in der App eingetragene Daten bleiben immer unangetastet.
// • Alles läuft lokal auf dem iPhone.
import { ANALYTES, Analyte, customId } from './analytes';
import { CHECKUP_TYPES } from './checkups';
import { ISODate, iso, isValidISO } from './dates';
import { parseValueText } from './labtext';
import { COLLECTIONS } from './model';
import type { Checkup, Collection, Condition, HealthData, Indication, Measurement, Medication, Person, Rec, Sex, Vaccination, Visit } from './model';
import { product as productById } from './vaccines';
import { XLSXError, XLSXPackage, parseSheet } from './xlsx';
import { ROWS, nameLookup } from './xlsxexport';
import type { XCell } from '../shared/xlsxwrite';
import { excelSerial } from '../shared/xlsxwrite';

export type CellValue = string | number | boolean | null;
export interface Table { name: string; rows: CellValue[][] }

// ---------- Datei lesen ----------

export async function readTables(bytes: Uint8Array): Promise<Table[]> {
  const pkg = await XLSXPackage.open(bytes);
  const tables: Table[] = [];
  for (const name of pkg.sheetNames) {
    if (!sheetKind(name)) continue;
    const { cells } = parseSheet(await pkg.sheetData(name));
    const rows: CellValue[][] = [];
    for (const c of cells) {
      let v: CellValue = null;
      if (c.type === 's') v = pkg.sharedStrings[Number(c.value)] ?? null;
      else if (c.type === 'inlineStr') v = c.inlineText;
      else if (c.type === 'str') v = c.value;
      else if (c.type === 'b') v = c.value === '1';
      else if (c.type === 'e') v = null;
      else if (c.value !== null && c.value !== '') v = Number(c.value);
      if (v === null || (typeof v === 'string' && !v.trim())) continue;
      (rows[c.row - 1] ??= [])[c.column - 1] = v;
    }
    tables.push({ name, rows: Array.from(rows, (r) => r ?? []) });
  }
  if (!tables.length) throw new XLSXError('In der Datei wurde keines der Blätter „Personen“, „Impfungen“, „Blutwerte“, „Vorsorge“, „Medikamente“, „Diagnosen“ oder „Arztbesuche“ gefunden.');
  return tables;
}

// ---------- Hilfen ----------

const norm = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[γ]/g, 'g').replace(/[^a-z0-9+]+/g, ' ').trim();

type Kind = Collection;
function sheetKind(name: string): Kind | null {
  const n = norm(name);
  if (/^(medikament|arznei|medikation)/.test(n)) return 'medications';
  if (/^(diagnose|erkrankung|allergie|vorerkrankung)/.test(n)) return 'conditions';
  if (/^(arztbesuch|arzttermin|besuche?\b|termine\b)/.test(n)) return 'visits';
  if (/^personen?\b/.test(n)) return 'persons';
  if (/^impf/.test(n)) return 'vaccinations';
  if (/^(blutwerte|werte|laborwerte|messwerte|labor)\b/.test(n)) return 'measurements';
  if (/^(vorsorge|untersuchungen|frueherkennung)\b/.test(n)) return 'checkups';
  return null;
}

const text = (v: CellValue | undefined): string => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v).trim());

/** Excel-Datum (Seriennummer) oder Text „11.12.2026“, „2026-12-11“, „09/2013“. */
export function cellDate(v: CellValue | undefined): ISODate | null {
  if (typeof v === 'number' && isFinite(v) && v > 0 && v < 200000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/^ca\.?\s*/i, '');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return valid(iso(+m[1], +m[2], +m[3]));
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(t);
  if (m) return valid(iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]));
  m = /^(\d{1,2})[./](\d{4})$/.exec(t);
  if (m) return valid(iso(+m[2], +m[1], 1));
  return null;
}
const valid = (d: ISODate) => (isValidISO(d) ? d : null);

function cellNumber(v: CellValue | undefined): number | undefined {
  if (typeof v === 'number') return isFinite(v) ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const m = /^\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(v);
  return m ? Number(m[1].replace(',', '.')) : undefined;
}

const yesNo = (v: CellValue | undefined): boolean | null => {
  const n = norm(text(v));
  if (!n) return null;
  if (/^(ja|j|yes|x|1|true|wahr)$/.test(n) || v === true) return true;
  if (/^(nein|n|no|0|false|falsch)$/.test(n) || v === false) return false;
  return null;
};

/** Kleine, stabile Prüfsumme (zweimal FNV-1a) für feste IDs. */
export function stableHash(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    b ^= b >>> 13;
  }
  return a.toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

interface Header { [field: string]: number }

/** Sucht in den ersten Zeilen die Überschriftenzeile und ordnet Spalten den Feldern zu. */
function findHeader(rows: CellValue[][], classify: (h: string) => string | null, required: string[]): { header: Header; start: number } | null {
  for (let r = 0; r < Math.min(rows.length, 8); r++) {
    const header: Header = {};
    (rows[r] ?? []).forEach((cell, c) => {
      const f = classify(norm(text(cell)));
      if (f && header[f] === undefined) header[f] = c;
    });
    if (required.every((f) => header[f] !== undefined)) return { header, start: r + 1 };
  }
  return null;
}

// ---------- Erkennung von Impfungen, Werten, Vorsorge ----------

const PRODUCT_NAMES: [RegExp, string][] = [
  [/boostrix polio|repevax/, 'tdap-ipv'], [/boostrix|covaxis/, 'tdap'], [/revaxis/, 'td-ipv'], [/tetanol/, 't'],
  [/twinrix/, 'hepab'], [/havrix|vaqta|avaxim/, 'hepa'], [/engerix|hbvaxpro|heplisav/, 'hepb'],
  [/fsme|encepur/, 'fsme'], [/stamaril/, 'gelbfieber'], [/rabipur|verorab/, 'tollwut'], [/typhim|vivotif/, 'typhus'],
  [/nimenrix|menveo|menquadfi/, 'menacwy'], [/bexsero|trumenba/, 'menb'], [/comirnaty|spikevax|nuvaxovid|vaxzevria/, 'covid'],
  [/pneumovax|ppsv/, 'ppsv23'], [/prevenar 13|vaxneuvance|pcv13|pcv15/, 'pcv-old'], [/prevenar 20|apexxnar|capvaxive|pcv20|pcv21/, 'pcv'],
  [/shingrix/, 'zoster'], [/zostavax/, 'zoster-live'], [/arexvy|abrysvo|mresvia/, 'rsv'],
  [/m m rvaxpro|mmr|priorix/, 'mmr'], [/ixiaro/, 'je'], [/dukoral/, 'cholera'],
  [/influ|vaxigrip|fluad|efluelda|afluria|flucelvax|fluenz|grippe/, 'flu'],
];

/** Ordnet „Impfung gegen“ und den Impfstoffnamen einer Vorlage aus dem Katalog zu. */
export function matchVaccine(against: string, productName: string): { productId: string; components: string[] } {
  const g = norm(against), p = norm(productName);
  const has = (re: RegExp) => re.test(g);
  const set = {
    t: has(/tetanus/), d: has(/diphtherie/), p: has(/keuchhusten|pertussis/), polio: has(/polio/),
  };
  let id: string | null = null;
  if (set.t || set.d) id = set.p ? (set.polio ? 'tdap-ipv' : 'tdap') : set.d ? (set.polio ? 'td-ipv' : 'td') : 't';
  else if (has(/hepatitis a\s*(\+|und)?\s*b|hepatitis a b/)) id = 'hepab';
  else if (has(/hepatitis a/)) id = 'hepa';
  else if (has(/hepatitis b/)) id = 'hepb';
  else if (has(/fsme|zecken/)) id = 'fsme';
  else if (has(/gelbfieber/)) id = 'gelbfieber';
  else if (has(/tollwut/)) id = 'tollwut';
  else if (has(/typhus/)) id = 'typhus';
  else if (has(/meningokokken acwy|men acwy|acwy/)) id = 'menacwy';
  else if (has(/meningokokken b\b|menb/)) id = 'menb';
  else if (has(/grippe|influenza/)) id = 'flu';
  else if (has(/covid|corona|sars/)) id = 'covid';
  else if (has(/pneumokokken/)) id = 'pcv';
  else if (has(/masern|mumps|roeteln/)) id = 'mmr';
  else if (has(/guertelrose|zoster/)) id = 'zoster';
  else if (has(/\brsv\b/)) id = 'rsv';
  else if (has(/japanische enzephalitis/)) id = 'je';
  else if (has(/cholera/)) id = 'cholera';
  else if (has(/^polio$|kinderlaehmung/)) id = 'ipv';
  // Der Handelsname präzisiert (z. B. Pneumokokken-Impfstoffart, Lebend- vs. Totimpfstoff)
  const byName = PRODUCT_NAMES.find(([re]) => re.test(p))?.[1];
  if (byName && (!id || productById(byName)!.components.some((c) => productById(id!)!.components.includes(c)))) id = byName;
  if (!id && !g && byName) id = byName;
  if (!id) return { productId: 'other', components: ['sonstige'] };
  return { productId: id, components: [...productById(id)!.components] };
}

const ANALYTE_NAMES: { norm: string; a: Analyte }[] = ANALYTES.flatMap((a) => [a.name, a.short ?? '', ...a.aliases].filter(Boolean).map((n) => ({ norm: norm(n), a })));

export function matchAnalyte(name: string): Analyte | null {
  const n = norm(name);
  if (!n) return null;
  const exact = ANALYTE_NAMES.find((x) => x.norm === n);
  if (exact) return exact.a;
  // „GOT (AST) i.S.“ o. ä.: längster Name am Anfang mit Wortgrenze
  let best: { norm: string; a: Analyte } | null = null;
  for (const x of ANALYTE_NAMES) {
    if (x.norm.length > 1 && n.startsWith(x.norm + ' ') && (!best || x.norm.length > best.norm.length)) best = x;
  }
  return best?.a ?? null;
}

const CHECKUP_NAMES: [RegExp, string][] = [
  [/check ?up|gesundheitsuntersuchung/, 'checkup'], [/haut/, 'haut'], [/darmspiegelung|koloskopie/, 'darm'],
  [/stuhl|ifobt|fobt/, 'stuhltest'], [/prostata/, 'prostata'], [/aorta|bauchschlagader/, 'aorta'],
  [/mammo/, 'mammo'], [/gyn|frauenarzt|krebsabstrich|pap/, 'gyn'], [/zahn/, 'zahn'], [/auge/, 'augen'],
];
export function matchCheckup(name: string): { typeId: string; name?: string } {
  const n = norm(name);
  const hit = CHECKUP_NAMES.find(([re]) => re.test(n));
  if (hit && CHECKUP_TYPES.some((t) => t.id === hit[1])) return { typeId: hit[1] };
  return { typeId: 'other', name: name.trim() };
}

// ---------- Abgleich ----------

export interface CollectionStats { added: number; updated: number; removed: number; unchanged: number }
export interface ImportPlan {
  upserts: Record<Collection, Rec[]>;
  removals: Record<Collection, string[]>;
  stats: Record<Collection, CollectionStats>;
  /** Blätter, die in der Datei gefunden wurden */
  sheets: Kind[];
  warnings: string[];
  personNames: string[];
}

type Draft<T> = Omit<T, 'updatedAt'>;
const emptyStats = (): CollectionStats => ({ added: 0, updated: 0, removed: 0, unchanged: 0 });
const isImported = (id: string) => id.startsWith('xl-');

/** Inhalt ohne Verwaltungsfelder – zum Erkennen, ob sich etwas geändert hat. */
function content(r: object): string {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(r).sort()) {
    if (k === 'updatedAt' || k === 'deleted') continue;
    const v = (r as Record<string, unknown>)[k];
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    o[k] = v;
  }
  return JSON.stringify(o);
}

export function planImport(tables: Table[], current: HealthData): ImportPlan {
  const warnings: string[] = [];
  const perCollection = <T>(f: () => T) => Object.fromEntries(COLLECTIONS.map((c) => [c, f()])) as Record<Collection, T>;
  const upserts = perCollection<Rec[]>(() => []);
  const removals = perCollection<string[]>(() => []);
  const stats = perCollection(emptyStats);
  const sheets: Kind[] = [];

  // Personen: vorhandene nach Namen zuordnen, sonst neu anlegen (mit fester ID, damit beide iPhones dieselbe bekommen)
  const persons = new Map<string, Person>();
  for (const p of current.persons) if (!p.deleted) persons.set(norm(p.name), p);
  const touched = new Map<string, Person>();
  const personFor = (raw: CellValue | undefined, where: string): Person | null => {
    const name = text(raw);
    if (!name) { warnings.push(`${where}: keine Person angegeben – Zeile übersprungen.`); return null; }
    const key = norm(name);
    let p = touched.get(key) ?? persons.get(key);
    if (!p) {
      p = { id: 'xl-p-' + stableHash(key), name: name.trim(), updatedAt: 0 };
      touched.set(key, p);
    }
    return p;
  };

  const byKind = (k: Kind) => tables.filter((t) => sheetKind(t.name) === k);
  const optDate = (v: CellValue | undefined, where: string, what: string): ISODate | undefined => {
    if (v === undefined || v === null || text(v) === '') return undefined;
    const d = cellDate(v);
    if (!d) warnings.push(`${where}: ${what} „${text(v)}“ nicht als Datum erkannt.`);
    return d ?? undefined;
  };

  // ---- Personen ----
  for (const t of byKind('persons')) {
    sheets.push('persons');
    const found = findHeader(t.rows, (h) => {
      if (/^name|^person|^vorname/.test(h)) return 'name';
      if (/geburt/.test(h)) return 'birth';
      if (/geschlecht/.test(h)) return 'sex';
      if (/groesse|koerpergroesse/.test(h)) return 'height';
      if (/chronisch/.test(h)) return 'chronisch';
      if (/fsme|zecken/.test(h)) return 'fsme';
      if (/reise/.test(h)) return 'reisen';
      return null;
    }, ['name']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalte „Name“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.length || !text(row[H.name])) continue;
      const p: Person = { ...(personFor(row[H.name], `Personen, Zeile ${r + 1}`)!) };
      const where = `Personen, Zeile ${r + 1} (${p.name})`;
      if (H.birth !== undefined && row[H.birth] !== undefined) {
        const d = cellDate(row[H.birth]);
        if (d) p.birthDate = d; else warnings.push(`${where}: Geburtsdatum „${text(row[H.birth])}“ nicht erkannt.`);
      }
      if (H.sex !== undefined && row[H.sex] !== undefined) {
        const s = norm(text(row[H.sex]));
        const sex: Sex | null = /^(m|maennlich|mann)$/.test(s) ? 'm' : /^(w|weiblich|frau|f)$/.test(s) ? 'w' : null;
        if (sex) p.sex = sex; else warnings.push(`${where}: Geschlecht „${text(row[H.sex])}“ nicht erkannt (m oder w).`);
      }
      if (H.height !== undefined && row[H.height] !== undefined) {
        const n = cellNumber(row[H.height]);
        if (n && n > 50 && n < 250) p.heightCm = n; else if (n && n > 0.5 && n < 2.5) p.heightCm = Math.round(n * 100);
        else warnings.push(`${where}: Größe „${text(row[H.height])}“ nicht erkannt (in cm).`);
      }
      const ind = new Set<Indication>(p.indications ?? []);
      for (const k of ['chronisch', 'fsme', 'reisen'] as Indication[]) {
        if (H[k] === undefined) continue;
        const yn = yesNo(row[H[k]]);
        if (yn === true) ind.add(k); else if (yn === false) ind.delete(k);
      }
      p.indications = [...ind];
      touched.set(norm(p.name), p);
    }
  }

  // ---- Datensätze der drei Listen ----
  const keyCount = new Map<string, number>();
  const idFor = (prefix: string, key: string) => {
    const n = (keyCount.get(prefix + key) ?? 0) + 1;
    keyCount.set(prefix + key, n);
    return `xl-${prefix}-` + stableHash(n > 1 ? `${key}#${n}` : key);
  };
  const fresh = perCollection<Draft<Rec>[]>(() => []);
  // Aus der App gesicherte Datei (mit ID-Spalte): Das Blatt ist vollständig – fehlende Zeilen wurden in Excel gelöscht
  const complete = new Set<Kind>();
  const usedIds = new Set<string>();
  /** Zeilen mit ID aus der Datei – zum Vergleich mit dem, was die App für diesen Eintrag schreiben würde. */
  const fileRows = new Map<string, Map<string, string>>();
  /** ID aus der Datei, sonst die abgeleitete (eine kopierte Zeile mit doppelter ID wird neu angelegt). */
  const givenId = (t: Table, start: number, H: Header, row: CellValue[], derived: string) => {
    const given = H.id !== undefined ? String(row[H.id] ?? '').trim() : '';
    const id = given && !usedIds.has(given) ? given : derived;
    usedIds.add(id);
    if (id === given) {
      const cells = new Map<string, string>();
      (t.rows[start - 1] ?? []).forEach((h, i) => { const k = norm(text(h)); if (k && !cells.has(k)) cells.set(k, cellKey(row[i])); });
      fileRows.set(id, cells);
    }
    return id;
  };

  for (const t of byKind('vaccinations')) {
    sheets.push('vaccinations');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^person|^name/.test(h)) return 'person';
      if (/^datum|^impfdatum/.test(h)) return 'date';
      if (/impfstoff|handelsname|praeparat/.test(h)) return h.includes('charge') ? 'productCharge' : 'product';
      if (/charge|^ch b|chargen/.test(h)) return 'batch';
      if (/^vorlage/.test(h)) return 'template';
      if (/gegen|krankheit|^impfung$/.test(h)) return 'against';
      if (/arzt|aerzt|praxis|^ort/.test(h)) return 'doctor';
      if (/hinweis|notiz|bemerkung|kommentar/.test(h)) return 'note';
      return null;
    }, ['person', 'date']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Person“ und „Datum“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined) complete.add(sheetKind(t.name)!);
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.some((v) => v !== undefined && v !== null)) continue;
      const where = `Impfungen, Zeile ${r + 1}`;
      const p = personFor(row[H.person], where);
      if (!p) continue;
      const date = cellDate(row[H.date]);
      if (!date) { warnings.push(`${where}: Datum „${text(row[H.date])}“ nicht erkannt – Zeile übersprungen.`); continue; }
      let productName = text(row[H.product ?? H.productCharge]);
      let batch = text(row[H.batch]);
      if (H.productCharge !== undefined) {
        const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(productName);
        if (m && /\d/.test(m[2]) && !/\s/.test(m[2])) { productName = m[1]; if (!batch) batch = m[2]; }
      }
      const against = text(row[H.against]);
      if (!against && !productName) { warnings.push(`${where}: weder „Impfung gegen“ noch Impfstoff angegeben – Zeile übersprungen.`); continue; }
      // Vorlage aus der App (Spalte „Vorlage“), sonst aus „Impfung gegen“ und Impfstoff bestimmen
      const tplId = text(row[H.template]).toLowerCase();
      const tpl = tplId === 'other' ? { productId: 'other', components: ['sonstige'] }
        : tplId && productById(tplId) ? { productId: tplId, components: [...productById(tplId)!.components] } : null;
      const { productId, components } = tpl ?? matchVaccine(against, productName);
      const v: Draft<Vaccination> = {
        id: givenId(t, start, H, row, idFor('v', `${norm(p.name)}|${date}|${productId}|${norm(productName || against)}`)),
        personId: p.id, date, productId, components,
        product: productId === 'other' ? (productName || against) : productName || undefined,
        batch: batch || undefined, doctor: text(row[H.doctor]) || undefined, note: text(row[H.note]) || undefined,
      };
      if (productId === 'other' && against && productName) v.note = [`gegen ${against}`, v.note].filter(Boolean).join('; ');
      fresh.vaccinations.push(v);
    }
  }

  for (const t of byKind('measurements')) {
    sheets.push('measurements');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^person|^name$/.test(h)) return 'person';
      if (/^datum|abnahme/.test(h)) return 'date';
      if (/(referenz|norm).*(von|min|unten|untere)|^von$|^min/.test(h)) return 'refLow';
      if (/(referenz|norm).*(bis|max|oben|obere)|^bis$|^max/.test(h)) return 'refHigh';
      if (/^(referenz|norm)/.test(h)) return 'ref';
      if (/ergebnis|messwert|resultat|^zahl/.test(h)) return 'value';
      if (/einheit/.test(h)) return 'unit';
      if (/labor|praxis|quelle/.test(h) && !/laborwert/.test(h)) return 'source';
      if (/hinweis|notiz|bemerkung|kommentar/.test(h)) return 'note';
      if (/^(wert|parameter|analyt|laborwert|untersuchung|bezeichnung)/.test(h)) return 'name';
      return null;
    }, ['person', 'date', 'name']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Person“, „Datum“ und „Wert“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined) complete.add(sheetKind(t.name)!);
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.some((v) => v !== undefined && v !== null)) continue;
      const where = `Blutwerte, Zeile ${r + 1}`;
      const p = personFor(row[H.person], where);
      if (!p) continue;
      const date = cellDate(row[H.date]);
      if (!date) { warnings.push(`${where}: Datum „${text(row[H.date])}“ nicht erkannt – Zeile übersprungen.`); continue; }
      const name = text(row[H.name]);
      if (!name) { warnings.push(`${where}: kein Wert-Name – Zeile übersprungen.`); continue; }
      const raw = row[H.value];
      const parsed = typeof raw === 'number' ? { value: raw } : parseValueText(text(raw));
      if (!parsed) { warnings.push(`${where} (${name}): kein Ergebnis – Zeile übersprungen.`); continue; }
      const a = matchAnalyte(name);
      const unit = text(row[H.unit]) || a?.unit || undefined;
      let refLow = cellNumber(row[H.refLow]), refHigh = cellNumber(row[H.refHigh]);
      if (H.ref !== undefined && row[H.ref] !== undefined && refLow === undefined && refHigh === undefined) {
        const m = /^\s*(\d+(?:[.,]\d+)?)?\s*(?:-|–|bis)?\s*(\d+(?:[.,]\d+)?)?\s*$/.exec(text(row[H.ref]));
        const lt = /^\s*[<≤]\s*(\d+(?:[.,]\d+)?)/.exec(text(row[H.ref])), gt = /^\s*[>≥]\s*(\d+(?:[.,]\d+)?)/.exec(text(row[H.ref]));
        if (lt) refHigh = Number(lt[1].replace(',', '.'));
        else if (gt) refLow = Number(gt[1].replace(',', '.'));
        else if (m && m[1] && m[2]) { refLow = Number(m[1].replace(',', '.')); refHigh = Number(m[2].replace(',', '.')); }
      }
      const analyteId = a ? a.id : customId(name);
      const source = text(row[H.source]) || undefined;
      const m: Draft<Measurement> = {
        id: givenId(t, start, H, row, idFor('m', `${norm(p.name)}|${date}|${analyteId}`)),
        personId: p.id, date, analyteId, customName: a ? undefined : name.trim(),
        value: parsed.value, qualifier: parsed.qualifier, text: parsed.text, unit,
        refLow, refHigh, source,
        batchId: 'xl-b-' + stableHash(`${norm(p.name)}|${date}|${norm(source ?? '')}`),
        note: text(row[H.note]) || undefined,
      };
      if (!a) warnings.push(`${where}: „${name}“ ist kein bekannter Laborwert – als eigener Wert übernommen.`);
      fresh.measurements.push(m);
    }
  }

  for (const t of byKind('checkups')) {
    sheets.push('checkups');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^person|^name$/.test(h)) return 'person';
      if (/naechste|naechster|termin|faellig|wiedervorstellung/.test(h)) return 'nextDue';
      if (/^datum/.test(h)) return 'date';
      if (/untersuchung|^art|vorsorge/.test(h)) return 'type';
      if (/ergebnis|befund|resultat/.test(h)) return 'result';
      if (/hinweis|notiz|bemerkung|kommentar/.test(h)) return 'note';
      return null;
    }, ['person', 'date', 'type']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Person“, „Datum“ und „Untersuchung“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined) complete.add(sheetKind(t.name)!);
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.some((v) => v !== undefined && v !== null)) continue;
      const where = `Vorsorge, Zeile ${r + 1}`;
      const p = personFor(row[H.person], where);
      if (!p) continue;
      const date = cellDate(row[H.date]);
      if (!date) { warnings.push(`${where}: Datum „${text(row[H.date])}“ nicht erkannt – Zeile übersprungen.`); continue; }
      const typeText = text(row[H.type]);
      if (!typeText) { warnings.push(`${where}: keine Untersuchung angegeben – Zeile übersprungen.`); continue; }
      const { typeId, name } = matchCheckup(typeText);
      const nextDue = H.nextDue !== undefined && row[H.nextDue] !== undefined ? cellDate(row[H.nextDue]) : null;
      if (H.nextDue !== undefined && row[H.nextDue] !== undefined && !nextDue) warnings.push(`${where}: nächster Termin „${text(row[H.nextDue])}“ nicht erkannt.`);
      fresh.checkups.push({
        id: givenId(t, start, H, row, idFor('c', `${norm(p.name)}|${date}|${typeId}|${norm(name ?? '')}`)),
        personId: p.id, date, typeId, name, result: text(row[H.result]) || undefined, nextDue: nextDue ?? undefined, note: text(row[H.note]) || undefined,
      } as Draft<Checkup>);
    }
  }

  // ---- Medikamente ----
  for (const t of byKind('medications')) {
    sheets.push('medications');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^person|^name$/.test(h)) return 'person';
      if (/medikament|wirkstoff|praeparat|arznei/.test(h)) return 'name';
      if (/dosis|dosierung|einnahme/.test(h)) return 'dose';
      if (/^grund|wofuer|anlass|indikation|gegen/.test(h)) return 'reason';
      if (/^(seit|von|beginn|start)/.test(h)) return 'start';
      if (/^(bis|ende|abgesetzt)/.test(h)) return 'end';
      if (/hinweis|notiz|bemerkung|kommentar/.test(h)) return 'note';
      return null;
    }, ['person', 'name']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Person“ und „Medikament“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined) complete.add(sheetKind(t.name)!);
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.some((v) => v !== undefined && v !== null)) continue;
      const where = `Medikamente, Zeile ${r + 1}`;
      const p = personFor(row[H.person], where);
      const name = text(row[H.name]);
      if (!p || !name) { if (p) warnings.push(`${where}: kein Medikament angegeben – Zeile übersprungen.`); continue; }
      const from = optDate(row[H.start], where, 'Beginn'), to = optDate(row[H.end], where, 'Ende');
      fresh.medications.push({
        id: givenId(t, start, H, row, idFor('m', `${norm(p.name)}|${norm(name)}|${from ?? ''}`)), personId: p.id, name, dose: text(row[H.dose]) || undefined,
        reason: text(row[H.reason]) || undefined, start: from, end: to, note: text(row[H.note]) || undefined,
      } as Draft<Medication>);
    }
  }

  // ---- Diagnosen & Allergien ----
  for (const t of byKind('conditions')) {
    sheets.push('conditions');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^person|^name$/.test(h)) return 'person';
      if (/^(art|typ)\b/.test(h)) return 'kind';
      if (/diagnose|erkrankung|allergie|bezeichnung/.test(h)) return 'name';
      if (/reaktion/.test(h)) return 'reaction';
      if (/^(seit|von|beginn)/.test(h)) return 'since';
      if (/^(bis|ende|ausgeheilt)/.test(h)) return 'until';
      if (/hinweis|notiz|bemerkung|kommentar/.test(h)) return 'note';
      return null;
    }, ['person', 'name']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Person“ und „Diagnose“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined) complete.add(sheetKind(t.name)!);
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.some((v) => v !== undefined && v !== null)) continue;
      const where = `Diagnosen, Zeile ${r + 1}`;
      const p = personFor(row[H.person], where);
      const name = text(row[H.name]);
      if (!p || !name) { if (p) warnings.push(`${where}: keine Bezeichnung angegeben – Zeile übersprungen.`); continue; }
      const kindText = norm(text(row[H.kind]));
      const kind = /allerg|unvertraeg/.test(kindText) || /allergie|unvertraeglichkeit/.test(norm(name)) ? 'allergie' : 'diagnose';
      fresh.conditions.push({
        id: givenId(t, start, H, row, idFor('d', `${norm(p.name)}|${kind}|${norm(name)}`)), personId: p.id, kind, name,
        since: optDate(row[H.since], where, 'Seit'), until: optDate(row[H.until], where, 'Bis'),
        reaction: text(row[H.reaction]) || undefined, note: text(row[H.note]) || undefined,
      } as Draft<Condition>);
    }
  }

  // ---- Arztbesuche ----
  for (const t of byKind('visits')) {
    sheets.push('visits');
    const found = findHeader(t.rows, (h) => {
      if (/^id\b/.test(h)) return 'id';
      if (/^person|^name$/.test(h)) return 'person';
      if (/naechste|naechster|wiedervorstellung/.test(h)) return 'nextDate';
      if (/^datum/.test(h)) return 'date';
      if (/fach/.test(h)) return 'specialty';
      if (/arzt|aerztin|praxis|klinik/.test(h)) return 'doctor';
      if (/anlass|grund/.test(h)) return 'reason';
      if (/ergebnis|befund|diagnose/.test(h)) return 'result';
      if (/hinweis|notiz|bemerkung|kommentar/.test(h)) return 'note';
      return null;
    }, ['person', 'date']);
    if (!found) { warnings.push(`Blatt „${t.name}“: Spalten „Person“ und „Datum“ nicht gefunden.`); continue; }
    const { header: H, start } = found;
    if (H.id !== undefined) complete.add(sheetKind(t.name)!);
    for (let r = start; r < t.rows.length; r++) {
      const row = t.rows[r];
      if (!row.some((v) => v !== undefined && v !== null)) continue;
      const where = `Arztbesuche, Zeile ${r + 1}`;
      const p = personFor(row[H.person], where);
      if (!p) continue;
      const date = cellDate(row[H.date]);
      if (!date) { warnings.push(`${where}: Datum „${text(row[H.date])}“ nicht erkannt – Zeile übersprungen.`); continue; }
      const doctor = text(row[H.doctor]) || undefined;
      fresh.visits.push({
        id: givenId(t, start, H, row, idFor('a', `${norm(p.name)}|${date}|${norm(doctor ?? '')}`)), personId: p.id, date, doctor,
        specialty: text(row[H.specialty]) || undefined, reason: text(row[H.reason]) || undefined, result: text(row[H.result]) || undefined,
        nextDate: optDate(row[H.nextDate], where, 'Nächster Termin'), note: text(row[H.note]) || undefined,
      } as Draft<Visit>);
    }
  }

  // ---- Mit vorhandenen Daten vergleichen ----
  const nameOf = nameLookup(current);
  for (const p of touched.values()) {
    const existing = current.persons.find((x) => x.id === p.id && !x.deleted);
    if (!existing) { upserts.persons.push(p); stats.persons.added++; }
    else if (content(existing) !== content(p)) { upserts.persons.push(p); stats.persons.updated++; }
    else stats.persons.unchanged++;
  }
  for (const c of COLLECTIONS.filter((x) => x !== 'persons')) {
    if (!sheets.includes(c)) continue;
    const existing = new Map((current[c] as Rec[]).map((r) => [r.id, r]));
    const seen = new Set<string>();
    for (const rec of fresh[c]) {
      seen.add(rec.id);
      const old = existing.get(rec.id);
      if (!old || old.deleted) { upserts[c].push(rec as Rec); stats[c].added++; }
      else if (content(old) !== content(rec) && !sameRow(c, old, fileRows.get(rec.id), nameOf)) { upserts[c].push(rec as Rec); stats[c].updated++; }
      else stats[c].unchanged++;
    }
    for (const r of current[c] as Rec[]) {
      if (!r.deleted && (isImported(r.id) || complete.has(c)) && !seen.has(r.id)) { removals[c].push(r.id); stats[c].removed++; }
    }
  }
  return { upserts, removals, stats, sheets, warnings, personNames: [...new Set([...touched.values()].map((p) => p.name))] };
}

/** Zelle als Vergleichstext: Zahlen ohne Rundungsrauschen, Datum als Excel-Seriennummer. */
function cellKey(v: CellValue | XCell | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(Math.round(v * 1e9) / 1e9);
  if (typeof v === 'boolean') return v ? 'ja' : 'nein';
  if (typeof v === 'string') return v.trim();
  if ('date' in v) return String(excelSerial(v.date) ?? v.date);
  if ('formula' in v) return '=' + v.formula;
  return String(Math.round(v.money * 100) / 100);
}

/** Sieht die Zeile in der Datei genau so aus, wie die App diesen Eintrag schreiben würde? Dann wurde sie in Excel nicht geändert. */
function sameRow(c: Collection, old: Rec, cells: Map<string, string> | undefined, nameOf: (id?: string) => string | undefined): boolean {
  const def = ROWS[c as keyof typeof ROWS];
  if (!cells || !def) return false;
  const expected = def.row(old, nameOf);
  return def.header.every((h, i) => (cells.get(norm(h)) ?? '') === cellKey(expected[i]));
}

/** Datensätze, die seit `since` in der App geändert, angelegt oder gelöscht wurden und die der Import überschreiben oder entfernen würde. */
export function overwrittenSince(plan: ImportPlan, current: HealthData, since: number): string[] {
  const out: string[] = [];
  const nameOf = nameLookup(current);
  const SHEET: Record<Collection, string> = {
    persons: 'Person', vaccinations: 'Impfung', measurements: 'Wert', checkups: 'Vorsorge', medications: 'Medikament', conditions: 'Diagnose', visits: 'Arztbesuch', documents: 'Dokument',
  };
  const label = (c: Collection, r: Rec): string => {
    if (c === 'persons') return `Person ${(r as Person).name}`;
    const def = ROWS[c as keyof typeof ROWS];
    const cells = def ? def.row(r, nameOf) : [];
    const what = [cells[2], cells[1]].map((x) => (x && typeof x === 'object' && 'date' in x ? x.date.split('-').reverse().join('.') : x)).filter(Boolean).join(', ');
    return `${SHEET[c]}${what ? ` ${what}` : ''} (${nameOf((r as unknown as { personId?: string }).personId) ?? '?'})`;
  };
  for (const c of COLLECTIONS) {
    const list = current[c] as Rec[];
    for (const rec of plan.upserts[c]) {
      const old = list.find((r) => r.id === rec.id);
      if (old && old.updatedAt > since) out.push(old.deleted ? `${label(c, rec)} – in der App gelöscht, käme zurück` : `${label(c, old)} – in der App geändert`);
    }
    for (const id of plan.removals[c]) {
      const old = list.find((r) => r.id === id);
      if (old && old.updatedAt > since) out.push(`${label(c, old)} – in der App angelegt oder geändert, würde entfernt`);
    }
  }
  return out;
}

export const hasChanges = (plan: ImportPlan) =>
  Object.values(plan.upserts).some((l) => l.length) || Object.values(plan.removals).some((l) => l.length);

