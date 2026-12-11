// Reiter „Impfungen“: Status je Krankheit, Details, Impfungen eintragen.
import { formatDE, relative } from '../../core/dates';
import type { Person, Vaccination } from '../../core/model';
import {
  GROUP_TEXT, PRODUCTS, VaxStatus, disease, sortByUrgency, vaccinationLabel, vaccinationStatus,
} from '../../core/vaccines';
import { h, icon } from '../dom';
import { store } from '../store';
import {
  Page, back, badge, card, confirmDelete, dateInput, empty, field, flash, navRow, navigate, personSelect, personSwitcher, refresh, section,
  selectInput, textInput, today, toolButton,
} from '../ui';

export const vaccinesPage = (): Page => ({
  id: 'vaccines', title: 'Impfungen', large: true,
  toolbar: () => (store.selected ? [toolButton('plus', 'Impfung eintragen', () => navigate(vaccinationForm({ personId: store.selected!.id })))] : []),
  render() {
    const p = store.selected;
    if (!p) return h('div', { class: 'page' }, empty('Lege zuerst unter „Daten“ eine Person an.'));
    const statuses = vaccinationStatus(p, store.list<Vaccination>('vaccinations'), today());
    const count = (l: string[]) => statuses.filter((s) => l.includes(s.level) && (s.recommended || s.doses.length)).length;
    const due = count(['due', 'soon']), open = statuses.filter((s) => s.level === 'open' && s.recommended).length;
    const byGroup = (g: string) => statuses.filter((s) => s.disease.group === g);
    const travel = byGroup('reise');
    const travelDone = travel.filter((s) => s.doses.length), travelOther = travel.filter((s) => !s.doses.length);
    const total = store.list<Vaccination>('vaccinations').filter((v) => v.personId === p.id).length;
    return h('div', { class: 'page stack' },
      personSwitcher(),
      summaryBanner(due, open, total),
      statusSection(GROUP_TEXT.standard, sortByUrgency(byGroup('standard')), p),
      statusSection(GROUP_TEXT.indikation, sortByUrgency(byGroup('indikation')), p),
      travelDone.length ? statusSection(GROUP_TEXT.reise, travelDone, p) : null,
      byGroup('sonstige').length ? statusSection(GROUP_TEXT.sonstige, byGroup('sonstige'), p) : null,
      travelOther.length ? h('details', { class: 'disclosure-group' }, h('summary', null, travelDone.length ? 'Weitere Reiseimpfungen' : 'Reiseimpfungen'),
        h('div', { class: 'group-body' }, ...travelOther.map((s) => statusRow(s, p)))) : null,
      section(null, navRow([icon('list', 'icon accent'), h('span', { class: 'row-label' }, `Alle Impfungen (${total})`)], () => navigate(historyPage(p.id)))),
      h('p', { class: 'caption pad' }, 'Bewertung nach den STIKO-Empfehlungen für Erwachsene. Die App ersetzt keine ärztliche Beratung – bitte Impfungen mit der Hausarztpraxis abstimmen.'),
    );
  },
});

function summaryBanner(due: number, open: number, total: number): HTMLElement {
  if (!total) return h('div', { class: 'banner info' }, icon('syringe', 'icon big'), h('div', null, h('div', { class: 'strong' }, 'Noch keine Impfungen eingetragen'),
    h('div', { class: 'sub' }, 'Am besten mit dem Impfpass in der Hand die Impfungen der letzten 10–15 Jahre eintragen.')));
  if (due) return h('div', { class: 'banner bad' }, icon('alert', 'icon big'), h('div', null, h('div', { class: 'strong' }, `${due} ${due === 1 ? 'Impfung' : 'Impfungen'} fällig oder bald fällig`), open ? h('div', { class: 'sub' }, `${open} weitere bitte prüfen`) : null));
  if (open) return h('div', { class: 'banner warn' }, icon('info', 'icon big'), h('div', null, h('div', { class: 'strong' }, `${open} ${open === 1 ? 'Punkt' : 'Punkte'} bitte prüfen`), h('div', { class: 'sub' }, 'Meist fehlen Einträge aus dem Impfpass.')));
  return h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('div', null, h('div', { class: 'strong' }, 'Alle empfohlenen Impfungen aktuell')));
}

function statusSection(title: string, list: VaxStatus[], p: Person): HTMLElement {
  return section(title, ...list.map((s) => statusRow(s, p)));
}

function statusRow(s: VaxStatus, p: Person): HTMLElement {
  return navRow([
    h('div', { class: 'grow' }, h('div', { class: 'row-title' }, s.disease.name), h('div', { class: 'caption' }, s.title)),
    badge(s.level),
  ], () => navigate(diseasePage(p.id, s.disease.id)));
}

