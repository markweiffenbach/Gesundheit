// Reiter „Akte“: Diagnosen & Allergien, Medikamente, Arztbesuche, Dokumente – und die Werkzeuge
// Arztbericht, Reise-Check und Kalender.
import { ISODate, formatDE, relative } from '../../core/dates';
import type { Condition, ConditionKind, DocCategory, DocumentMeta, Medication, Person, Visit } from '../../core/model';
import { h, icon } from '../dom';
import { MAX_BYTES, extensionFor, formatSize, prepareFile } from '../files';
import { message, store } from '../store';
import {
  Page, actionSheet, back, card, confirmDelete, dateInput, empty, field, flash, navRow, navigate, objectURL, personSelect, personSwitcher,
  pickFile, refresh, revokeURL, section, selectInput, shareFile, textArea, textInput, today, toolButton,
} from '../ui';
import { calendarPage } from './calendar';
import { doctorReportPage } from './report';
import { travelPage } from './travel';
import { device } from '../../shared/device';

const byPerson = <T extends { personId: string }>(list: T[], p: Person) => list.filter((x) => x.personId === p.id);
export const isCurrentMed = (m: Medication, t = today()) => (!m.start || m.start <= t) && (!m.end || m.end >= t);
export const isActiveCondition = (c: Condition, t = today()) => !c.until || c.until >= t;

export function addRecordMenu(personId: string) {
  actionSheet('Eintragen', [
    { label: 'Medikament', icon: 'pill', run: () => navigate(medicationForm({ personId })) },
    { label: 'Diagnose / Erkrankung', icon: 'clipboard', run: () => navigate(conditionForm({ personId, kind: 'diagnose' })) },
    { label: 'Allergie / Unverträglichkeit', icon: 'allergy', run: () => navigate(conditionForm({ personId, kind: 'allergie' })) },
    { label: 'Arztbesuch', icon: 'stethoscope', run: () => navigate(visitForm({ personId })) },
    { label: 'Foto oder PDF (Befund, Arztbrief …)', icon: 'camera', run: () => void addDocument({ personId }) },
  ]);
}

