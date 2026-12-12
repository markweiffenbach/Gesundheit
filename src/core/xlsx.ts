// Minimaler .xlsx-Leser (übernommen aus der Renten-App, web/src/core/xlsx.ts): ZIP (über DecompressionStream),
// einfacher XML-Baum und ein schneller Leser für Tabellenblätter. Alles läuft rein lokal – kein Netzwerk.

export class XLSXError extends Error {}

const utf8 = new TextDecoder('utf-8');

// ---------- ZIP ----------

interface ZipEntry { name: string; method: number; compressedSize: number; size: number; offset: number }

export class ZipArchive {
  private entries = new Map<string, ZipEntry>();
  private lower = new Map<string, ZipEntry>();

  constructor(private bytes: Uint8Array) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new XLSXError('Die Datei ist keine gültige Excel-Datei (.xlsx).');
    let count = view.getUint16(eocd + 10, true);
    let cdOffset = view.getUint32(eocd + 16, true);
    // ZIP64
    if (cdOffset === 0xffffffff || count === 0xffff) {
      const loc = eocd - 20;
      if (loc >= 0 && view.getUint32(loc, true) === 0x07064b50) {
        const z64 = Number(view.getBigUint64(loc + 8, true));
        count = Number(view.getBigUint64(z64 + 32, true));
        cdOffset = Number(view.getBigUint64(z64 + 48, true));
      }
    }
    let p = cdOffset;
    for (let n = 0; n < count; n++) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      const method = view.getUint16(p + 10, true);
      let compressedSize = view.getUint32(p + 20, true);
      let size = view.getUint32(p + 24, true);
      const nameLength = view.getUint16(p + 28, true);
      const extraLength = view.getUint16(p + 30, true);
      const commentLength = view.getUint16(p + 32, true);
      let offset = view.getUint32(p + 42, true);
      const name = utf8.decode(bytes.subarray(p + 46, p + 46 + nameLength));
      // ZIP64-Zusatzfeld
      let e = p + 46 + nameLength;
      const extraEnd = e + extraLength;
      while (e + 4 <= extraEnd) {
        const id = view.getUint16(e, true), len = view.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (size === 0xffffffff) { size = Number(view.getBigUint64(q, true)); q += 8; }
          if (compressedSize === 0xffffffff) { compressedSize = Number(view.getBigUint64(q, true)); q += 8; }
          if (offset === 0xffffffff) { offset = Number(view.getBigUint64(q, true)); }
        }
        e += 4 + len;
      }
      const entry = { name, method, compressedSize, size, offset };
      this.entries.set(name, entry);
      this.lower.set(name.toLowerCase(), entry);
      p += 46 + nameLength + extraLength + commentLength;
    }
  }

  has(path: string): boolean { return this.find(path) !== undefined; }

  private find(path: string): ZipEntry | undefined {
    return this.entries.get(path) ?? this.lower.get(path.toLowerCase());
  }

  async read(path: string): Promise<Uint8Array | null> {
    const entry = this.find(path);
    if (!entry) return null;
    const view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    const local = entry.offset;
    if (view.getUint32(local, true) !== 0x04034b50) throw new XLSXError('Beschädigte Excel-Datei.');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = this.bytes.subarray(start, start + entry.compressedSize);
    if (entry.method === 0) return data;
    if (entry.method !== 8) throw new XLSXError('Unbekannte Komprimierung in der Excel-Datei.');
    return inflate(data, entry.size);
  }
}

async function inflate(data: Uint8Array, size: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const out = new Uint8Array(size);
  let pos = 0;
  const chunks: Uint8Array[] = [];
  let overflow = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!overflow && pos + value.length <= out.length) {
      out.set(value, pos);
    } else {
      if (!overflow) { chunks.push(out.subarray(0, pos)); overflow = true; }
      chunks.push(value);
    }
    pos += value.length;
  }
  if (!overflow) return pos === out.length ? out : out.subarray(0, pos);
  const merged = new Uint8Array(pos);
  let o = 0;
  for (const c of chunks) { merged.set(c, o); o += c.length; }
  return merged;
}

// ---------- XML-Baum ----------

export class XNode {
  children: XNode[] = [];
  text = '';
  constructor(public name: string, public attributes: Record<string, string>) {}

