// Übersicht zum Ausdrucken oder als PDF (über die Druckfunktion des iPhones: im Druckmenü „Teilen“ →
// „In Dateien sichern“). Kein Zusatzprogramm, nichts wird hochgeladen. Gleicher Aufbau in allen Apps:
// Kopf mit App, Titel, Stand und „vertraulich“, dann Blöcke, Tabellen und Kennzahlen – ausgelegt auf höchstens
// zwei DIN-A4-Seiten. Die Druck-Formatierung bringt dieser Baustein selbst mit.

type Kid = Node | string | null | undefined | false;

export function el(tag: string, attrs: Record<string, string> | null = null, ...kids: (Kid | Kid[])[]): HTMLElement {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}

export interface SheetMeta {
  /** z. B. „Versicherungen“ */
  app: string;
  title: string;
  subtitle?: string;
  /** Stand als Text, z. B. „18.12.2026“ */
  date: string;
}

export function sheet(meta: SheetMeta, ...kids: Kid[]): HTMLElement {
  ensureStyle();
  return el('div', { class: 'ps-doc' },
    el('div', { class: 'ps-head' },
      el('div', null, el('div', { class: 'ps-app' }, meta.app), el('div', { class: 'ps-title' }, meta.title), meta.subtitle ? el('div', { class: 'ps-sub' }, meta.subtitle) : null),
      el('div', { class: 'ps-meta' }, `Stand ${meta.date}`, el('br'), 'Vertraulich – nicht per E-Mail versenden')),
    ...kids);
}

/** Abschnitt mit Überschrift; wird nicht über einen Seitenumbruch zerrissen. */
export const block = (title: string, ...kids: (Kid | Kid[])[]) => el('section', { class: 'ps-block' }, el('h3', null, title), ...kids);

/** Kennzahlen nebeneinander. */
export function facts(items: [string, string, ('good' | 'bad' | '')?][]): HTMLElement {
  return el('div', { class: 'ps-facts' }, ...items.map(([label, value, tone]) =>
    el('div', { class: `ps-fact ${tone ?? ''}` }, el('div', { class: 'ps-fact-value' }, value), el('div', { class: 'ps-fact-label' }, label))));
}

/** Tabelle; `num` = Spalten, die rechtsbündig stehen (Beträge). */
export function table(head: string[], rows: Kid[][], num: number[] = []): HTMLElement {
  const cls = (i: number) => (num.includes(i) ? { class: 'num' } : null);
  return el('table', { class: 'ps-table' },
    el('thead', null, el('tr', null, ...head.map((x, i) => el('th', cls(i), x)))),
    el('tbody', null, ...rows.map((r) => el('tr', null, ...r.map((c, i) => el('td', cls(i), c))))));
}

/** Bezeichnung – Wert, zweispaltig. */
export const pairs = (items: [string, Kid][]) =>
  el('dl', { class: 'ps-pairs' }, ...items.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false).flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)]));

export const note = (text: string) => el('p', { class: 'ps-note' }, text);
export const columns = (...kids: Kid[]) => el('div', { class: 'ps-cols' }, ...kids);

/** Höchstens `max` Einträge; der Rest als Hinweis „… und n weitere“. */
export function capped<T>(list: T[], max: number): { shown: T[]; more: number } {
  return list.length <= max ? { shown: list, more: 0 } : { shown: list.slice(0, max - 1), more: list.length - max + 1 };
}

/** Verkleinerte Vorschau der Seite(n) in der App. */
export function preview(doc: HTMLElement): HTMLElement {
  ensureStyle();
  return el('div', { class: 'ps-preview', 'aria-label': 'Vorschau' }, doc);
}