export const recordsPage = (): Page => ({
  id: 'records', title: 'Akte', large: true,
  toolbar: () => (store.selected ? [toolButton('plus', 'Eintragen', () => addRecordMenu(store.selected!.id))] : []),
  render() {
    const p = store.selected;
    if (!p) return h('div', { class: 'page' }, empty('Lege zuerst unter „Daten“ eine Person an.'));
    const t = today();
    const conds = byPerson(store.list<Condition>('conditions'), p);
    const allergies = conds.filter((c) => c.kind === 'allergie');
    const diagnoses = conds.filter((c) => c.kind === 'diagnose').sort((a, b) => (b.since ?? '').localeCompare(a.since ?? ''));
    const meds = byPerson(store.list<Medication>('medications'), p).sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''));
    const current = meds.filter((m) => isCurrentMed(m, t)), former = meds.filter((m) => !isCurrentMed(m, t));
    const visits = byPerson(store.list<Visit>('visits'), p).sort((a, b) => b.date.localeCompare(a.date));
    const docs = byPerson(store.list<DocumentMeta>('documents'), p).sort((a, b) => b.date.localeCompare(a.date));
    const add = (label: string, run: () => void) => h('button', { class: 'row link', onclick: run }, icon('plus', 'icon accent'), ` ${label}`);
    return h('div', { class: 'page stack' },
      personSwitcher(),
      section('Werkzeuge',
        navRow([icon('print', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Arztbericht'), h('div', { class: 'caption' }, 'Übersicht zum Ausdrucken oder als PDF'))], () => navigate(doctorReportPage(p.id))),
        navRow([icon('plane', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Reise-Check'), h('div', { class: 'caption' }, 'Welche Impfungen für ein Reiseziel noch fehlen'))], () => navigate(travelPage())),
        navRow([icon('calendar', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Termine in den Kalender'), h('div', { class: 'caption' }, 'Fällige Impfungen, Vorsorge und Arzttermine'))], () => navigate(calendarPage()))),
      section('Allergien & Unverträglichkeiten',
        ...allergies.map((c) => navRow([icon('allergy', 'icon orange'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, c.name), h('div', { class: 'caption' }, [c.reaction, c.since ? `seit ${formatDE(c.since)}` : '', isActiveCondition(c, t) ? '' : 'besteht nicht mehr'].filter(Boolean).join(' · ') || 'Allergie'))], () => navigate(conditionForm(c)))),
        allergies.length ? null : h('div', { class: 'row caption' }, 'Keine Allergien erfasst.'),
        add('Allergie hinzufügen', () => navigate(conditionForm({ personId: p.id, kind: 'allergie' })))),
      section('Diagnosen & Erkrankungen',
        ...diagnoses.map((c) => navRow([h('div', { class: 'grow' }, h('div', { class: 'row-title' }, c.name), h('div', { class: 'caption' }, conditionLine(c, t)))], () => navigate(conditionForm(c)))),
        diagnoses.length ? null : h('div', { class: 'row caption' }, 'Keine Diagnosen erfasst.'),
        add('Diagnose hinzufügen', () => navigate(conditionForm({ personId: p.id, kind: 'diagnose' })))),
      section('Medikamente – aktuell',
        ...current.map((m) => medRow(m)),
        current.length ? null : h('div', { class: 'row caption' }, 'Keine aktuellen Medikamente erfasst.'),
        add('Medikament hinzufügen', () => navigate(medicationForm({ personId: p.id })))),
      former.length ? h('details', { class: 'disclosure-group' }, h('summary', null, `Früher eingenommen (${former.length})`), h('div', { class: 'group-body' }, ...former.map((m) => medRow(m)))) : null,
      section('Arztbesuche',
        ...visits.slice(0, 5).map((v) => visitRow(v, t)),
        visits.length > 5 ? navRow([h('span', { class: 'row-label' }, `Alle Arztbesuche (${visits.length})`)], () => navigate(visitsPage(p.id))) : null,
        visits.length ? null : h('div', { class: 'row caption' }, 'Noch keine Arztbesuche erfasst.'),
        add('Arztbesuch eintragen', () => navigate(visitForm({ personId: p.id })))),
      section('Dokumente (Fotos & PDFs)',
        ...docs.slice(0, 6).map(docRow),
        docs.length > 6 ? navRow([h('span', { class: 'row-label' }, `Alle Dokumente (${docs.length})`)], () => navigate(documentsPage(p.id))) : null,
        docs.length ? null : h('div', { class: 'row caption' }, 'Befunde, Arztbriefe oder den Impfpass fotografieren und hier verschlüsselt ablegen.'),
        add('Foto oder PDF hinzufügen', () => void addDocument({ personId: p.id }))),
      h('p', { class: 'caption pad' }, 'Medikamente erscheinen auch in den Verlaufskurven der Blutwerte – so sieht man, wie sich Werte seit Beginn einer Behandlung entwickeln.'));
  },
});

function conditionLine(c: Condition, t: ISODate): string {
  const bits = [c.since ? `seit ${formatDE(c.since)}` : '', c.until ? (c.until < t ? `bis ${formatDE(c.until)}` : `voraussichtlich bis ${formatDE(c.until)}`) : '', c.note ?? ''].filter(Boolean);
  return bits.join(' · ') || (isActiveCondition(c, t) ? 'besteht' : '');
}

function medLine(m: Medication): string {
  return [m.dose, m.reason, m.start ? `seit ${formatDE(m.start)}` : '', m.end ? `bis ${formatDE(m.end)}` : ''].filter(Boolean).join(' · ');
}
const medRow = (m: Medication) => navRow([icon('pill', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, m.name), h('div', { class: 'caption' }, medLine(m) || '—'))], () => navigate(medicationForm(m)));

function visitRow(v: Visit, t: ISODate): HTMLElement {
  return navRow([h('div', { class: 'grow' }, h('div', { class: 'row-title' }, `${formatDE(v.date)}${v.doctor ? ' · ' + v.doctor : ''}`),
    h('div', { class: 'caption' }, [v.specialty, v.reason, v.result, v.nextDate && v.nextDate >= t ? `nächster Termin ${formatDE(v.nextDate)}` : ''].filter(Boolean).join(' · ') || '—'))], () => navigate(visitForm(v)));
}

export const DOC_CATEGORIES: { value: DocCategory; label: string }[] = [
  { value: 'befund', label: 'Laborbefund' }, { value: 'arztbrief', label: 'Arztbrief / Bericht' }, { value: 'impfpass', label: 'Impfpass' },
  { value: 'rezept', label: 'Rezept / Medikationsplan' }, { value: 'sonstiges', label: 'Sonstiges' },
];
const catLabel = (c: DocCategory) => DOC_CATEGORIES.find((x) => x.value === c)?.label ?? 'Dokument';
export const docRow = (d: DocumentMeta) => navRow([icon(d.mime === 'application/pdf' ? 'doc' : 'image', 'icon accent'),
  h('div', { class: 'grow' }, h('div', { class: 'row-title' }, d.title), h('div', { class: 'caption' }, `${formatDE(d.date)} · ${catLabel(d.category)} · ${formatSize(d.size)}`))], () => navigate(documentPage(d.id)));

// ---------- Listen ----------

const visitsPage = (personId: string): Page => ({
  id: 'visits', title: 'Arztbesuche',
  render() {
    const p = store.person(personId);
    if (!p) return h('div', { class: 'page' }, empty('Person nicht gefunden.'));
    const list = byPerson(store.list<Visit>('visits'), p).sort((a, b) => b.date.localeCompare(a.date));
    return h('div', { class: 'page stack' }, section(null, ...list.map((v) => visitRow(v, today()))));
  },
});

export const documentsPage = (personId: string): Page => ({
  id: 'documents', title: 'Dokumente',
  render() {
    const p = store.person(personId);
    if (!p) return h('div', { class: 'page' }, empty('Person nicht gefunden.'));
    const list = byPerson(store.list<DocumentMeta>('documents'), p).sort((a, b) => b.date.localeCompare(a.date));
    return h('div', { class: 'page stack' }, section(null, ...list.map(docRow)),
      h('button', { class: 'secondary', onclick: () => void addDocument({ personId }) }, icon('plus'), ' Foto oder PDF hinzufügen'));
  },
});

// ---------- Medikament ----------

export function medicationForm(initial: Partial<Medication> & { personId: string }): Page {
  const d = { ...initial };
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'medication-form', title: isNew ? 'Medikament' : d.name ?? 'Medikament',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; })) : null,
          field('Medikament / Wirkstoff', textInput(d.name, (v) => { d.name = v; }, { placeholder: 'z. B. Ibuprofen' })),
          field('Dosis (optional)', textInput(d.dose, (v) => { d.dose = v; }, { placeholder: 'z. B. 10 mg, 1× abends' })),
          field('Wofür (optional)', textInput(d.reason, (v) => { d.reason = v; }, { placeholder: 'z. B. Cholesterin' })),
          field('Seit (optional)', dateInput(d.start, (v) => { d.start = v; })),
          field('Bis (leer = nehme ich noch)', dateInput(d.end, (v) => { d.end = v; })),
          field('Notiz (optional)', textArea(d.note, (v) => { d.note = v; }, { rows: 2 })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Speichern' : 'Änderungen speichern'),
        !isNew && !d.end ? h('button', { class: 'secondary', onclick: () => { d.end = today(); void save(); } }, 'Heute abgesetzt') : null,
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Medikament löschen') : null);
    },
  };
  async function save() {
    if (!d.name?.trim()) { error = 'Bitte den Namen des Medikaments angeben.'; refresh(); return; }
    if (d.start && d.end && d.end < d.start) { error = '„Bis“ liegt vor „Seit“.'; refresh(); return; }
    await store.upsert<Medication>('medications', { id: d.id, personId: d.personId, name: d.name.trim(), dose: d.dose?.trim() || undefined, reason: d.reason?.trim() || undefined,
      start: d.start, end: d.end, note: d.note?.trim() || undefined });
    flash('Gespeichert');
    back();
  }
  async function remove() {
    if (!d.id || !confirmDelete(`„${d.name}“`)) return;
    await store.remove('medications', d.id);
    back();
  }
}

// ---------- Diagnose / Allergie ----------

export function conditionForm(initial: Partial<Condition> & { personId: string; kind: ConditionKind }): Page {
  const d = { ...initial };
  const isNew = !initial.id;
  const allergy = () => d.kind === 'allergie';
  let error = '';
  return {
    id: 'condition-form', title: isNew ? (allergy() ? 'Allergie' : 'Diagnose') : d.name ?? 'Eintrag',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; })) : null,
          field('Art', selectInput([{ value: 'diagnose', label: 'Diagnose / Erkrankung' }, { value: 'allergie', label: 'Allergie / Unverträglichkeit' }], d.kind, (v) => { d.kind = v as ConditionKind; refresh(); })),
          field(allergy() ? 'Allergie gegen' : 'Diagnose', textInput(d.name, (v) => { d.name = v; }, { placeholder: allergy() ? 'z. B. Penicillin, Pollen, Laktose' : 'z. B. Fettleber, Bluthochdruck' })),
          allergy() ? field('Reaktion (optional)', textInput(d.reaction, (v) => { d.reaction = v; }, { placeholder: 'z. B. Hautausschlag, Atemnot' })) : null,
          field('Seit (optional)', dateInput(d.since, (v) => { d.since = v; })),
          field('Bis (leer = besteht weiterhin)', dateInput(d.until, (v) => { d.until = v; })),
          field('Notiz (optional)', textArea(d.note, (v) => { d.note = v; }, { rows: 2 })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Speichern' : 'Änderungen speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Eintrag löschen') : null,
        allergy() ? h('p', { class: 'caption pad' }, 'Allergien stehen auch im Arztbericht und auf der Übersicht. Für Notfälle zusätzlich den Notfallpass in der Health-App des iPhones ausfüllen (sichtbar auf dem Sperrbildschirm).') : null);
    },
  };
  async function save() {
    if (!d.name?.trim()) { error = 'Bitte eine Bezeichnung angeben.'; refresh(); return; }
    if (d.since && d.until && d.until < d.since) { error = '„Bis“ liegt vor „Seit“.'; refresh(); return; }
    await store.upsert<Condition>('conditions', { id: d.id, personId: d.personId, kind: d.kind, name: d.name.trim(), since: d.since, until: d.until,
      reaction: allergy() ? d.reaction?.trim() || undefined : undefined, note: d.note?.trim() || undefined });
    flash('Gespeichert');
    back();
  }
  async function remove() {
    if (!d.id || !confirmDelete(`„${d.name}“`)) return;
    await store.remove('conditions', d.id);
    back();
  }
}

