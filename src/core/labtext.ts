// Erkennt Laborwerte in eingefügtem Text – etwa aus „Live Text“ (Foto vom Befund → Text kopieren).
// Die Texterkennung des iPhones läuft auf dem Gerät; hier wird nur der eingefügte Text ausgewertet.
// Ergebnis ist ein Vorschlag, den man vor dem Speichern prüft und korrigiert.
import { ANALYTES, Analyte, findUnit, normUnit, unitsOf } from './analytes';
import { ISODate, parseDateDE, todayISO } from './dates';

export interface ParsedValue {
  analyteId: string;
  line: string;
  value?: number;
  qualifier?: '<' | '>';
  text?: string;
  unit?: string;
  refLow?: number;
  refHigh?: number;
}

export interface ParseResult { date: ISODate | null; values: ParsedValue[]; unmatched: string[] }

interface AliasEntry { alias: string; norm: string; analyte: Analyte }
const ALIASES: AliasEntry[] = ANALYTES.filter((a) => !a.vital).flatMap((a) => [a.name, ...a.aliases].map((alias) => ({ alias, norm: normName(alias), analyte: a })))
  .sort((x, y) => y.norm.length - x.norm.length);

function normName(s: string): string {
  return s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[γ]/g, 'g').replace(/\s+/g, ' ').trim();
}

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const toNum = (s: string) => Number(s.replace(',', '.'));

/** Findet das längste passende Analyt-Kürzel am Zeilenanfang. */
function matchAnalyte(line: string): { analyte: Analyte; rest: string } | null {
  const n = normName(line);
  for (const e of ALIASES) {
    if (!n.startsWith(e.norm)) continue;
    const next = n.charAt(e.norm.length);
    // Wortgrenze: Ende, Leerzeichen, Doppelpunkt, Klammer, Ziffer nur wenn Alias auf Buchstaben endet und Kürzel lang genug
    if (next && /[a-z]/.test(next)) continue;
    if (next && /\d/.test(next) && /[a-z]$/.test(e.norm) && e.norm.length <= 3) continue;
    // Rest der Originalzeile ab gleicher Position (Normalisierung kann Länge ändern → über Zeichen zählen)
    const rest = sliceAfter(line, e.norm.length);
    return { analyte: e.analyte, rest };
  }
  return null;
}

/** Schneidet die Originalzeile hinter so vielen normalisierten Zeichen ab. */
function sliceAfter(line: string, normLen: number): string {
  let count = 0, i = 0;
  const src = line.replace(/\s+/g, ' ').trim();
  while (i < src.length && count < normLen) {
    count += normName(src.charAt(i)).length || (src.charAt(i) === ' ' ? 1 : 0);
    i++;
  }
  return src.slice(i);
}

export function parseLabText(text: string, today = todayISO()): ParseResult {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\t/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const values: ParsedValue[] = [];
  const unmatched: string[] = [];
  let date: ISODate | null = null;
  for (const l of lines) {
    if (!date) {
      for (const m of l.matchAll(/\b(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2}))\b/g)) {
        const d = parseDateDE(m[1], today);
        if (d && d <= today && d >= '1990-01-01') { date = d; break; }
      }
    }
  }
  const seen = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hit = matchAnalyte(line);
    if (!hit) { if (/\d/.test(line) && /[a-zA-Z]/.test(line)) unmatched.push(line); continue; }
    let rest = hit.rest;
    // Wert steht manchmal in der nächsten Zeile (Spaltenlayout)
    if (!new RegExp(NUM).test(stripLead(rest)) && i + 1 < lines.length && !matchAnalyte(lines[i + 1]) && /^[<>≤≥]?\s*\d/.test(lines[i + 1])) {
      rest = rest + ' ' + lines[i + 1];
      i++;
    }
    const parsed = parseRest(hit.analyte, stripLead(rest));
    if (!parsed) { unmatched.push(line); continue; }
    if (seen.has(hit.analyte.id)) continue;
    seen.add(hit.analyte.id);
    values.push({ analyteId: hit.analyte.id, line, ...parsed });
  }
  return { date, values, unmatched };
}

/** Entfernt führende Trennzeichen und Klammerzusätze („(IFCC)“, „(CKD-EPI)“). */
function stripLead(rest: string): string {
  let r = rest.trim();
  for (;;) {
    const before = r;
    r = r.replace(/^[:=\-–.,;*]+\s*/, '').replace(/^\([^)]*\)\s*/, '').replace(/^(i\.\s?S\.|im Serum|i\.\s?P\.|im Plasma|EDTA|Serum|Plasma|basal|quant\.?|gesamt)\s*/i, '');
    if (r === before) return r;
  }
}