  attr(local: string): string | undefined {
    const direct = this.attributes[local];
    if (direct !== undefined) return direct;
    for (const key in this.attributes) if (key.endsWith(':' + local)) return this.attributes[key];
    return undefined;
  }
  child(name: string): XNode | undefined { return this.children.find((c) => c.name === name); }
  all(name: string): XNode[] { return this.children.filter((c) => c.name === name); }
  descendants(name: string, excluding?: Set<string>): XNode[] {
    const out: XNode[] = [];
    const walk = (node: XNode) => {
      for (const c of node.children) {
        if (excluding && excluding.has(c.name)) continue;
        if (c.name === name) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
}

export function decodeEntities(text: string): string {
  if (text.indexOf('&') < 0) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g, (m, e: string) => {
    switch (e) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos': return "'";
    }
    const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    try { return String.fromCodePoint(code); } catch { return m; }
  });
}

function localName(name: string): string {
  const i = name.indexOf(':');
  return i >= 0 ? name.slice(i + 1) : name;
}

/** Baut aus XML-Text einen Baum mit lokalen Elementnamen. */
export function parseXML(input: Uint8Array | string): XNode {
  const xml = typeof input === 'string' ? input : utf8.decode(input);
  const root = new XNode('#root', {});
  const stack: XNode[] = [root];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    const textEnd = lt < 0 ? n : lt;
    if (textEnd > i) stack[stack.length - 1].text += decodeEntities(xml.slice(i, textEnd));
    if (lt < 0) break;
    i = lt;
    if (xml.startsWith('<?', i)) { i = xml.indexOf('?>', i) + 2; continue; }
    if (xml.startsWith('<!--', i)) { i = xml.indexOf('-->', i) + 3; continue; }
    if (xml.startsWith('<![CDATA[', i)) {
      const end = xml.indexOf(']]>', i);
      stack[stack.length - 1].text += xml.slice(i + 9, end);
      i = end + 3;
      continue;
    }
    if (xml.startsWith('<!', i)) { i = xml.indexOf('>', i) + 1; continue; }
    const gt = findTagEnd(xml, i);
    if (xml[i + 1] === '/') {
      if (stack.length > 1) stack.pop();
      i = gt + 1;
      continue;
    }
    const selfClosing = xml[gt - 1] === '/';
    const inner = xml.slice(i + 1, selfClosing ? gt - 1 : gt);
    const m = /^[^\s/>]+/.exec(inner);
    const name = m ? m[0] : '';
    const attributes: Record<string, string> = {};
    const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    const rest = inner.slice(name.length);
    while ((a = re.exec(rest))) attributes[a[1]] = decodeEntities(a[3] ?? a[4] ?? '');
    const node = new XNode(localName(name), attributes);
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
    i = gt + 1;
  }
  return root.children[0] ?? root;
}

function findTagEnd(xml: string, start: number): number {
  let quote = '';
  for (let i = start + 1; i < xml.length; i++) {
    const c = xml[i];
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '>') return i;
  }
  return xml.length - 1;
}

// ---------- Zelladressen ----------

export function parseAddress(address: string): { row: number; column: number } | null {
  let column = 0, row = 0, letters = 0, digits = 0;
  for (let i = 0; i < address.length; i++) {
    const c = address.charCodeAt(i);
    if (c >= 65 && c <= 90 || c >= 97 && c <= 122) {
      if (digits) return null;
      column = column * 26 + ((c & 0xdf) - 64);
      letters++;
    } else if (c >= 48 && c <= 57) {
      row = row * 10 + (c - 48);
      digits++;
    } else if (c === 36) {
      continue;
    } else return null;
  }
  if (!letters || !digits || row <= 0) return null;
  return { row, column };
}

