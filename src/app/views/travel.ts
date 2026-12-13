// Reise-Check: Reiseziel(e) und Reisedaten wählen – die App zeigt für jede Person, welche Impfungen
// passen, welche aufgefrischt werden sollten und welche fehlen.
import { addDays, daysBetween, formatDE } from '../../core/dates';
import type { Vaccination } from '../../core/model';
import { DESTINATIONS, REGIONS, TravelItem, TravelState, destination, travelCheck } from '../../core/travel';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, back, badge, card, dateInput, field, navigate, refresh, section, today, toggleRow } from '../ui';
import { vaccinationForm } from './vaccines';

// Auswahl bleibt erhalten, solange die App offen ist
const trip = { destinations: [] as string[], depart: '', ret: '', cruise: false };

const STATE: Record<TravelState, { level: 'ok' | 'soon' | 'due' | 'open'; text: string }> = {
  ok: { level: 'ok', text: 'geschützt' },
  partial: { level: 'open', text: 'teilweise' },
  refresh: { level: 'soon', text: 'auffrischen' },
  missing: { level: 'due', text: 'fehlt' },
};

export const travelPage = (): Page => ({
  id: 'travel', title: 'Reise-Check',
  render() {
    if (!trip.depart) { trip.depart = addDays(today(), 30); trip.ret = addDays(today(), 44); }
    const chosen = trip.destinations.map(destination).filter((d) => !!d);
    const persons = store.persons;
    const valid = chosen.length > 0 || trip.cruise;
    return h('div', { class: 'page stack' },
      card(h('div', { class: 'form' },
        field('Abreise', dateInput(trip.depart, (v) => { if (v) { trip.depart = v; if (trip.ret < v) trip.ret = addDays(v, 14); refresh(); } })),
        field('Rückkehr', dateInput(trip.ret, (v) => { if (v && v >= trip.depart) { trip.ret = v; refresh(); } })))),
      section('Reiseziele',
        ...chosen.map((d) => h('div', { class: 'row' }, icon('plane', 'icon accent'), h('span', { class: 'row-label' }, d!.name),
          h('button', { class: 'icon-button small', 'aria-label': 'Entfernen', onclick: () => { trip.destinations = trip.destinations.filter((x) => x !== d!.id); refresh(); } }, icon('close')))),
        h('button', { class: 'row link', onclick: () => navigate(destinationPicker()) }, icon('plus', 'icon accent'), chosen.length ? ' Weiteres Ziel hinzufügen' : ' Reiseziel auswählen'),
        toggleRow('Kreuzfahrt', 'Grippe- und COVID-Schutz werden zusätzlich geprüft', trip.cruise, (v) => { trip.cruise = v; refresh(); })),
      !valid ? h('p', { class: 'note pad' }, 'Bitte ein Reiseziel auswählen (bei Kreuzfahrten am besten alle Länder mit Landgängen).') : null,
      ...(valid ? persons.map((p) => personResult(p.id)) : []),
      valid ? notes() : null,
      h('p', { class: 'caption pad' }, 'Vereinfachte Orientierung nach gängigen reisemedizinischen Empfehlungen. Einreisebestimmungen und Risiken ändern sich – bitte 4 bis 6 Wochen vor der Reise reisemedizinisch beraten lassen (Hausarzt, Tropeninstitut). Die Reiseziele werden nicht gespeichert.'));
  },
});

