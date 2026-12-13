// Gemeinsame Bausteine der Seiten: Navigation, Listen, Status-Abzeichen, Personenwahl, Formularfelder.
import type { Level } from '../core/analytes';
import { ISODate, formatDE, isValidISO, todayISO } from '../core/dates';
import type { Person } from '../core/model';
import type { VaxLevel } from '../core/vaccines';
import { h, icon } from './dom';
import { store } from './store';

export interface Page { id: string; title: string; render: () => HTMLElement; large?: boolean; toolbar?: () => HTMLElement[] }

let pushFn: (p: Page) => void = () => {};
let popFn: () => void = () => {};
let refreshFn: () => void = () => {};
export function setNavigator(push: (p: Page) => void, pop: () => void, refresh: () => void) { pushFn = push; popFn = pop; refreshFn = refresh; }
export const navigate = (p: Page) => pushFn(p);
export const back = () => popFn();
export const refresh = () => refreshFn();

export const today = (): ISODate => todayISO();

type Kid = Node | string | null | false | undefined;
export function section(title: string | null, ...children: Kid[]): HTMLElement {
  return h('section', { class: 'group' }, title ? h('h3', { class: 'group-title' }, title) : null, h('div', { class: 'group-body' }, ...children));
}
export function card(...children: Kid[]): HTMLElement { return h('div', { class: 'card' }, ...children); }
export function row(label: string, value: string | Node, cls = ''): HTMLElement {
  return h('div', { class: 'row ' + cls }, h('span', { class: 'row-label' }, label), typeof value === 'string' ? h('span', { class: 'row-value' }, value) : value);
}
export function navRow(content: Kid[], onclick: () => void, cls = ''): HTMLElement {
  return h('button', { class: 'nav-row ' + cls, onclick }, ...content, icon('back', 'icon chevron'));
}
export function empty(text: string, ...extra: Kid[]): HTMLElement {
  return h('div', { class: 'empty' }, h('p', null, text), ...extra);
}
export function toolButton(name: string, label: string, onclick: () => void): HTMLElement {
  return h('button', { class: 'icon-button', 'aria-label': label, title: label, onclick }, icon(name));
}

// ---------- Status ----------

type AnyLevel = VaxLevel | Level;
const BADGE: Record<AnyLevel, { cls: string; icon: string; text: string }> = {
  due: { cls: 'st-bad', icon: 'alert', text: 'fällig' },
  soon: { cls: 'st-warn', icon: 'clock', text: 'bald fällig' },
  open: { cls: 'st-warn', icon: 'info', text: 'bitte prüfen' },
  ok: { cls: 'st-good', icon: 'checkCircle', text: 'aktuell' },
  later: { cls: 'st-plan', icon: 'calendar', text: 'geplant' },
  info: { cls: 'st-neutral', icon: 'info', text: 'bei Bedarf' },
  warn: { cls: 'st-warn', icon: 'alert', text: 'auffällig' },
  bad: { cls: 'st-bad', icon: 'alert', text: 'deutlich auffällig' },
};
/** Abzeichen: Farbe immer zusammen mit Symbol und Text. */
export function badge(level: AnyLevel, text?: string): HTMLElement {
  const b = BADGE[level];
  return h('span', { class: `badge ${b.cls}` }, icon(b.icon, 'icon tiny'), h('span', null, text ?? b.text));
}
export function dot(level: AnyLevel): HTMLElement { return h('span', { class: `dot ${BADGE[level].cls}`, 'aria-hidden': 'true' }); }

// ---------- Personen ----------

export function personSwitcher(): HTMLElement | null {
  const persons = store.persons;
  if (persons.length < 2) return null;
  const sel = store.selected;
  return h('div', { class: 'segmented person-switch' }, ...persons.map((p) => h('button', { class: p.id === sel?.id ? 'active' : '', onclick: () => store.select(p.id) }, p.name)));
}

export function personLine(p: Person): string {
  const bits: string[] = [];
  if (p.birthDate) bits.push(`geb. ${formatDE(p.birthDate)}`);
  if (p.sex) bits.push(p.sex === 'm' ? 'männlich' : 'weiblich');
  if (p.heightCm) bits.push(`${p.heightCm} cm`);
  return bits.join(' · ') || 'Angaben ergänzen';
}