export function columnLetters(column: number): string {
  let n = column, s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function a1(row: number, column: number): string { return columnLetters(column) + row; }

// ---------- Paket ----------

export class XLSXPackage {
  sheetNames: string[] = [];
  definedNameTexts: { name: string; text: string }[] = [];
  sharedStrings: string[] = [];
  private sheetPaths = new Map<string, string>();

  private constructor(private archive: ZipArchive) {}

  static async open(bytes: Uint8Array): Promise<XLSXPackage> {
    let archive: ZipArchive;
    try { archive = new ZipArchive(bytes); } catch { throw new XLSXError('Die Datei ist keine gültige Excel-Datei (.xlsx).'); }
    const pkg = new XLSXPackage(archive);
    const workbookData = await archive.read('xl/workbook.xml');
    if (!workbookData) throw new XLSXError('Die Datei ist keine gültige Excel-Datei (.xlsx).');
    const workbook = parseXML(workbookData);
    const rels = new Map<string, string>();
    const relsData = await archive.read('xl/_rels/workbook.xml.rels');
    if (relsData) {
      for (const rel of parseXML(relsData).descendants('Relationship')) {
        const id = rel.attr('Id'), target = rel.attr('Target');
        if (id && target) rels.set(id, normalizeTarget(target));
      }
    }
    workbook.descendants('sheet').forEach((sheet, index) => {
      const name = sheet.attr('name');
      if (name === undefined) return;
      pkg.sheetNames.push(name);
      const rid = sheet.attr('id');
      pkg.sheetPaths.set(name, (rid && rels.get(rid)) || `xl/worksheets/sheet${index + 1}.xml`);
    });
    for (const node of workbook.descendants('definedName')) {
      const name = node.attr('name');
      if (!name || node.attributes['localSheetId'] !== undefined || name.startsWith('_xlnm')) continue;
      pkg.definedNameTexts.push({ name, text: node.text });
    }
    const shared = await archive.read('xl/sharedStrings.xml');
    if (shared) {
      const root = parseXML(shared);
      const skip = new Set(['rPh']);
      for (const si of root.all('si')) pkg.sharedStrings.push(si.descendants('t', skip).map((t) => t.text).join(''));
    }
    return pkg;
  }

  async sheetData(name: string): Promise<Uint8Array> {
    const path = this.sheetPaths.get(name);
    if (!path) throw new XLSXError(`Das Tabellenblatt „${name}“ wurde nicht gefunden.`);
    const data = await this.archive.read(path);
    if (!data) throw new XLSXError(`In der Excel-Datei fehlt der Bestandteil ${path}.`);
    return data;
  }

  part(path: string): Promise<Uint8Array | null> { return this.archive.read(path); }

  /** Diagramme eines Blatts mit Ankerzelle (0-basiert), sortiert. */
  async charts(sheetName: string): Promise<{ path: string; row: number; column: number }[]> {
    const sheetPath = this.sheetPaths.get(sheetName);
    if (!sheetPath) return [];
    const result: { path: string; row: number; column: number }[] = [];
    for (const drawing of await this.relatedParts(sheetPath, '/drawing')) {
      const targets = new Map<string, string>();
      for (const r of await this.relatedParts(drawing.target, '/chart')) if (!targets.has(r.id)) targets.set(r.id, r.target);
      const placed: { path: string; row: number; column: number }[] = [];
      const data = await this.archive.read(drawing.target);
      if (data) {
        const root = parseXML(data);
        for (const anchor of root.children.filter((c) => c.name.endsWith('Anchor'))) {
          const id = anchor.descendants('chart')[0]?.attr('id');
          const path = id ? targets.get(id) : undefined;
          if (!path) continue;
          const from = anchor.child('from');
          const row = parseInt(from?.child('row')?.text ?? '', 10);
          const col = parseInt(from?.child('col')?.text ?? '', 10);
          placed.push({ path, row: isNaN(row) ? Infinity : row, column: isNaN(col) ? Infinity : col });
        }
      }
      placed.sort((a, b) => a.row - b.row || a.column - b.column);
      result.push(...placed);
      const known = new Set(placed.map((p) => p.path));
      [...targets.values()].filter((t) => !known.has(t)).sort()
        .forEach((t) => result.push({ path: t, row: Infinity, column: Infinity }));
    }
    return result;
  }

  private async relatedParts(path: string, typeSuffix: string): Promise<{ id: string; target: string }[]> {
    const slash = path.lastIndexOf('/');
    const dir = slash >= 0 ? path.slice(0, slash) : '';
    const file = path.slice(slash + 1);
    const data = await this.archive.read(`${dir}/_rels/${file}.rels`);
    if (!data) return [];
    return parseXML(data).descendants('Relationship').flatMap((rel) => {
      const type = rel.attr('Type'), target = rel.attr('Target');
      if (!type || !type.endsWith(typeSuffix) || !target) return [];
      return [{ id: rel.attr('Id') ?? target, target: resolveTarget(target, dir) }];
    });
  }
}

function resolveTarget(target: string, dir: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = dir.split('/').filter(Boolean);
  for (const c of target.split('/')) {
    if (c === '..') parts.pop();
    else if (c !== '.' && c !== '') parts.push(c);
  }
  return parts.join('/');
}

function normalizeTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  if (target.startsWith('xl/')) return target;
  return 'xl/' + target;
}

