// Termine in den Kalender: erzeugt eine .ics-Datei, die iOS direkt in den Kalender übernimmt.
// Standardmäßig ohne Gesundheitsdetails im Titel, weil Kalender oft in iCloud oder Google synchronisiert werden.
import { formatDE, relative } from '../../core/dates';
import { buildICS, upcomingEvents } from '../../core/ics';
import { h, icon } from '../dom';
import { message, store } from '../store';
import { Page, card, downloadFile, empty, refresh, section, shareFile, today, toggleRow } from '../ui';

export const calendarPage = (): Page => {
  const skip = new Set<string>();
  let info = '', error = '';
  return {
    id: 'calendar', title: 'Kalender',
    render() {
      const neutral = store.prefs.calendarNeutral ?? true;
      const events = upcomingEvents(store.persons, store.data!, today());
      const chosen = events.filter((e) => !skip.has(e.uid));
      const file = () => new File([buildICS(chosen, neutral)], 'gesundheit-termine.ics', { type: 'text/calendar' });
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'Erinnerungen im iPhone-Kalender'),
          h('p', { class: 'small' }, 'Fällige Impfungen, Vorsorge-Untersuchungen und vereinbarte Arzttermine der nächsten zwei Jahre als ganztägige Termine mit Erinnerung um 9 Uhr. Bereits Fälliges erscheint in einer Woche als Erinnerung, einen Termin zu vereinbaren.')),
        section('Datenschutz',
          toggleRow('Ohne Gesundheitsdetails', 'Titel nur „Gesundheit: Termin prüfen (Name)“ – Details stehen in der App', neutral, (v) => { void store.setPrefs({ calendarNeutral: v }); }),
          h('div', { class: 'row caption' }, neutral
            ? 'Empfohlen: Kalender werden oft über iCloud oder Google synchronisiert. So verlassen keine Gesundheitsdaten das iPhone.'
            : 'Achtung: Titel und Beschreibung (z. B. „Impfung: Gürtelrose“) landen im Kalender und werden ggf. in iCloud oder Google gespeichert.')),
        events.length ? section(`Termine (${chosen.length} von ${events.length} ausgewählt)`, ...events.map((e) => h('label', { class: 'row toggle-row' },
          h('div', { class: 'grow' }, h('div', { class: 'row-title' }, `${e.personName}: ${e.title}`),
            h('div', { class: `caption ${e.overdue ? 'warn-text' : ''}` }, e.overdue ? `überfällig – Erinnerung am ${formatDE(e.date)}` : `${formatDE(e.date)} (${relative(e.date, today())})`)),
          h('input', { type: 'checkbox', class: 'toggle', checked: !skip.has(e.uid), onchange: (ev: Event) => { if ((ev.target as HTMLInputElement).checked) skip.delete(e.uid); else skip.add(e.uid); refresh(); } }))))
          : empty('In den nächsten zwei Jahren steht nichts an – oder es fehlen noch Einträge.'),
        error ? h('p', { class: 'error' }, error) : null,
        info ? h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('p', { class: 'sub' }, info)) : null,
        chosen.length ? h('button', { class: 'primary', onclick: () => {
          error = '';
          try { downloadFile(file()); info = 'iOS fragt jetzt, ob die Termine in den Kalender übernommen werden sollen („Alle hinzufügen“).'; } catch (e) { error = message(e); }
          refresh();
        } }, icon('calendar'), ' Zum Kalender hinzufügen') : null,
        chosen.length ? h('button', { class: 'secondary', onclick: async () => {
          error = '';
          try { if (await shareFile(file(), 'Gesundheit – Termine') === 'shared') info = 'Datei geteilt. In der Dateien-App antippen, um die Termine in den Kalender zu übernehmen.'; } catch (e) { error = message(e); }
          refresh();
        } }, icon('share'), ' Über das Teilen-Menü') : null,
        h('p', { class: 'caption pad' }, 'Falls „Zum Kalender hinzufügen“ nichts anzeigt: „Über das Teilen-Menü“ → „In Dateien sichern“ und die Datei in der Dateien-App antippen. Erneutes Übernehmen kann doppelte Termine erzeugen – alte Termine vorher im Kalender löschen.'));
    },
  };
};
