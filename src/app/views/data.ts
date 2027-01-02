// Reiter „Daten“: Personen, Austausch zwischen den iPhones, Datenschutz, Hinweise, Löschen.
import { formatDE, isValidISO, todayISO } from '../../core/dates';
import type { Indication, Person, Sex } from '../../core/model';
import { INDICATIONS } from '../../core/vaccines';
import { excelPage } from './excel';
import { healthPage } from './health';
import { handoffFile, notfallSheets } from '../../core/handoff';
import { XLSX_MIME } from '../../shared/xlsxwrite';
import { h, icon, parseNumber } from '../dom';
import { DEFAULT_BACKUP_DAYS, message, store } from '../store';
import { platformAuthenticatorAvailable } from '../../shared/vault';
import { isPersisted, persistenceText } from '../../shared/persist';
import {
  Page, back, card, confirmDelete, dateInput, externalUI, field, flash, navRow, navigate, personLine, pickFile, refresh, section, selectInput, shareFile, textInput,
} from '../ui';
import { device, setupProblem } from '../../shared/device';

let onWiped: () => void = () => {};
export function setOnWiped(fn: () => void) { onWiped = fn; }

export const dataPage = (): Page => ({
  id: 'data', title: 'Daten', large: true,
  render() {
    const n = (c: Parameters<typeof store.list>[0]) => (store.data ? store.list(c).length : 0);
    const days = store.daysSinceBackup();
    return h('div', { class: 'page stack' },
      section('Personen',
        ...store.persons.map((p) => navRow([icon('person', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, p.name), h('div', { class: 'caption' }, personLine(p)))], () => navigate(personForm(p)))),
        h('button', { class: 'row link', onclick: () => navigate(personForm({})) }, icon('plus', 'icon accent'), ' Person hinzufügen')),
      section('Excel-Datei',
        navRow([icon('download', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Excel-Datei übernehmen oder sichern'),
          h('div', { class: 'caption' }, 'Z. B. „Gesundheit.xlsx“ in Google Drive – in beide Richtungen'))], () => navigate(excelPage()))),
      section('Apple Health & Withings',
        navRow([icon('heart', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Messwerte übernehmen'),
          h('div', { class: 'caption' }, 'Gewicht, Blutdruck, Ruhepuls und mehr aus der Export-Datei'))], () => navigate(healthPage()))),
      section('An andere Apps weitergeben',
        navRow([icon('share', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'An den Notfallordner'),
          h('div', { class: 'caption' }, 'Allergien, Vorerkrankungen, Medikamente und Hausarzt je Person'))], handOffNotfall),
        h('div', { class: 'row caption' }, 'Erstellt eine Excel-Datei. Per AirDrop oder „In Dateien sichern“ weitergeben und im Notfallordner unter „Daten → Excel-Datei übernehmen“ wählen. Dort ändert sie nur Personenangaben, sonst nichts.')),
      section('Zwischen den iPhones austauschen',
        navRow([icon('sync', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Austausch per AirDrop'),
          h('div', { class: 'caption' }, store.prefs.lastExchange ? `Zuletzt empfangen am ${formatDE(todayISO(new Date(store.prefs.lastExchange)))}` : 'Verschlüsselte Datei senden oder empfangen'))], () => navigate(exchangePage()))),
      section('Sicherung',
        navRow([icon('archive', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, 'Jetzt sichern'),
          h('div', { class: `caption ${store.backupDue() ? 'warn-text' : ''}` }, days === null ? 'Noch keine Sicherung erstellt' : `Letzte Sicherung ${days === 0 ? 'heute' : `vor ${days} ${days === 1 ? 'Tag' : 'Tagen'}`} (${formatDE(todayISO(new Date(store.prefs.lastBackup!)))})`))], () => navigate(exchangePage())),
        h('label', { class: 'field inline' }, h('span', { class: 'field-label grow' }, 'Erinnern nach'),
          selectInput([{ value: '14', label: '2 Wochen' }, { value: '30', label: '4 Wochen' }, { value: '60', label: '2 Monaten' }, { value: '90', label: '3 Monaten' }, { value: '0', label: 'nie' }],
            String(store.prefs.backupDays ?? DEFAULT_BACKUP_DAYS), (v) => { void store.setPrefs({ backupDays: Number(v) }); })),
        h('div', { class: 'row caption' }, 'Eine Sicherung ist die verschlüsselte Austauschdatei: per AirDrop ans andere iPhone senden (dann hat es eine vollständige Kopie) oder über „In Dateien sichern“ ablegen.')),
      securitySection(),
      section(`Gespeichert auf ${device.diesem}`,
        ...([['Impfungen', 'vaccinations'], ['Blut- und Messwerte', 'measurements'], ['Vorsorge-Einträge', 'checkups'], ['Medikamente', 'medications'],
          ['Diagnosen & Allergien', 'conditions'], ['Arztbesuche', 'visits'], ['Dokumente', 'documents']] as const)
          .map(([label, c]) => h('div', { class: 'row' }, h('span', { class: 'row-label' }, label), h('span', { class: 'row-value' }, String(n(c)))))),
      section(null, navRow([icon('info', 'icon accent'), h('span', { class: 'row-label' }, 'Hinweise, Quellen & Haftung')], () => navigate(infoPage()))),
      h('button', { class: 'secondary danger', onclick: wipeAll }, icon('trash'), ` Alle Daten von ${device.diesem} löschen`));
  },
});