// ---------- Formularfelder ----------

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'caption' }, hint) : null);
}
export function textInput(value: string | undefined, oninput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLInputElement {
  return h('input', { type: 'text', class: 'text', value: value ?? '', oninput: (e: Event) => oninput((e.target as HTMLInputElement).value), ...attrs }) as HTMLInputElement;
}
export function dateInput(value: ISODate | undefined, onchange: (v: ISODate | undefined) => void): HTMLInputElement {
  return h('input', { type: 'date', class: 'date', value: value ?? '', max: '2100-12-31',
    onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; onchange(isValidISO(v) ? v : undefined); } }) as HTMLInputElement;
}
export function selectInput(options: { value: string; label: string }[], value: string | undefined, onchange: (v: string) => void): HTMLSelectElement {
  const s = h('select', { class: 'select', onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) },
    ...options.map((o) => h('option', { value: o.value }, o.label))) as HTMLSelectElement;
  s.value = value ?? '';
  return s;
}
export function personSelect(value: string | undefined, onchange: (id: string) => void): HTMLElement {
  return selectInput(store.persons.map((p) => ({ value: p.id, label: p.name })), value, onchange);
}

export function confirmDelete(what: string): boolean {
  return confirm(`${what} löschen?\n\nDas Löschen wird beim nächsten Austausch auch auf das andere iPhone übertragen.`);
}

// ---------- Auswahlmenü ----------

export function actionSheet(title: string, actions: { label: string; icon: string; run: () => void }[]) {
  const close = () => overlay.remove();
  const overlay = h('div', { class: 'modal-backdrop sheet', onclick: (e: Event) => { if (e.target === overlay) close(); } },
    h('div', { class: 'action-sheet' },
      h('div', { class: 'group-body' }, h('div', { class: 'sheet-title caption center' }, title),
        ...actions.map((a) => h('button', { class: 'row link', onclick: () => { close(); a.run(); } }, icon(a.icon, 'icon accent'), h('span', { class: 'row-label' }, a.label)))),
      h('button', { class: 'secondary strong', onclick: close }, 'Abbrechen')));
  document.body.append(overlay);
}

// ---------- Externe Dialoge (Dateiauswahl, Teilen) ----------
// Während die Dateiauswahl oder das Teilen-Menü offen ist, soll die App nicht sperren.
export const externalUI = { since: 0 };
export const isExternalUIOpen = () => externalUI.since > 0 && Date.now() - externalUI.since < 180_000;

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, hidden: true }) as HTMLInputElement;
    const done = (f: File | null) => { externalUI.since = 0; input.remove(); resolve(f); };
    input.addEventListener('change', () => done(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => done(null));
    document.body.append(input);
    externalUI.since = Date.now();
    input.click();
  });
}

export function flash(text: string) {
  document.querySelectorAll('.toast').forEach((e) => e.remove());
  const el = h('div', { class: 'toast', role: 'status' }, icon('check', 'icon'), text);
  document.body.append(el);
  setTimeout(() => el.remove(), 2200);
}

// ---------- Dateien teilen & sichern ----------

/** Teilen-Menü (AirDrop, In Dateien sichern …); ohne Teilen-Funktion als Download. */
export async function shareFile(file: File, title: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  if (navigator.canShare?.({ files: [file] })) {
    externalUI.since = Date.now();
    try { await navigator.share({ files: [file], title }); return 'shared'; }
    catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'; throw e; }
    finally { externalUI.since = 0; }
  }
  downloadFile(file);
  return 'downloaded';
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name }) as HTMLAnchorElement;
  externalUI.since = Date.now();
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => { URL.revokeObjectURL(url); externalUI.since = 0; }, 30_000);
}

export function toggleRow(label: string, detail: string | null, checked: boolean, onchange: (on: boolean) => void): HTMLElement {
  return h('label', { class: 'row toggle-row' },
    h('div', { class: 'grow' }, h('div', { class: 'row-title' }, label), detail ? h('div', { class: 'caption' }, detail) : null),
    h('input', { type: 'checkbox', class: 'toggle', checked, onchange: (e: Event) => onchange((e.target as HTMLInputElement).checked) }));
}

export function textArea(value: string | undefined, oninput: (v: string) => void, attrs: Record<string, unknown> = {}): HTMLTextAreaElement {
  const t = h('textarea', { class: 'text', rows: 3, oninput: (e: Event) => oninput((e.target as HTMLTextAreaElement).value), ...attrs }) as HTMLTextAreaElement;
  t.value = value ?? '';
  return t;
}

// ---------- Vorschau-Adressen (Blob-URLs) ----------
// Entschlüsselte Dokumente werden nur als kurzlebige Blob-Adressen angezeigt und beim Sperren freigegeben.
const urls = new Set<string>();
export function objectURL(bytes: Uint8Array, mime: string): string {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  urls.add(url);
  return url;
}
export function revokeURL(url: string | null | undefined) { if (url) { URL.revokeObjectURL(url); urls.delete(url); } }
export function revokeAllURLs() { for (const u of urls) URL.revokeObjectURL(u); urls.clear(); }