/** Öffnet den Druckdialog nur mit diesem Dokument. `onOpen`/`onClose`: z. B. damit die App sich währenddessen nicht sperrt. */
export function printSheet(doc: HTMLElement, hooks: { onOpen?: () => void; onClose?: () => void } = {}) {
  ensureStyle();
  document.querySelectorAll('.ps-root').forEach((e) => e.remove());
  const root = el('div', { class: 'ps-root' }, doc.cloneNode(true));
  document.body.append(root);
  document.body.classList.add('ps-printing');
  let done = false;
  const cleanup = () => { if (done) return; done = true; document.body.classList.remove('ps-printing'); root.remove(); hooks.onClose?.(); };
  window.addEventListener('afterprint', cleanup, { once: true });
  hooks.onOpen?.();
  window.print();
  // Manche Browser melden „afterprint“ nicht – dann nach einer Weile aufräumen
  setTimeout(cleanup, 60_000);
}

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById('ps-style')) return;
  const s = document.createElement('style');
  s.id = 'ps-style';
  s.textContent = CSS;
  document.head.append(s);
}

const CSS = `
.ps-doc { background: #fff; color: #111; font: 10.5px/1.35 -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; padding: 14px; border-radius: 10px; }
.ps-doc * { color: inherit; }
.ps-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; border-bottom: 2px solid #111; padding-bottom: 6px; margin-bottom: 8px; }
.ps-app { font-size: 9px; text-transform: uppercase; letter-spacing: .06em; color: #555; }
.ps-title { font-size: 17px; font-weight: 700; }
.ps-sub { font-size: 10px; color: #444; }
.ps-meta { font-size: 9px; color: #555; text-align: right; white-space: nowrap; }
.ps-block { break-inside: avoid; margin: 0 0 8px; }
.ps-block h3 { font-size: 11.5px; margin: 0 0 3px; padding-bottom: 2px; border-bottom: 1px solid #bbb; }
.ps-facts { display: flex; gap: 6px; margin: 0 0 8px; }
.ps-fact { flex: 1; border: 1px solid #ccc; border-radius: 6px; padding: 4px 6px; break-inside: avoid; }
.ps-fact.good { border-color: #2e7d32; } .ps-fact.bad { border-color: #c62828; }
.ps-fact-value { font-size: 13px; font-weight: 700; }
.ps-fact.good .ps-fact-value { color: #1b5e20; } .ps-fact.bad .ps-fact-value { color: #b71c1c; }
.ps-fact-label { font-size: 9px; color: #555; }
.ps-table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
.ps-table th { text-align: left; font-weight: 600; border-bottom: 1px solid #888; padding: 2px 4px; color: #333; }
.ps-table td { border-bottom: 0.5px solid #ddd; padding: 2px 4px; vertical-align: top; }
.ps-table tr { break-inside: avoid; }
.ps-table .num { text-align: right; white-space: nowrap; }
/* Tabelle mit breiter Namensspalte: Name bekommt gut die Hälfte, der Betrag darf umbrechen */
.ps-table.ps-label-wide td:first-child, .ps-table.ps-label-wide th:first-child { width: 52%; }
.ps-table.ps-label-wide .num { white-space: normal; }
.ps-pairs { display: grid; grid-template-columns: max-content 1fr; gap: 1px 10px; margin: 0; }
.ps-pairs dt { color: #555; } .ps-pairs dd { margin: 0; white-space: pre-line; }
.ps-nowrap { white-space: nowrap; }
.ps-note { font-size: 9px; color: #555; margin: 2px 0 0; }
.ps-legend { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 9px; color: #333; margin-top: 3px; }
.ps-legend i { display: inline-block; width: 10px; height: 8px; margin-right: 4px; border-radius: 2px; }
.ps-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
.ps-good { color: #1b5e20; font-weight: 600; } .ps-bad { color: #b71c1c; font-weight: 600; }
.ps-root { display: none; }
.ps-preview { overflow: hidden; border-radius: 10px; border: 0.5px solid rgba(128,128,128,.4); background: #fff; }
.ps-preview .ps-doc { width: 186mm; zoom: .47; padding: 24px; }
@media print {
  @page { size: A4; margin: 12mm; }
  body.ps-printing > *:not(.ps-root) { display: none !important; }
  html:has(body.ps-printing), html:has(body.ps-printing) #app { background: #fff !important; }
  body.ps-printing { background: #fff !important; height: auto !important; overflow: visible !important; }
  body.ps-printing .ps-root { display: block; }
  .ps-root .ps-doc { padding: 0; border-radius: 0; }
  .ps-doc { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;