// ---------- Person ----------

export function personForm(initial: Partial<Person>): Page {
  const d: Partial<Person> = { ...initial, indications: [...(initial.indications ?? [])] };
  const isNew = !initial.id;
  let error = '';
  return {
    id: 'person-form', title: isNew ? 'Neue Person' : d.name ?? 'Person',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          field('Name', textInput(d.name, (v) => { d.name = v; }, { autocapitalize: 'words', placeholder: 'Vorname' })),
          field('Geburtsdatum', dateInput(d.birthDate, (v) => { d.birthDate = v; }), 'Für altersabhängige Impf- und Vorsorgeempfehlungen.'),
          field('Geschlecht', selectInput([{ value: '', label: 'bitte wählen' }, { value: 'm', label: 'männlich' }, { value: 'w', label: 'weiblich' }], d.sex ?? '', (v) => { d.sex = (v || undefined) as Sex | undefined; }),
            'Für geschlechtsabhängige Referenzbereiche (z. B. Hämoglobin, Ferritin) und Vorsorge.'),
          field('Körpergröße in cm (optional)', textInput(d.heightCm ? String(d.heightCm) : '', (v) => { const n = parseNumber(v); d.heightCm = n && n > 50 && n < 250 ? Math.round(n) : undefined; }, { inputmode: 'numeric', placeholder: 'z. B. 178' }), 'Für die Berechnung des BMI.'))),
        section('Besondere Umstände (für Impfempfehlungen)', ...INDICATIONS.map((i) => h('label', { class: 'row toggle-row' },
          h('div', { class: 'grow' }, h('div', { class: 'row-title' }, i.label), h('div', { class: 'caption' }, i.detail)),
          h('input', { type: 'checkbox', class: 'toggle', checked: d.indications!.includes(i.id), onchange: (e: Event) => {
            const on = (e.target as HTMLInputElement).checked;
            d.indications = on ? [...d.indications!, i.id] : d.indications!.filter((x) => x !== i.id) as Indication[];
          } })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isNew ? 'Person anlegen' : 'Speichern'),
        !isNew ? h('button', { class: 'secondary danger', onclick: remove }, icon('trash'), ` ${d.name} mit allen Einträgen löschen`) : null);
    },
  };
  async function save() {
    if (!d.name?.trim()) { error = 'Bitte einen Namen angeben.'; refresh(); return; }
    if (d.birthDate && (!isValidISO(d.birthDate) || d.birthDate > todayISO())) { error = 'Bitte das Geburtsdatum prüfen.'; refresh(); return; }
    const saved = await store.upsert<Person>('persons', { id: d.id, name: d.name.trim(), birthDate: d.birthDate, sex: d.sex, heightCm: d.heightCm, indications: d.indications as Indication[] });
    if (isNew && store.persons.length === 1) store.select(saved.id);
    flash(isNew ? `${saved.name} angelegt` : 'Gespeichert');
    back();
  }
  async function remove() {
    if (!d.id || !confirmDelete(`${d.name} mit allen Impfungen, Werten und Vorsorge-Einträgen`)) return;
    await store.remove('persons', d.id);
    back();
  }
}