export const diseasePage = (personId: string, diseaseId: string): Page => ({
  id: `disease-${diseaseId}`, title: disease(diseaseId)?.name ?? diseaseId.replace(/^sonstige:/, ''),
  render() {
    const p = store.person(personId);
    if (!p) return h('div', { class: 'page' });
    const s = vaccinationStatus(p, store.list<Vaccination>('vaccinations'), today()).find((x) => x.disease.id === diseaseId);
    if (!s) return h('div', { class: 'page' }, empty('Keine Einträge mehr.'));
    const preset = PRODUCTS.find((x) => x.components.includes(diseaseId))?.id ?? 'other';
    return h('div', { class: 'page stack' },
      card(h('div', { class: 'card-head' }, h('div', { class: 'card-title big' }, s.title), badge(s.level)),
        h('p', { class: 'sub' }, s.detail),
        s.nextDue ? h('p', { class: 'note' }, `Termin: ${formatDE(s.nextDue)} (${relative(s.nextDue, today())})`) : null,
        h('p', { class: 'caption' }, p.name)),
      card(h('div', { class: 'card-title' }, 'Worum geht es?'), h('p', { class: 'sub' }, s.disease.about)),
      section(`Impfungen (${s.doses.length})`, ...(s.doses.length ? [...s.doses].reverse().map((v) => doseRow(v)) : [h('div', { class: 'row caption' }, 'Noch keine Impfung eingetragen.')])),
      h('button', { class: 'primary', onclick: () => navigate(vaccinationForm({ personId, productId: diseaseId.startsWith('sonstige:') ? 'other' : preset, product: diseaseId.startsWith('sonstige:') ? diseaseId.slice(9) : undefined })) }, icon('plus'), ' Impfung eintragen'));
  },
});

function doseRow(v: Vaccination): HTMLElement {
  const extra = [v.product && v.productId !== 'other' ? v.product : '', v.batch ? `Ch.-B. ${v.batch}` : '', v.doctor ?? ''].filter(Boolean).join(' · ');
  return navRow([h('div', { class: 'grow' }, h('div', { class: 'row-title' }, formatDE(v.date)), h('div', { class: 'caption' }, vaccinationLabel(v) + (extra ? ' · ' + extra : '')))],
    () => navigate(vaccinationForm(v)));
}

const historyPage = (personId: string): Page => ({
  id: 'vax-history', title: 'Alle Impfungen',
  render() {
    const list = store.list<Vaccination>('vaccinations').filter((v) => v.personId === personId).sort((a, b) => b.date.localeCompare(a.date));
    if (!list.length) return h('div', { class: 'page' }, empty('Noch keine Impfungen eingetragen.'));
    const years = new Map<string, Vaccination[]>();
    for (const v of list) years.set(v.date.slice(0, 4), [...(years.get(v.date.slice(0, 4)) ?? []), v]);
    return h('div', { class: 'page stack' }, ...[...years].map(([y, l]) => section(y, ...l.map(doseRow))));
  },
});

type Draft = Partial<Vaccination> & { personId: string };

export function vaccinationForm(initial: Draft): Page {
  const d: Draft = { date: today(), productId: 'tdap', ...initial };
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'vax-form', title: isNew ? 'Impfung eintragen' : 'Impfung bearbeiten',
    render() {
      const prod = PRODUCTS.find((x) => x.id === d.productId);
      const options = PRODUCTS.map((x) => ({ value: x.id, label: x.label }));
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; })) : null,
          field('Datum der Impfung', dateInput(d.date, (v) => { d.date = v; })),
          field('Impfstoff', selectInput(options, d.productId, (v) => { d.productId = v; refresh(); }), prod && prod.id !== 'other' ? `${prod.examples} · schützt vor: ${prod.components.map((c) => disease(c)?.name.replace(/ \(.*\)$/, '') ?? c).join(', ')}` : undefined),
          field(d.productId === 'other' ? 'Name der Impfung' : 'Handelsname (optional)', textInput(d.product, (v) => { d.product = v; }, { placeholder: d.productId === 'other' ? 'z. B. Mpox' : 'z. B. Boostrix', autocapitalize: 'words' })),
          field('Charge (optional)', textInput(d.batch, (v) => { d.batch = v; }, { autocapitalize: 'characters' })),
          field('Arzt / Praxis (optional)', textInput(d.doctor, (v) => { d.doctor = v; })),
          field('Notiz (optional)', textInput(d.note, (v) => { d.note = v; })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: () => save() }, isNew ? 'Speichern' : 'Änderungen speichern'),
        isNew ? h('button', { class: 'secondary', onclick: () => save(true) }, 'Speichern und weitere eintragen') : null,
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ' Impfung löschen') : null,
        isNew ? h('p', { class: 'caption' }, 'Tipp: Kombinationsimpfungen (z. B. Tetanus + Diphtherie + Keuchhusten) einmal eintragen – sie zählen für alle enthaltenen Krankheiten.') : null);
    },
  };

  async function save(more = false) {
    if (!d.date) { error = 'Bitte ein Datum angeben.'; refresh(); return; }
    if (d.date > today()) { error = 'Das Datum liegt in der Zukunft.'; refresh(); return; }
    if (d.productId === 'other' && !d.product?.trim()) { error = 'Bitte den Namen der Impfung angeben.'; refresh(); return; }
    const prod = PRODUCTS.find((x) => x.id === d.productId)!;
    await store.upsert<Vaccination>('vaccinations', {
      id: d.id, personId: d.personId, date: d.date, productId: prod.id, product: d.product?.trim() || undefined, components: prod.components,
      batch: d.batch?.trim() || undefined, doctor: d.doctor?.trim() || undefined, note: d.note?.trim() || undefined,
    });
    if (more) {
      error = '';
      const keep = { personId: d.personId, date: d.date, doctor: d.doctor };
      for (const k of Object.keys(d)) delete (d as Record<string, unknown>)[k];
      Object.assign(d, keep, { productId: 'flu' });
      refresh();
      flash(`Gespeichert: ${prod.label}`);
    } else back();
  }

  async function remove() {
    if (!d.id || !confirmDelete('Diese Impfung')) return;
    await store.remove('vaccinations', d.id);
    back();
  }
}