// ---------- Tabellenblatt (schneller Leser direkt auf den Bytes) ----------

export interface RawCell {
  row: number;
  column: number;
  style: number;
  type: string;
  value: string | null;
  inlineText: string | null;
  formula: string | null;
  /** 'normal' | 'shared' | 'array' */
  kind: string | null;
  si: string;
  ref: string;
}

export interface RawValidation { type: string; sqref: string; formula1: string | null; formula2: string | null; prompt: string }

const enum Tag { c, f, v, t, is, rPh, dataValidation, formula1, formula2, sqref, other }
const enum Cap { none, value, formula, inline, vf1, vf2, sqref }

function tagOf(b: Uint8Array, s: number, e: number): Tag {
  const len = e - s;
  switch (len) {
    case 1: {
      const c = b[s];
      if (c === 99) return Tag.c; if (c === 102) return Tag.f; if (c === 118) return Tag.v; if (c === 116) return Tag.t;
      return Tag.other;
    }
    case 2: return b[s] === 105 && b[s + 1] === 115 ? Tag.is : Tag.other;
    case 3: return eq(b, s, 'rPh') ? Tag.rPh : Tag.other;
    case 5: return eq(b, s, 'sqref') ? Tag.sqref : Tag.other;
    case 8: return eq(b, s, 'formula1') ? Tag.formula1 : eq(b, s, 'formula2') ? Tag.formula2 : Tag.other;
    case 14: return eq(b, s, 'dataValidation') ? Tag.dataValidation : Tag.other;
  }
  return Tag.other;
}

function eq(b: Uint8Array, s: number, text: string): boolean {
  for (let i = 0; i < text.length; i++) if (b[s + i] !== text.charCodeAt(i)) return false;
  return true;
}

function isSpace(c: number) { return c === 32 || c === 10 || c === 13 || c === 9; }

function decodeBytes(b: Uint8Array, s: number, e: number): string {
  let ascii = true;
  for (let i = s; i < e; i++) if (b[i] >= 0x80 || b[i] === 38) { ascii = false; break; }
  if (ascii && e - s < 64) {
    let out = '';
    for (let i = s; i < e; i++) out += String.fromCharCode(b[i]);
    return out;
  }
  return decodeEntities(utf8.decode(b.subarray(s, e)));
}