// ---------- Arztbesuch ----------

export function visitForm(initial: Partial<Visit> & { personId: string }): Page {
  const d = { date: today(), ...initial };
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'visit-form', title: isNew ? 'Arztbesuch' : 'Arztbesuch bearbeiten',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; })) : null,
          field('Datum', dateInput(d.date, (v) => { if (v) d.date = v; })),
          field('Ärztin / Arzt / Praxis', textInput(d.doctor, (v) => { d.doctor = v; }, { placeholder: 'z. B. Dr. Muster' })),
          field('Fachrichtung (optional)', textInput(d.specialty, (v) => { d.specialty = v; }, { placeholder: 'z. B. Hausarzt, Kardiologie' })),
          field('Anlass (optional)', textInput(d.reason, (v) => { d.reason = v; }, { placeholder: 'z. B. Kontrolle Leberwerte' })),
          field('Ergebnis (optional)', textArea(d.result, (v) => { d.result = v; }, { rows: 3, placeholder: 'z. B. Ultraschall unauffällig, Dosis angepasst' })),
          field('Nächster Termin (optional)', dateInput(d.nextDate, (v) => { d.nextDate = v; }), 'Erscheint unter „Zu erledigen“ und im Kalender-Export.'),
          field('Notiz (optional)', textArea(d.note, (v) => { d.note = v; }, { rows: 2 })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Speichern' : 'Änderungen speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Arztbesuch löschen') : null);
    },
  };
  async function save() {
    if (!d.date) { error = 'Bitte ein Datum angeben.'; refresh(); return; }
    if (d.nextDate && d.nextDate <= d.date) { error = 'Der nächste Termin muss nach dem Besuch liegen.'; refresh(); return; }
    await store.upsert<Visit>('visits', { id: d.id, personId: d.personId, date: d.date, doctor: d.doctor?.trim() || undefined, specialty: d.specialty?.trim() || undefined,
      reason: d.reason?.trim() || undefined, result: d.result?.trim() || undefined, nextDate: d.nextDate, note: d.note?.trim() || undefined });
    flash('Gespeichert');
    back();
  }
  async function remove() {
    if (!d.id || !confirmDelete(`Den Arztbesuch vom ${formatDE(d.date)}`)) return;
    await store.remove('visits', d.id);
    back();
  }
}

