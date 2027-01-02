// Reiter „Übersicht“: je Person das Wichtigste auf einen Blick – offene Punkte, Impfstatus, letzte Werte.
import { checkupStatus } from '../../core/checkups';
import { ageOn, formatDE, relative } from '../../core/dates';
import { formatValue } from '../../core/analytes';
import type { Checkup, Condition, Medication, Person, Vaccination, Visit } from '../../core/model';
import { Todo, reportsOf, seriesOf, todosOf } from '../../core/summary';
import { vaccinationStatus } from '../../core/vaccines';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, badge, card, navRow, navigate, section, today } from '../ui';
import { checkupPage, checkupForm } from './checkups';
import { exchangePage, personForm } from './data';
import { excelPage } from './excel';
import { diseasePage, vaccinationForm } from './vaccines';
import { addValuesMenu, analytePage } from './values';
import { isActiveCondition, isCurrentMed, visitForm } from './records';
import { device } from '../../shared/device';

export const overviewPage = (): Page => ({
  id: 'overview', title: 'Gesundheit', large: true,
  render() {
    const persons = store.persons;
    if (!persons.length) return welcome();
    return h('div', { class: 'page stack' }, backupBanner(), ...persons.map(personCard),
      h('p', { class: 'caption pad' }, 'Die App wertet eure Einträge nach allgemeinen Empfehlungen aus (STIKO, Früherkennungsprogramme, übliche Referenzbereiche). Sie ersetzt keine ärztliche Beratung.'));
  },
});

/** Erinnerung an die Sicherung: Ohne Sicherung wären die Daten beim Löschen der App oder Verlust des iPhones weg. */
function backupBanner(): HTMLElement | null {
  if (!store.backupDue()) return null;
  const days = store.daysSinceBackup();
  return h('button', { class: 'banner warn backup-banner', onclick: () => navigate(exchangePage()) }, icon('archive', 'icon big'),
    h('div', { class: 'grow' }, h('div', { class: 'strong' }, days === null ? 'Noch keine Sicherung' : `Letzte Sicherung vor ${days} Tagen`),
      h('p', { class: 'sub' }, `Die Daten liegen nur auf ${device.diesem}. Jetzt eine verschlüsselte Sicherung per AirDrop ans andere iPhone senden oder in „Dateien“ sichern.`)),
    icon('back', 'icon chevron'));
}

function welcome(): HTMLElement {
  return h('div', { class: 'page stack' },
    card(h('div', { class: 'lock-hero' }, icon('heart', 'icon hero')),
      h('h2', { class: 'center' }, 'Willkommen'),
      h('p', { class: 'sub center' }, `Hier sammelt ihr Impfungen, Blutwerte, Messwerte und Vorsorgetermine – verschlüsselt nur auf ${device.diesem}.`)),
    h('button', { class: 'primary', onclick: () => navigate(personForm({})) }, icon('plus'), ' Erste Person anlegen'),
    h('button', { class: 'secondary', onclick: () => navigate(excelPage()) }, icon('download'), ' Aus Excel-Datei übernehmen'),
    h('button', { class: 'secondary', onclick: () => navigate(exchangePage()) }, icon('sync'), ' Daten vom anderen iPhone übernehmen'),
    h('p', { class: 'caption pad' }, 'Liegen eure Daten schon in einer Excel-Datei (z. B. „Gesundheit.xlsx“ in Google Drive), übernehmt sie direkt. Sind auf dem anderen iPhone schon Daten erfasst: dort unter „Daten → Austausch“ die Datei per AirDrop senden und hier übernehmen.'));
}