// ---------- Austausch ----------

export function exchangePage(): Page {
  let pw = store.prefs.exchangePassword ?? '';
  let remember = !!store.prefs.exchangePassword;
  let busy = false, info = '', error = '';
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    error = ''; info = '';
    if (pw.length < 8) { error = 'Das Austausch-Passwort braucht mindestens 8 Zeichen.'; refresh(); return; }
    busy = true; refresh();
    try {
      await store.rememberExchangePassword(remember ? pw : undefined);
      await fn();
    } catch (e) { error = message(e); }
    busy = false; refresh();
  };

  // Teilen geht in Safari nur direkt nach einem Tipp. Dauert das Verschlüsseln zu lange, ist die Datei danach fertig
  // und ein zweiter Tipp teilt sie sofort.
  let ready: File | undefined;
  const share = async (file: File) => {
    externalUI.since = Date.now();
    try {
      await navigator.share({ files: [file], title: 'Gesundheit – Austausch' });
      ready = undefined;
      await store.markBackedUp();
      info = 'Datei gesendet bzw. gesichert. Auf dem anderen iPhone in der Gesundheits-App unter „Daten → Austausch“ empfangen.';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') { ready = file; info = 'Die Datei ist fertig verschlüsselt. Bitte noch einmal auf „Datei senden“ tippen.'; }
      else if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
    } finally { externalUI.since = 0; }
  };
  const send = () => {
    if (ready && !busy) { const f = ready; error = ''; void share(f).then(refresh, (e) => { error = message(e); refresh(); }); return; }
    return run(async () => {
      const text = await store.exportExchange(pw);
      const name = `gesundheit-${todayISO()}.json`;
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) await share(file);
      else {
        const url = URL.createObjectURL(file);
        const a = h('a', { href: url, download: name }) as HTMLAnchorElement;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        await store.markBackedUp();
        info = 'Datei wurde gespeichert.';
      }
    });
  };

  // Die Dateiauswahl muss sofort im Tipp geöffnet werden: Nach einem „await“ (hier: Passwort merken) ignoriert Safari
  // das Öffnen – es passierte nichts und die Knöpfe blieben grau. Deshalb erst auswählen, danach Passwort merken und einlesen.
  const receive = () => {
    if (busy) return;
    error = ''; info = '';
    if (pw.length < 8) { error = 'Das Austausch-Passwort braucht mindestens 8 Zeichen.'; refresh(); return; }
    // Ohne Typ-Filter: iOS graut per AirDrop empfangene .json-Dateien in „Dateien“ sonst je nach Herkunft aus
    void pickFile('').then((file) => {
      if (!file) return;
      return run(async () => {
        const text = await file.text();
        if (!/^\s*\{/.test(text)) throw new Error(`„${file.name}“ ist keine Austauschdatei der Gesundheits-App. Bitte die per AirDrop empfangene Datei „gesundheit-….json“ wählen.`);
        const stats = await store.importExchange(text, pw);
        const parts = [stats.added ? `${stats.added} neu` : '', stats.updated ? `${stats.updated} aktualisiert` : '', stats.deleted ? `${stats.deleted} gelöscht` : ''].filter(Boolean);
        info = parts.length ? `Übernommen: ${parts.join(', ')}.` : 'Alles war schon auf dem neuesten Stand.';
        info += ' Die Datei kann jetzt in der Dateien-App gelöscht werden.';
      });
    });
  };

  return {
    id: 'exchange', title: 'Austausch',
    render() {
      const pwInput = h('input', { type: 'password', class: 'text', value: pw, placeholder: 'Austausch-Passwort (mind. 8 Zeichen)', autocomplete: 'off',
        oninput: (e: Event) => { pw = (e.target as HTMLInputElement).value; ready = undefined; } });
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, 'So bleiben beide iPhones auf demselben Stand'),
          h('ol', { class: 'small' },
            h('li', null, 'Einmal gemeinsam ein Austausch-Passwort festlegen und auf beiden iPhones gleich eintragen.'),
            h('li', null, 'Wer etwas eingetragen hat: „Datei senden“ → AirDrop → anderes iPhone.'),
            h('li', null, 'Auf dem anderen iPhone die Datei sichern („In Dateien sichern“), dann hier „Datei empfangen“.')),
          h('p', { class: 'caption' }, 'Beide Stände werden zusammengeführt – nichts wird überschrieben, nur Neueres übernommen. Auch Löschungen werden übertragen.')),
        card(h('div', { class: 'form' }, field('Austausch-Passwort', pwInput),
          h('label', { class: 'row plain toggle-row' }, h('span', { class: 'grow' }, `Auf ${device.diesem} merken (verschlüsselt)`),
            h('input', { type: 'checkbox', class: 'toggle', checked: remember, onchange: (e: Event) => { remember = (e.target as HTMLInputElement).checked; } })))),
        error ? h('p', { class: 'error' }, error) : null,
        info ? h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('p', { class: 'sub' }, info)) : null,
        h('button', { class: 'primary', disabled: busy || !store.persons.length, onclick: send }, icon('share'), busy ? ' Bitte warten …' : ' Datei senden'),
        h('button', { class: 'secondary', disabled: busy, onclick: receive }, icon('download'), ' Datei empfangen'),
        card(h('div', { class: 'card-title' }, 'Datenschutz beim Austausch'),
          h('ul', { class: 'small' },
            h('li', null, 'Die Datei ist mit AES-256 verschlüsselt; ohne das Austausch-Passwort ist sie nicht lesbar.'),
            h('li', null, 'AirDrop überträgt direkt von iPhone zu iPhone, ohne Server.'),
            h('li', null, 'Bitte nicht per E-Mail oder Cloud verschicken und die Datei nach dem Empfang löschen.'),
            h('li', null, 'Die Datei ist zugleich eine Sicherung: z. B. über „In Dateien sichern“ ablegen – sie ist nur mit dem Passwort lesbar. Dokumente (Fotos, PDFs) sind enthalten.'),
            h('li', null, 'Das Austausch-Passwort gut merken: Ohne es lässt sich eine Sicherung nicht wiederherstellen.'))));
    },
  };
}