export function parseSheet(b: Uint8Array): { cells: RawCell[]; validations: RawValidation[] } {
  const cells: RawCell[] = [];
  const validations: RawValidation[] = [];
  const n = b.length;
  let i = 0;
  let current: RawCell | null = null;
  let cap = Cap.none as Cap;
  let capStart = 0;
  let pieces: string[] = [];
  let inInline = false, inPhonetic = false;
  let validation: RawValidation | null = null;

  const finish = (): string => {
    const text = pieces.length === 1 ? pieces[0] : pieces.join('');
    pieces = [];
    return text;
  };

  while (i < n) {
    let end = i;
    while (end < n && b[end] !== 60) end++;
    if (end >= n) break;
    const tagStart = end;
    if (cap !== Cap.none && tagStart > capStart) pieces.push(decodeBytes(b, capStart, tagStart));
    i = tagStart + 1;
    if (i >= n) break;
    const first = b[i];
    if (first === 63 || first === 33) {
      if (b[i + 1] === 91 && b[i + 2] === 67) { // CDATA
        let close = i + 8;
        while (close + 2 < n && !(b[close] === 93 && b[close + 1] === 93 && b[close + 2] === 62)) close++;
        if (cap !== Cap.none) pieces.push(utf8.decode(b.subarray(i + 8, close)));
        i = close + 3;
      } else if (b[i + 1] === 45) {
        let close = i + 3;
        while (close + 2 < n && !(b[close] === 45 && b[close + 1] === 45 && b[close + 2] === 62)) close++;
        i = close + 3;
      } else {
        while (i < n && b[i] !== 62) i++;
        i++;
      }
      capStart = i;
      continue;
    }
    const closing = first === 47;
    if (closing) i++;
    let nameStart = i;
    while (i < n && !isSpace(b[i]) && b[i] !== 62 && b[i] !== 47) {
      if (b[i] === 58) nameStart = i + 1;
      i++;
    }
    const tag = tagOf(b, nameStart, i);

    if (closing) {
      while (i < n && b[i] !== 62) i++;
      i++;
      switch (tag) {
        case Tag.c:
          if (current) cells.push(current);
          current = null; inInline = false;
          break;
        case Tag.f:
          if (cap === Cap.formula) {
            const text = finish();
            if (text && current) current.formula = text;
            cap = Cap.none;
          }
          break;
        case Tag.v:
          if (cap === Cap.value) { const t = finish(); if (current) current.value = t; cap = Cap.none; }
          break;
        case Tag.t:
          if (cap === Cap.inline) { const t = finish(); if (current) current.inlineText = (current.inlineText ?? '') + t; cap = Cap.none; }
          break;
        case Tag.rPh: inPhonetic = false; break;
        case Tag.formula1:
          if (cap === Cap.vf1) { const t = finish(); if (validation) validation.formula1 = stripTags(t); cap = Cap.none; }
          break;
        case Tag.formula2:
          if (cap === Cap.vf2) { const t = finish(); if (validation) validation.formula2 = stripTags(t); cap = Cap.none; }
          break;
        case Tag.sqref:
          if (cap === Cap.sqref) { const t = finish(); if (validation) validation.sqref = t; cap = Cap.none; }
          break;
        case Tag.dataValidation:
          if (validation) validations.push(validation);
          validation = null;
          break;
        case Tag.is: inInline = false; break;
      }
      capStart = i;
      continue;
    }

    // Attribute
    const attrs: Record<string, string> = {};
    let selfClosing = false;
    while (i < n) {
      const c = b[i];
      if (c === 62) { i++; break; }
      if (c === 47 && b[i + 1] === 62) { selfClosing = true; i += 2; break; }
      if (isSpace(c) || tag === Tag.other) { i++; continue; }
      let keyStart = i;
      while (i < n && b[i] !== 61 && !isSpace(b[i]) && b[i] !== 62) { if (b[i] === 58) keyStart = i + 1; i++; }
      const key = decodeBytes(b, keyStart, i);
      while (i < n && b[i] !== 34 && b[i] !== 39 && b[i] !== 62) i++;
      if (i >= n || b[i] === 62) continue;
      const quote = b[i];
      i++;
      const vs = i;
      while (i < n && b[i] !== quote) i++;
      attrs[key] = decodeBytes(b, vs, i);
      i++;
    }

    const startCapture = (kind: Cap) => { cap = kind; capStart = i; pieces = []; };

    switch (tag) {
      case Tag.c: {
        const addr = attrs['r'] ? parseAddress(attrs['r']) : null;
        if (addr) {
          current = { row: addr.row, column: addr.column, style: parseInt(attrs['s'] ?? '0', 10) || 0, type: attrs['t'] ?? 'n',
            value: null, inlineText: null, formula: null, kind: null, si: '', ref: '' };
          if (selfClosing) { cells.push(current); current = null; }
        } else current = null;
        break;
      }
      case Tag.f:
        if (!current) break;
        switch (attrs['t']) {
          case 'shared': current.kind = 'shared'; current.si = attrs['si'] ?? ''; current.ref = attrs['ref'] ?? ''; break;
          case 'array': current.kind = 'array'; current.ref = attrs['ref'] ?? ''; break;
          case 'dataTable': current.kind = null; break;
          default: current.kind = 'normal';
        }
        if (!selfClosing && attrs['t'] !== 'dataTable') startCapture(Cap.formula);
        break;
      case Tag.v:
        if (current && !selfClosing) startCapture(Cap.value);
        break;
      case Tag.is:
        if (current) { inInline = !selfClosing; current.inlineText = ''; }
        break;
      case Tag.t:
        if (inInline && !inPhonetic && !selfClosing) startCapture(Cap.inline);
        break;
      case Tag.rPh: inPhonetic = !selfClosing; break;
      case Tag.dataValidation: {
        const rule: RawValidation = { type: attrs['type'] ?? '', sqref: attrs['sqref'] ?? '', formula1: null, formula2: null, prompt: attrs['prompt'] ?? '' };
        if (selfClosing) validations.push(rule); else validation = rule;
        break;
      }
      case Tag.formula1: if (validation && !selfClosing) startCapture(Cap.vf1); break;
      case Tag.formula2: if (validation && !selfClosing) startCapture(Cap.vf2); break;
      case Tag.sqref: if (validation && !selfClosing) startCapture(Cap.sqref); break;
    }
    capStart = i;
  }
  return { cells, validations };
}

function stripTags(text: string): string { return text; }