function personCard(p: Person): HTMLElement {
  const data = store.data!;
  const t = today();
  const todos = todosOf(p, data, t);
  const vax = vaccinationStatus(p, store.list<Vaccination>('vaccinations'), t).filter((s) => s.recommended || s.doses.length);
  const vaxOk = vax.filter((s) => s.level === 'ok').length;
  const vaxOpen = vax.filter((s) => ['due', 'soon', 'open'].includes(s.level) && s.recommended).length;
  const chk = checkupStatus(p, store.list<Checkup>('checkups'), t).filter((s) => s.applicable);
  const chkOpen = chk.filter((s) => ['due', 'soon', 'open'].includes(s.level)).length;
  const series = seriesOf(p, data);
  const reports = reportsOf(p, data).filter((r) => r.items.some((m) => !['bp_sys', 'bp_dia', 'pulse', 'weight', 'bmi', 'waist', 'spo2', 'bodyfat', 'muscle'].includes(m.analyteId)));
  const abnormal = series.filter((s) => s.evaluation.level === 'warn' || s.evaluation.level === 'bad').length;
  const latest = (id: string) => series.find((s) => s.analyteId === id);
  const sys = latest('bp_sys'), dia = latest('bp_dia'), weight = latest('weight'), bmiS = latest('bmi');
  const vitals = [
    sys && dia ? `Blutdruck ${formatValue(sys.evaluation.value!, 0)}/${formatValue(dia.evaluation.value!, 0)}` : '',
    weight ? `${formatValue(weight.evaluation.value!, 1)} kg` : '',
    bmiS ? `BMI ${formatValue(bmiS.evaluation.value!, 1)}` : '',
  ].filter(Boolean);
  const go = (page: Page) => { store.select(p.id); navigate(page); };
  return h('section', { class: 'person-card stack' },
    h('div', { class: 'person-head' }, h('div', { class: 'avatar' }, p.name.slice(0, 1).toUpperCase()),
      h('div', { class: 'grow' }, h('div', { class: 'headline' }, p.name), h('div', { class: 'caption' }, p.birthDate ? `${ageOn(p.birthDate, t)} Jahre` : 'Geburtsdatum fehlt'))),
    h('div', { class: 'tiles three' },
      tile('Impfungen', vax.length ? `${vaxOk}/${vax.length}` : '–', vaxOpen ? `${vaxOpen} offen` : vax.length ? 'alles aktuell' : 'noch nichts erfasst', vaxOpen ? 'warn' : 'ok', 'syringe', () => { store.select(p.id); switchTab('vaccines'); }),
      tile('Vorsorge', chk.length ? String(chk.length - chkOpen) + '/' + chk.length : '–', chkOpen ? `${chkOpen} offen` : 'alles erledigt', chkOpen ? 'warn' : 'ok', 'stethoscope', () => { store.select(p.id); switchTab('checkups'); }),
      tile('Blutwerte', reports.length ? formatDE(reports[0].date).replace(/\.(\d{2})(\d{2})$/, '.$2') : '–', reports.length ? (abnormal ? `${abnormal} auffällig` : 'unauffällig') : 'noch kein Befund', abnormal ? 'warn' : 'ok', 'drop', () => { store.select(p.id); switchTab('values'); })),
    vitals.length ? h('div', { class: 'vitals-line caption' }, icon('heart', 'icon tiny'), ' ', vitals.join(' · '), sys ? ` (${relative(sys.latest.date, t)})` : '') : null,
    recordLine(p),
    todos.length ? section('Zu erledigen', ...todos.slice(0, 5).map((td) => todoRow(td, p, go)), todos.length > 5 ? h('div', { class: 'row caption' }, `… und ${todos.length - 5} weitere (siehe Reiter)`) : null)
      : h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('div', { class: 'strong' }, 'Nichts zu erledigen')),
    h('div', { class: 'chips' },
      h('button', { class: 'pill', onclick: () => go(vaccinationForm({ personId: p.id })) }, '+ Impfung'),
      h('button', { class: 'pill', onclick: () => { store.select(p.id); addValuesMenu(p.id); } }, '+ Werte'),
      h('button', { class: 'pill', onclick: () => go(checkupForm({ personId: p.id })) }, '+ Vorsorge')));
}

/** Allergien und aktuelle Medikamente in einer Zeile – führt zur Akte. */
function recordLine(p: Person): HTMLElement | null {
  const t = today();
  const allergies = store.list<Condition>('conditions').filter((c) => c.personId === p.id && c.kind === 'allergie' && isActiveCondition(c, t));
  const meds = store.list<Medication>('medications').filter((m) => m.personId === p.id && isCurrentMed(m, t));
  if (!allergies.length && !meds.length) return null;
  return h('button', { class: 'record-line', onclick: () => { store.select(p.id); switchTab('records'); } },
    allergies.length ? h('span', { class: 'warn-text' }, icon('allergy', 'icon tiny'), ` Allergie: ${allergies.map((c) => c.name).join(', ')}`) : null,
    meds.length ? h('span', { class: 'caption' }, icon('pill', 'icon tiny'), ` ${meds.map((m) => m.name).join(', ')}`) : null);
}

function tile(label: string, value: string, detail: string, level: 'ok' | 'warn', iconName: string, onclick: () => void): HTMLElement {
  return h('button', { class: 'tile', onclick },
    h('div', { class: 'tile-label' }, icon(iconName, 'icon tiny'), ' ', label),
    h('div', { class: 'tile-value' }, value),
    h('div', { class: `tile-detail ${level === 'warn' ? 'warn-text' : ''}` }, detail));
}

function todoRow(t: Todo, p: Person, go: (page: Page) => void): HTMLElement {
  const kind = { impfung: 'syringe', vorsorge: 'stethoscope', wert: 'drop', trend: 'trendUp', termin: 'calendar' }[t.kind];
  const open = () => {
    if (t.kind === 'impfung') return diseasePage(p.id, t.ref);
    if (t.kind === 'vorsorge') return checkupPage(p.id, t.ref);
    if (t.kind === 'termin') { const v = store.list<Visit>('visits').find((x) => x.id === t.ref); return v ? visitForm(v) : null; }
    return analytePage(p.id, t.ref);
  };
  const label = t.kind === 'trend' ? 'Trend' : t.kind === 'termin' ? 'Termin' : undefined;
  return navRow([icon(kind, 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, t.title), h('div', { class: 'caption' }, t.detail)), badge(t.kind === 'termin' ? 'later' : t.level, label)], () => { const pg = open(); if (pg) go(pg); });
}

let tabSwitcher: (tab: string) => void = () => {};
export function setTabSwitcher(fn: (tab: string) => void) { tabSwitcher = fn; }
const switchTab = (tab: string) => tabSwitcher(tab);