// ---------- Datenschutz ----------

function securitySection(): HTMLElement {
  const body = h('div', { class: 'group-body' },
    h('div', { class: 'row plain' }, icon('phone', 'icon accent'), `Daten nur auf ${device.diesem}, verschlüsselt (AES-256)`),
    h('div', { class: 'row plain' }, icon('wifioff', 'icon accent'), 'Kein Netzwerkzugriff, keine Cloud, kein Tracking'));
  void store.vault.methods().then(async (m) => {
    body.append(h('div', { class: 'row plain' }, icon(device.icon, 'icon accent'), `Sperre bei jedem Öffnen: ${[m.passkey ? device.bio : '', m.password ? 'Passwort' : ''].filter(Boolean).join(' oder ')}`));
    body.append(h('div', { class: 'row caption' }, persistenceText(await isPersisted())));
    if (!m.password) body.append(h('button', { class: 'row link', onclick: addPassword }, icon('key', 'icon accent'), ` Zusätzlich ein Passwort festlegen (falls ${device.bio} nicht geht)`));
    if (!m.passkey && await platformAuthenticatorAvailable()) {
      body.append(h('button', { class: 'row link', onclick: async () => {
        try { await store.vault.setUpWithPasskey(); alert(`${device.bio} ist eingerichtet.`); refresh(); }
        catch (e) { alert(setupProblem(e, true) ?? `${device.bio} konnte nicht eingerichtet werden.`); }
      } }, icon(device.icon, 'icon accent'), ` ${device.bio} einrichten`));
    }
  });
  return h('section', { class: 'group' }, h('h2', { class: 'group-title' }, 'Datenschutz'), body);
}

