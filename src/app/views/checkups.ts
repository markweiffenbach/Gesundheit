// Reiter „Vorsorge“: Früherkennungsuntersuchungen mit Fälligkeit.
import { CHECKUP_TYPES, CheckupStatus, checkupStatus, checkupType } from '../../core/checkups';
import { formatDE, relative } from '../../core/dates';
import type { Checkup, Person } from '../../core/model';
import { VAX_LEVEL_ORDER } from '../../core/vaccines';
import { h, icon } from '../dom';
import { store } from '../store';
import {
  Page, back, badge, card, confirmDelete, dateInput, empty, field, flash, navRow, navigate, personSelect, personSwitcher, refresh, section,
  selectInput, textInput, today, toolButton,
} from '../ui';

export const checkupsPage = (): Page => ({
  id: 'checkups', title: 'Vorsorge', large: true,
  toolbar: () => (store.selected ? [toolButton('plus', 'Untersuchung eintragen', () => navigate(checkupForm({ personId: store.selected!.id })))] : []),
  render() {
    const p = store.selected;
    if (!p) return h('div', { class: 'page' }, empty('Lege zuerst unter „Daten“ eine Person an.'));
    const all = checkupStatus(p, store.list<Checkup>('checkups'), today())
      .sort((a, b) => VAX_LEVEL_ORDER.indexOf(a.level) - VAX_LEVEL_ORDER.indexOf(b.level) || (a.nextDue ?? '9').localeCompare(b.nextDue ?? '9'));
    const now = all.filter((s) => ['due', 'soon', 'open'].includes(s.level));
    const rest = all.filter((s) => !now.includes(s));
    return h('div', { class: 'page stack' },
      personSwitcher(),
      !p.sex ? h('div', { class: 'banner warn' }, icon('info', 'icon big'), h('p', { class: 'sub' }, 'Geschlecht unter „Daten → Personen“ angeben, damit auch Prostata- bzw. Brustkrebs-Früherkennung angezeigt werden.')) : null,
      now.length ? section('Jetzt angehen', ...now.map((s) => statusRow(s, p))) : h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('div', { class: 'strong' }, 'Keine Untersuchung fällig')),
      rest.length ? section('Weitere', ...rest.map((s) => statusRow(s, p))) : null,
      h('p', { class: 'caption pad' }, 'Orientierung an den gesetzlichen Früherkennungsprogrammen. Ärztliche Empfehlungen (z. B. kürzere Abstände nach einem Befund) beim Eintragen als „nächster Termin“ angeben – sie haben Vorrang.'));
  },
});

function statusRow(s: CheckupStatus, p: Person): HTMLElement {
  return navRow([h('div', { class: 'grow' }, h('div', { class: 'row-title' }, s.type.name), h('div', { class: 'caption' }, s.title)), badge(s.level, s.level === 'open' ? 'offen' : undefined)],
    () => navigate(checkupPage(p.id, s.type.id)));
}

export const checkupPage = (personId: string, typeId: string): Page => ({
  id: 'checkup-' + typeId, title: checkupType(typeId)?.name ?? typeId.replace(/^other:/, ''),
  render() {
    const p = store.person(personId);
    const s = p && checkupStatus(p, store.list<Checkup>('checkups'), today()).find((x) => x.type.id === typeId);
    if (!p || !s) return h('div', { class: 'page' }, empty('Keine Einträge mehr.'));
    const isOther = typeId.startsWith('other:');
    return h('div', { class: 'page stack' },
      card(h('div', { class: 'card-head' }, h('div', { class: 'card-title big' }, s.title), badge(s.level, s.level === 'open' ? 'offen' : undefined)),
        s.nextDue ? h('p', { class: 'note' }, `Termin: ${formatDE(s.nextDue)} (${relative(s.nextDue, today())})`) : null,
        h('p', { class: 'caption' }, p.name)),
      s.type.about && !isOther ? card(h('div', { class: 'card-title' }, 'Worum geht es?'), h('p', { class: 'sub' }, s.type.about)) : null,
      section(`Bisherige Termine (${s.entries.length})`, ...(s.entries.length ? [...s.entries].reverse().map((c) => navRow([h('div', { class: 'grow' },
        h('div', { class: 'row-title' }, formatDE(c.date)), h('div', { class: 'caption' }, [c.result, c.nextDue ? `nächster Termin ${formatDE(c.nextDue)}` : '', c.note].filter(Boolean).join(' · ') || '—'))], () => navigate(checkupForm(c))))
        : [h('div', { class: 'row caption' }, 'Noch nichts eingetragen.')])),
      h('button', { class: 'primary', onclick: () => navigate(checkupForm({ personId, typeId: isOther ? 'other' : typeId, name: isOther ? typeId.slice(6) : undefined })) }, icon('plus'), ' Untersuchung eintragen'));
  },
});

type Draft = Partial<Checkup> & { personId: string };

export function checkupForm(initial: Draft): Page {
  const d: Draft = { date: today(), typeId: 'checkup', ...initial };
  if (d.typeId?.startsWith('other:')) { d.name = d.name ?? d.typeId.slice(6); d.typeId = 'other'; }
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'checkup-form', title: isNew ? 'Untersuchung eintragen' : 'Untersuchung bearbeiten',
    render() {
      const opts = [...CHECKUP_TYPES.map((t) => ({ value: t.id, label: t.name })), { value: 'other', label: 'Andere Untersuchung …' }];
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; })) : null,
          field('Untersuchung', selectInput(opts, d.typeId, (v) => { d.typeId = v; refresh(); })),
          d.typeId === 'other' ? field('Bezeichnung', textInput(d.name, (v) => { d.name = v; }, { placeholder: 'z. B. Herz-Ultraschall, Lungenfunktion' })) : null,
          field('Datum', dateInput(d.date, (v) => { d.date = v; })),
          field('Ergebnis (optional)', textInput(d.result, (v) => { d.result = v; }, { placeholder: 'z. B. unauffällig, 1 Polyp entfernt' })),
          field('Nächster Termin laut Arzt (optional)', dateInput(d.nextDue, (v) => { d.nextDue = v; }), 'Nur ausfüllen, wenn ein anderer Abstand als üblich empfohlen wurde.'),
          field('Notiz (optional)', textInput(d.note, (v) => { d.note = v; })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Speichern' : 'Änderungen speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Eintrag löschen') : null);
    },
  };
  async function save() {
    if (!d.date) { error = 'Bitte ein Datum angeben.'; refresh(); return; }
    if (d.date > today()) { error = 'Das Datum liegt in der Zukunft. Für geplante Termine bitte die letzte Untersuchung mit „nächster Termin“ eintragen.'; refresh(); return; }
    if (d.typeId === 'other' && !d.name?.trim()) { error = 'Bitte eine Bezeichnung angeben.'; refresh(); return; }
    if (d.nextDue && d.nextDue <= d.date) { error = 'Der nächste Termin muss nach dem Untersuchungsdatum liegen.'; refresh(); return; }
    await store.upsert<Checkup>('checkups', { id: d.id, personId: d.personId, date: d.date, typeId: d.typeId === 'other' ? 'other:' + d.name!.trim() : d.typeId!,
      name: d.typeId === 'other' ? d.name!.trim() : undefined, result: d.result?.trim() || undefined, nextDue: d.nextDue, note: d.note?.trim() || undefined });
    flash('Gespeichert');
    back();
  }
  async function remove() {
    if (!d.id || !confirmDelete('Diesen Eintrag')) return;
    await store.remove('checkups', d.id);
    back();
  }
}
