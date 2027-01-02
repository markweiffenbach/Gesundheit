// „Aus Apple Health oder Withings übernehmen“: Export-Datei lesen, Vorschau zeigen, erst nach Bestätigung speichern.
import { analyte, formatValue } from '../../core/analytes';
import { ISODate, addYears, formatDE } from '../../core/dates';
import { HealthFile, HealthPlan, IMPORTED, Interval, SOURCE_NAME, isFromHealth, planHealthImport, readHealthFile } from '../../core/healthimport';
import type { Measurement } from '../../core/model';
import { device } from '../../shared/device';
import { h, icon } from '../dom';
import { message, store } from '../store';
import { Page, back, card, confirmDelete, field, flash, personSelect, pickFile, refresh, section, selectInput, today, toggleRow } from '../ui';

const PERIODS = [{ value: '1', label: 'Letzte 12 Monate' }, { value: '2', label: 'Letzte 2 Jahre' }, { value: '5', label: 'Letzte 5 Jahre' }, { value: '0', label: 'Alles' }];
const INTERVALS: { value: Interval; label: string }[] = [{ value: 'd', label: 'Ein Wert pro Tag' }, { value: 'w', label: 'Ein Wert pro Woche' }, { value: 'm', label: 'Ein Wert pro Monat' }];
const count = (n: number, one: string, many: string) => `${n.toLocaleString('de-DE')} ${n === 1 ? one : many}`;