// ---------- Dokumente ----------

/** Datei auswählen (Kamera, Fotos, Dateien) und dann beschreiben. */
export async function addDocument(preset: { personId: string; date?: ISODate; category?: DocCategory; title?: string }) {
  const file = await pickFile('image/*,application/pdf');
  if (!file) return;
  if (file.size > MAX_BYTES) { alert(`Die Datei ist zu groß (${formatSize(file.size)}). Bitte höchstens 25 MB.`); return; }
  try {
    const prepared = await prepareFile(file);
    const base = file.name.replace(/\.[^.]+$/, '');
    const generic = /^(image|img|photo|foto|scan|dokument|document)[-_ ]?\d*$/i.test(base) || /^IMG_\d+/i.test(base);
    navigate(documentForm({ ...preset, title: preset.title ?? (generic ? '' : base), mime: prepared.mime, size: prepared.bytes.length }, prepared.bytes));
  } catch (e) { alert('Die Datei konnte nicht gelesen werden: ' + message(e)); }
}

function documentForm(initial: Partial<DocumentMeta> & { personId: string }, bytes?: Uint8Array): Page {
  const d = { date: today(), category: 'befund' as DocCategory, ...initial };
  const isNew = !initial.id;
  let error = '', busy = false;
  let preview: string | null = bytes && d.mime?.startsWith('image/') ? objectURL(bytes, d.mime) : null;
  return {
    id: 'document-form', title: isNew ? 'Dokument ablegen' : 'Dokument bearbeiten',
    render() {
      return h('div', { class: 'page stack' },
        preview ? h('img', { class: 'doc-image small', src: preview, alt: 'Vorschau' }) : null,
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; })) : null,
          field('Titel', textInput(d.title, (v) => { d.title = v; }, { placeholder: 'z. B. Laborbefund Hausarzt, Arztbrief Kardiologie' })),
          field('Art', selectInput(DOC_CATEGORIES, d.category, (v) => { d.category = v as DocCategory; })),
          field('Datum des Dokuments', dateInput(d.date, (v) => { if (v) d.date = v; })),
          field('Notiz (optional)', textArea(d.note, (v) => { d.note = v; }, { rows: 2 })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', disabled: busy, onclick: save }, busy ? 'Wird verschlüsselt …' : isNew ? 'Verschlüsselt speichern' : 'Änderungen speichern'),
        isNew ? h('p', { class: 'caption pad' }, `${formatSize(d.size ?? 0)}. Das Dokument wird verschlüsselt nur auf ${device.diesem} gespeichert und beim Austausch mit dem anderen iPhone mitgeschickt. Das Original danach bei Bedarf aus der Fotos-App löschen.`) : null);
    },
  };
  async function save() {
    if (!d.title?.trim()) { error = 'Bitte einen Titel angeben.'; refresh(); return; }
    busy = true; refresh();
    try {
      await store.saveDocument({ id: d.id, personId: d.personId, date: d.date, title: d.title.trim(), category: d.category, mime: d.mime!, size: d.size ?? 0, note: d.note?.trim() || undefined }, bytes);
      revokeURL(preview); preview = null;
      flash('Dokument gespeichert');
      back();
    } catch (e) { error = message(e); busy = false; refresh(); }
  }
}