function parseRest(a: Analyte, rest: string): Omit<ParsedValue, 'analyteId' | 'line'> | null {
  const m = new RegExp(String.raw`^([<>≤≥])?\s*(${NUM})`).exec(rest);
  if (!m) {
    const t = /^(negativ|positiv|nicht nachweisbar|nachweisbar|normal)\b/i.exec(rest);
    return t ? { text: t[1] } : null;
  }
  const qualifier = m[1] === '<' || m[1] === '≤' ? '<' as const : m[1] === '>' || m[1] === '≥' ? '>' as const : undefined;
  const value = toNum(m[2]);
  let after = rest.slice(m[0].length).trim();
  // Markierungen wie „H“, „L“, „+“, „*“, „↑“ überspringen
  after = after.replace(/^(\*+|[+-]{1,2}|[HhLlNn](?=\s|$)|[↑↓])\s*/, '');
  // Einheit: längste bekannte Einheit am Anfang
  let unit: string | undefined;
  const candidates = unitsOf(a).flatMap((u) => [u.unit, ...(u.aliases ?? [])]).sort((x, y) => y.length - x.length);
  const afterNorm = normUnit(after);
  for (const c of candidates) {
    const cn = normUnit(c);
    if (afterNorm.startsWith(cn)) {
      unit = findUnit(a, c)!.unit;
      after = consumeNormalized(after, cn.length);
      break;
    }
  }
  if (!unit) {
    const u = /^([a-zA-Zµμ%/][^\s\d]*)/.exec(after);
    if (u && !/^(bis|unter|über|ref)/i.test(u[1])) { unit = u[1]; after = after.slice(u[1].length); }
  }
  after = after.replace(/^(\*+|[HhLl](?=\s|$)|[↑↓+])\s*/, '').trim();
  if (!unit) {
    // Einheit steht manchmal hinter dem Referenzbereich
    const n = normUnit(after);
    const c = candidates.find((x) => { const cn = normUnit(x); return cn.length > 1 && n.includes(cn); });
    if (c) unit = findUnit(a, c)!.unit;
  }
  // Referenzbereich
  let refLow: number | undefined, refHigh: number | undefined;
  const range = new RegExp(String.raw`(${NUM})\s*(?:-|–|—|bis)\s*(${NUM})`).exec(after);
  if (range) { refLow = toNum(range[1]); refHigh = toNum(range[2]); }
  else {
    const hi = new RegExp(String.raw`(?:<|≤|unter|bis)\s*(${NUM})`, 'i').exec(after);
    const lo = new RegExp(String.raw`(?:>|≥|über)\s*(${NUM})`, 'i').exec(after);
    if (hi) refHigh = toNum(hi[1]);
    else if (lo) refLow = toNum(lo[1]);
  }
  // Unplausible Bereiche verwerfen
  if (refLow !== undefined && refHigh !== undefined && refLow > refHigh) { refLow = undefined; refHigh = undefined; }
  return { value, qualifier, unit, refLow, refHigh };
}

function consumeNormalized(s: string, normLen: number): string {
  let i = 0;
  while (i <= s.length && normUnit(s.slice(0, i)).length < normLen) i++;
  return s.slice(i);
}

/** Eingabe eines Werts: „4,2“, „<0,5“, „negativ“. */
export function parseValueText(s: string): { value?: number; qualifier?: '<' | '>'; text?: string } | null {
  const t = s.trim();
  if (!t) return null;
  const m = new RegExp(String.raw`^([<>≤≥])?\s*(\d+(?:[.,]\d+)?)$`).exec(t);
  if (m) return { value: toNum(m[2]), qualifier: m[1] === '<' || m[1] === '≤' ? '<' : m[1] === '>' || m[1] === '≥' ? '>' : undefined };
  return { text: t };
}

/** Referenzbereich: „13,5 – 17,5“, „< 200“, „> 40“, „bis 5“. */
export function parseRefText(s: string): { refLow?: number; refHigh?: number } | null {
  const t = s.trim();
  if (!t) return {};
  let m = new RegExp(String.raw`^(${NUM})\s*(?:-|–|—|bis)\s*(${NUM})$`).exec(t);
  if (m) { const lo = toNum(m[1]), hi = toNum(m[2]); return lo <= hi ? { refLow: lo, refHigh: hi } : null; }
  m = new RegExp(String.raw`^(?:<|≤|unter|bis)\s*(${NUM})$`, 'i').exec(t);
  if (m) return { refHigh: toNum(m[1]) };
  m = new RegExp(String.raw`^(?:>|≥|über)\s*(${NUM})$`, 'i').exec(t);
  if (m) return { refLow: toNum(m[1]) };
  return null;
}

export function refText(m: { refLow?: number; refHigh?: number }): string {
  const f = (n: number) => String(n).replace('.', ',');
  if (m.refLow !== undefined && m.refHigh !== undefined) return `${f(m.refLow)} – ${f(m.refHigh)}`;
  if (m.refHigh !== undefined) return `< ${f(m.refHigh)}`;
  if (m.refLow !== undefined) return `> ${f(m.refLow)}`;
  return '';
}