async function addPassword() {
  const pw = prompt('Neues Passwort (mind. 8 Zeichen):');
  if (!pw) return;
  if (pw.length < 8) { alert('Das Passwort muss mindestens 8 Zeichen haben.'); return; }
  if (prompt('Passwort wiederholen:') !== pw) { alert('Die Passwörter stimmen nicht überein.'); return; }
  await store.vault.setUpWithPassword(pw);
  alert('Passwort ist eingerichtet.');
  refresh();
}

async function wipeAll() {
  if (!confirm(`Alle Daten von ${device.diesem} löschen?\n\nPersonen, Impfungen, Werte, Vorsorge und die Schlüssel werden entfernt. Das andere iPhone ist davon nicht betroffen.`)) return;
  if (!confirm('Wirklich alles löschen? Das lässt sich nicht rückgängig machen.')) return;
  await store.wipe();
  onWiped();
}

// ---------- Hinweise ----------

const infoPage = (): Page => ({
  id: 'info', title: 'Hinweise',
  render() {
    const p = (t: string) => h('p', { class: 'sub' }, t);
    return h('div', { class: 'page stack prose' },
      card(h('h4', null, 'Keine ärztliche Beratung'), p('Die App ordnet eure Einträge nach allgemeinen Empfehlungen ein. Sie stellt keine Diagnose und ersetzt kein Gespräch mit der Ärztin oder dem Arzt. Auffällige Werte und Impfentscheidungen bitte immer ärztlich besprechen.')),
      card(h('h4', null, 'Impfungen'), p('Grundlage sind die Empfehlungen der Ständigen Impfkommission (STIKO) für Erwachsene, Stand 2025/2026. Empfehlungen ändern sich; die App wird bei Bedarf aktualisiert. Reiseimpfungen werden nur grob bewertet – vor Reisen reisemedizinisch beraten lassen.')),
      card(h('h4', null, 'Blut- und Messwerte'), p('Gibt es auf dem Befund einen Referenzbereich, nutzt die App diesen. Sonst verwendet sie übliche Richtwerte für Erwachsene, die je nach Labor und Messmethode etwas abweichen können. Für Blutdruck, Blutzucker, HbA1c, Cholesterin, Vitamin D, Nierenfunktion und BMI gelten medizinische Stufen (z. B. „Bluthochdruck Grad 1“).'),
        p('Gängige Einheiten werden umgerechnet (z. B. mmol/l ↔ mg/dl), damit Werte aus verschiedenen Laboren vergleichbar sind.')),
      card(h('h4', null, 'Vorsorge'), p('Orientierung an den gesetzlichen Früherkennungsprogrammen in Deutschland. Privat Versicherte erhalten diese Untersuchungen in der Regel ebenfalls. Ärztlich empfohlene Termine haben Vorrang.')),
      card(h('h4', null, 'Datenschutz'), p(`Alle Daten liegen verschlüsselt (AES-256-GCM) nur auf ${device.diesem}. Die App hat keinerlei Netzwerkzugriff (per Content-Security-Policy gesperrt), keine Analyse-Tools und keinen Server. Entsperrt wird mit ${device.bio} (Passkey) oder Passwort. Beim Verlassen der App wird sofort gesperrt.`),
        p('Wird das App-Symbol vom Home-Bildschirm gelöscht, sind die Daten weg. Deshalb regelmäßig mit dem anderen iPhone austauschen – dann hat jedes iPhone eine vollständige Kopie.')));
  },
});

function handOffNotfall() {
  try {
    const file = new File([handoffFile(notfallSheets(store.data!, todayISO())) as BlobPart], 'Gesundheit für Notfallordner.xlsx', { type: XLSX_MIME });
    void shareFile(file, 'Gesundheit für Notfallordner').then((r) => {
      if (r !== 'cancelled') flash('Datei erstellt');
    }, (e) => alert('Weitergeben nicht möglich: ' + message(e)));
  } catch (e) { alert('Datei konnte nicht erstellt werden: ' + message(e)); }
}