function personResult(personId: string): HTMLElement {
  const p = store.person(personId)!;
  const r = travelCheck(p, store.list<Vaccination>('vaccinations'), { destinations: trip.destinations, depart: trip.depart, ret: trip.ret, cruise: trip.cruise }, today());
  const open = r.items.filter((i) => i.state !== 'ok' && i.need !== 'je nach Reise').length;
  return h('section', { class: 'person-card stack' },
    h('div', { class: 'person-head' }, h('div', { class: 'avatar' }, p.name.slice(0, 1).toUpperCase()),
      h('div', { class: 'grow' }, h('div', { class: 'headline' }, p.name), h('div', { class: 'caption' }, open ? `${open} ${open === 1 ? 'Punkt' : 'Punkte'} vor der Reise klären` : 'Empfohlene Impfungen vorhanden'))),
    ...(['empfohlen', 'Einreise prüfen', 'je nach Reise'] as TravelItem['need'][]).map((need) => {
      const items = r.items.filter((i) => i.need === need);
      if (!items.length) return null;
      const title = need === 'empfohlen' ? 'Empfohlen' : need === 'Einreise prüfen' ? 'Nachweis bei Einreise möglich' : 'Je nach Reiseart (ländlich, lange Aufenthalte, Tierkontakt)';
      return section(title, ...items.map((i) => h('button', { class: 'nav-row', onclick: () => { store.select(p.id); navigate(vaccinationForm({ personId: p.id })); } },
        h('div', { class: 'grow' }, h('div', { class: 'row-title' }, i.name), h('div', { class: 'caption' }, i.text + (i.why.length && i.why[0] !== 'alle Reisen' && trip.destinations.length > 1 ? ` (${i.why.join(', ')})` : ''))),
        badge(STATE[i.state].level, STATE[i.state].text))));
    }),
    r.shortNotice && open ? h('div', { class: 'banner warn' }, icon('clock', 'icon big'), h('p', { class: 'sub' }, `Bis zur Abreise sind es nur ${daysBetween(today(), trip.depart)} Tage. Manche Impfungen brauchen mehrere Termine oder etwas Vorlauf – bald ärztlich beraten lassen.`)) : null);
}

function notes(): HTMLElement | null {
  const chosen = trip.destinations.map(destination).filter((d) => !!d);
  const items: string[] = chosen.filter((d) => d!.note).map((d) => `${d!.name}: ${d!.note}`);
  if (chosen.some((d) => d!.malaria)) items.push('Malaria: In mindestens einem Reiseziel kommt Malaria vor (oft nur regional). Ob Tabletten zur Vorbeugung oder für den Notfall sinnvoll sind, bitte reisemedizinisch klären.');
  if (chosen.some((d) => d!.tropics)) items.push('Mückenschutz: Gegen Dengue, Chikungunya und Zika gibt es keinen oder nur eingeschränkten Impfschutz – Mückenschutzmittel, helle lange Kleidung.');
  if (trip.cruise) items.push('Kreuzfahrt: Magen-Darm-Infekte (Noroviren) verbreiten sich an Bord leicht – häufig Hände waschen.');
  items.push('Reiseapotheke und regelmäßige Medikamente in ausreichender Menge im Handgepäck mitnehmen; Impfpass nicht vergessen.');
  return card(h('div', { class: 'card-title' }, 'Hinweise zur Reise'), h('ul', { class: 'small' }, ...items.map((t) => h('li', null, t))),
    h('p', { class: 'caption' }, `Reisezeit ${formatDE(trip.depart)} bis ${formatDE(trip.ret)}. Ein Impfschutz zählt als „geschützt“, wenn er bis zur Rückkehr gilt.`));
}

function destinationPicker(): Page {
  let q = '';
  let listBox: HTMLElement;
  const fill = () => {
    const n = q.trim().toLowerCase();
    const hits = DESTINATIONS.filter((d) => !trip.destinations.includes(d.id) && (!n || d.name.toLowerCase().includes(n) || d.region.toLowerCase().includes(n)));
    listBox.replaceChildren(...REGIONS.filter((r) => hits.some((d) => d.region === r)).map((r) => section(r, ...hits.filter((d) => d.region === r).map((d) =>
      h('button', { class: 'row', onclick: () => { trip.destinations.push(d.id); back(); } }, h('span', { class: 'row-label' }, d.name))))));
  };
  return {
    id: 'destinations', title: 'Reiseziel',
    render() {
      listBox = h('div', { class: 'stack' });
      const search = h('input', { type: 'search', class: 'search', placeholder: 'Land oder Region suchen', value: q, oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; fill(); } });
      fill();
      return h('div', { class: 'page stack' }, search, listBox);
    },
  };
}