export function healthPage(): Page {
  let file: HealthFile | null = null, plan: HealthPlan | null = null;
  let fileName = '', error = '', done = '', busy = false;
  let personId = store.selected?.id ?? '', years = '2', interval: Interval = 'w', restore = false;
  const progress = h('span', null, '');

  const replan = () => {
    if (!file || !store.data) { plan = null; return; }
    const from: ISODate | undefined = years === '0' ? undefined : addYears(today(), -Number(years));
    plan = planHealthImport(file, { personId, interval, from, restore }, store.data, today());
  };
  const change = (fn: () => void) => { fn(); restore = false; replan(); refresh(); };

  // Ohne Typ-Filter, damit Dateien aus iCloud und anderen Ablagen nicht ausgegraut sind
  const choose = () => {
    if (busy) return;
    error = ''; done = '';
    void pickFile('').then(async (f) => {
      if (!f) return;
      busy = true; file = null; plan = null; fileName = f.name; progress.textContent = '0 %';
      refresh();
      try {
        const read = await readHealthFile(f, (x) => { progress.textContent = `${Math.round(x * 100)} %`; });
        if (!store.data) return; // inzwischen gesperrt
        file = read;
        const match = read.birthDate ? store.persons.filter((p) => p.birthDate === read.birthDate) : [];
        if (match.length === 1) personId = match[0].id;
        restore = false;
        replan();
      } catch (e) { error = message(e); }
      busy = false; refresh();
    });
  };

  const apply = async () => {
    if (!plan || busy) return;
    busy = true; refresh();
    try {
      await store.applyMeasurements(plan.upserts, plan.removals);
      done = `${count(plan.upserts.length, 'Wert', 'Werte')} für ${store.person(personId)?.name ?? ''} übernommen.`;
      flash('Übernommen');
      file = null; plan = null;
    } catch (e) { error = message(e); }
    busy = false; refresh();
  };

  return {
    id: 'health', title: 'Apple Health & Withings',
    render() {
      const persons = store.persons;
      if (!persons.length) return h('div', { class: 'page stack' }, card(h('p', { class: 'small' }, 'Lege zuerst unter „Daten“ eine Person an.')));
      if (!store.person(personId)) personId = persons[0].id;
      const person = store.person(personId)!;
      const p = plan, f = file;
      const wrongPerson = f?.birthDate && person.birthDate && f.birthDate !== person.birthDate;
      const old = store.list<Measurement>('measurements').filter((m) => m.personId === personId && isFromHealth(m.id));
      const nothing = p && !p.upserts.length && !p.removals.length;
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'So kommst du an die Datei'),
          h('p', { class: 'small' }, h('strong', null, 'Apple Health: '), 'Health-App → Profilbild → „Alle Gesundheitsdaten exportieren“ → „In Dateien sichern“. Das Erstellen kann einige Minuten dauern.'),
          h('p', { class: 'small' }, h('strong', null, 'Withings: '), 'Withings-App → Profil → Einstellungen → „Alle Gesundheitsdaten exportieren“. Der Link kommt per E-Mail; die Datei in „Dateien“ sichern.'),
          h('p', { class: 'caption' }, `Die ZIP-Datei direkt auswählen, nicht entpacken. Sie wird nur auf ${device.diesem} gelesen.`)),
        h('button', { class: p ? 'secondary' : 'primary', disabled: busy, onclick: choose }, icon('download'), ' Export-Datei auswählen'),
        busy && !p ? h('p', { class: 'note', role: 'status' }, 'Datei wird gelesen: ', progress, '. Bitte die App geöffnet lassen.') : null,
        error ? h('p', { class: 'error' }, error) : null,
        done ? h('p', { class: 'note' }, icon('checkCircle', 'icon green'), ' ', done, ' Wenn ihr die Excel-Datei als Master nutzt: jetzt unter „Daten → Excel-Datei“ neu sichern. Sonst entfernt die alte Datei diese Werte beim nächsten Übernehmen wieder.') : null,
        f ? card(h('div', { class: 'form' },
          persons.length > 1 ? field('Für wen sind die Daten?', personSelect(personId, (v) => change(() => { personId = v; }))) : null,
          field('Zeitraum', selectInput(PERIODS, years, (v) => change(() => { years = v; }))),
          field('Messungen zusammenfassen', selectInput(INTERVALS, interval, (v) => change(() => { interval = v as Interval; })), 'Gespeichert wird jeweils der Mittelwert.'))) : null,
        wrongPerson ? h('div', { class: 'banner warn' }, icon('alert', 'icon big'),
          h('div', { class: 'grow' }, h('div', { class: 'strong' }, 'Passt die Person?'),
            h('p', { class: 'sub' }, `In der Datei steht das Geburtsdatum ${formatDE(f!.birthDate!)}, bei ${person.name} ist ${formatDE(person.birthDate!)} eingetragen.`))) : null,
        p ? section(`Vorschau: ${fileName}`,
          h('div', { class: 'row caption' }, `${SOURCE_NAME[f!.source]} → ${person.name}`),
          ...p.stats.map((s) => {
            const parts = [s.added ? `${s.added} neu` : '', s.updated ? `${s.updated} geändert` : '', s.unchanged ? `${s.unchanged} unverändert` : ''].filter(Boolean).join(' · ');
            return h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'row-title' }, analyte(s.analyteId)?.short ?? analyte(s.analyteId)?.name ?? s.analyteId),
              h('div', { class: 'caption' }, `${parts} (aus ${count(s.readings, 'Messung', 'Messungen')}, ab ${formatDE(s.first)})`)),
            h('div', { class: 'value-cell' }, h('div', { class: 'value' }, `${formatValue(s.latest.value!, IMPORTED[s.analyteId].decimals)} ${s.latest.unit}`), h('div', { class: 'caption' }, formatDE(s.latest.date))));
          }),
          !p.stats.length ? h('div', { class: 'row small' }, 'Keine passenden Messungen in diesem Zeitraum.') : null,
          p.removals.length ? h('div', { class: 'row caption' }, `${count(p.removals.length, 'früher übernommener Wert wird', 'früher übernommene Werte werden')} durch die neue Zusammenfassung ersetzt.`) : null,
          p.covered ? h('div', { class: 'row caption' }, `${count(p.covered, 'Wert', 'Werte')} ausgelassen: Für diese Zeit gibt es schon Einträge (andere Quelle oder von Hand).`) : null,
          p.edited ? h('div', { class: 'row caption' }, `${count(p.edited, 'Wert', 'Werte')} ausgelassen: in der App oder in Excel geändert.`) : null,
          p.deleted || restore ? toggleRow('Gelöschte Werte wieder aufnehmen', p.deleted ? `${count(p.deleted, 'Wert wurde', 'Werte wurden')} in der App gelöscht und ${p.deleted === 1 ? 'bleibt' : 'bleiben'} es.` : null, restore, (on) => { restore = on; replan(); refresh(); }) : null,
          f!.rejected ? h('div', { class: 'row caption' }, `${count(f!.rejected, 'Messung', 'Messungen')} nicht lesbar oder unplausibel – übersprungen.`) : null,
          ...f!.warnings.map((w) => h('div', { class: 'row small' }, icon('alert', 'icon orange'), h('span', { class: 'grow' }, w)))) : null,
        p ? (nothing ? h('p', { class: 'note' }, 'Es gibt nichts Neues zu übernehmen.')
          : h('button', { class: 'primary', disabled: busy, onclick: apply }, busy ? 'Wird übernommen …' : `Für ${person.name} übernehmen`)) : null,
        p ? h('button', { class: 'secondary', disabled: busy, onclick: () => { file = null; plan = null; refresh(); } }, 'Abbrechen') : null,
        done ? h('button', { class: 'secondary', onclick: back }, 'Fertig') : null,
        h('p', { class: 'caption pad' }, 'Übernommen werden Gewicht, Körperfett, Muskelmasse (nur Withings), Taillenumfang (nur Apple), Blutdruck, Ruhepuls und Sauerstoffsättigung. Schritte, Schlaf, EKG und der laufende Puls der Uhr bleiben außen vor.'),
        old.length && !p && !busy ? h('button', { class: 'secondary danger', onclick: async () => {
          if (!confirmDelete(`Alle ${old.length} aus Apple Health und Withings übernommenen Werte von ${person.name}`)) return;
          await store.applyMeasurements([], old.map((m) => m.id));
          done = ''; flash('Entfernt'); refresh();
        } }, icon('trash'), ` Übernommene Werte von ${person.name} entfernen`) : null);
    },
  };
}