export function documentPage(id: string): Page {
  let url: string | null = null, bytes: Uint8Array | null = null, loading = false, error = '';
  const load = async (meta: DocumentMeta) => {
    loading = true;
    try {
      bytes = await store.readFile(id);
      if (!bytes) error = `Der Inhalt dieses Dokuments liegt auf ${device.diesem} nicht vor (z. B. noch nicht per Austausch empfangen).`;
      else if (meta.mime.startsWith('image/')) url = objectURL(bytes, meta.mime);
    } catch (e) { error = message(e); }
    loading = false;
    refresh();
  };
  const fileOf = (m: DocumentMeta) => new File([bytes as BlobPart], `${m.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Dokument'}.${extensionFor(m.mime)}`, { type: m.mime });
  return {
    id: 'document', title: 'Dokument',
    toolbar: () => {
      const m = store.list<DocumentMeta>('documents').find((x) => x.id === id);
      return m ? [toolButton('edit', 'Bearbeiten', () => navigate(documentForm(m)))] : [];
    },
    render() {
      const m = store.list<DocumentMeta>('documents').find((x) => x.id === id);
      if (!m) return h('div', { class: 'page' }, empty('Dieses Dokument ist nicht mehr vorhanden.'));
      if (!bytes && !loading && !error) void load(m);
      const p = store.person(m.personId);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title big' }, m.title),
          h('p', { class: 'sub' }, `${p?.name ?? ''} · ${formatDE(m.date)} (${relative(m.date, today())}) · ${catLabel(m.category)} · ${formatSize(m.size)}`),
          m.note ? h('p', { class: 'note' }, m.note) : null),
        loading ? h('div', { class: 'progress center' }, h('span', { class: 'spinner' }), 'Wird entschlüsselt …') : null,
        error ? h('p', { class: 'error' }, error) : null,
        url ? h('img', { class: 'doc-image', src: url, alt: m.title }) : null,
        bytes && m.mime === 'application/pdf' ? h('div', { class: 'banner info' }, icon('doc', 'icon big'), h('p', { class: 'sub' }, 'PDF-Dokument. Mit „Ansehen / Teilen“ öffnet sich die Vorschau des iPhones.')) : null,
        bytes ? h('button', { class: 'primary', onclick: async () => { try { await shareFile(fileOf(m), m.title); } catch (e) { alert(message(e)); } } }, icon('share'), m.mime === 'application/pdf' ? ' Ansehen / Teilen' : ' Teilen / Sichern') : null,
        bytes ? h('p', { class: 'caption pad' }, 'Achtung: Was über das Teilen-Menü weitergegeben oder gesichert wird, ist nicht mehr verschlüsselt.') : null,
        h('button', { class: 'secondary danger', onclick: async () => {
          if (!confirmDelete(`Das Dokument „${m.title}“`)) return;
          await store.remove('documents', m.id);
          revokeURL(url); url = null;
          back();
        } }, icon('trash'), ' Dokument löschen'));
    },
  };
}
