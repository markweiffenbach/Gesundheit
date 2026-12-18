// Arztbericht: höchstens zwei DIN-A4-Seiten pro Person zum Ausdrucken oder als PDF (über die Druckfunktion von iOS –
// im Druckmenü oben auf „Teilen“ tippen, um ein PDF zu sichern). Es wird nichts hochgeladen.
// Aufbau und Druck kommen aus dem gemeinsamen Baustein shared/print.ts (wie in den anderen Apps).
import { analyteName, decimalsOf, formatRange, formatTarget, formatValue, analyte, evaluate, Evaluation } from '../../core/analytes';
import { checkupStatus } from '../../core/checkups';
import { addYears, ageOn, formatDE } from '../../core/dates';
import type { Checkup, Condition, Measurement, Medication, Person, Vaccination, Visit } from '../../core/model';
import { Series, seriesOf } from '../../core/summary';
import { detectTrend } from '../../core/trends';
import { vaccinationLabel, vaccinationStatus, VAX_LEVEL_TEXT } from '../../core/vaccines';
import { sparkline } from '../charts';
import { h, icon } from '../dom';
import { store } from '../store';
import { Page, empty, externalUI, refresh, today, toggleRow } from '../ui';
import { isActiveCondition, isCurrentMed } from './records';
import { block as psBlock, note, printSheet, sheet, table as psTable } from '../../shared/print';

/** Obergrenzen, damit der Bericht auf zwei Seiten passt. */
export const REPORT_MAX = { abnormal: 10, trends: 6, labs: 20, vitals: 8, visits: 8, diagnoses: 10, checkups: 10 };

const opts = { labs: true, onlyRecentLabs: true, vaccines: true, checkups: true, meds: true, visits: true };

export const doctorReportPage = (personId: string): Page => {
  let pid = personId;
  return {
    id: 'doctor-report', title: 'Arztbericht',
    render() {
      const p = store.person(pid);
      if (!p) return h('div', { class: 'page' }, empty('Person nicht gefunden.'));
      const persons = store.persons;
      return h('div', { class: 'page stack' },
        h('div', { class: 'stack' },
          persons.length > 1 ? h('div', { class: 'segmented' }, ...persons.map((x) => h('button', { class: x.id === pid ? 'active' : '', onclick: () => { pid = x.id; refresh(); } }, x.name))) : null,
          h('details', { class: 'disclosure-group' }, h('summary', null, icon('sliders', 'icon accent'), ' Inhalt auswählen'),
            h('div', { class: 'group-body' },
              toggleRow('Blutwerte', null, opts.labs, (v) => { opts.labs = v; refresh(); }),
              toggleRow('Nur Werte der letzten 3 Jahre', 'Ältere, seither nicht mehr gemessene Werte weglassen', opts.onlyRecentLabs, (v) => { opts.onlyRecentLabs = v; refresh(); }),
              toggleRow('Medikamente, Diagnosen & Allergien', null, opts.meds, (v) => { opts.meds = v; refresh(); }),
              toggleRow('Impfungen', null, opts.vaccines, (v) => { opts.vaccines = v; refresh(); }),
              toggleRow('Vorsorge', null, opts.checkups, (v) => { opts.checkups = v; refresh(); }),
              toggleRow('Arztbesuche (letzte 2 Jahre)', null, opts.visits, (v) => { opts.visits = v; refresh(); }))),
          h('button', { class: 'primary', onclick: () => printSheet(report(p), { onOpen: () => { externalUI.since = Date.now(); }, onClose: () => { externalUI.since = 0; } }) }, icon('print'), ' Drucken oder als PDF sichern'),
          h('p', { class: 'caption pad' }, 'Im Druckmenü oben auf das Teilen-Symbol tippen, um ein PDF zu sichern oder per AirDrop zu senden. Ausgedruckte oder geteilte Berichte sind nicht mehr verschlüsselt.')),
        h('div', { class: 'doctor-report' }, report(p)));
    },
  };
};

function report(p: Person): HTMLElement {
  const t = today();
  const data = store.data!;
  const mine = <T extends { personId: string }>(l: T[]) => l.filter((x) => x.personId === p.id);
  const parts: (HTMLElement | null)[] = [];
  const more = (n: number, what: string) => (n > 0 ? note(`… und ${n} weitere ${what} – vollständig in der App.`) : null);

  if (opts.meds) {
    const conds = mine(store.list<Condition>('conditions'));
    const allergies = conds.filter((c) => c.kind === 'allergie' && isActiveCondition(c, t));
    const diagnoses = conds.filter((c) => c.kind === 'diagnose').sort((a, b) => (b.since ?? '').localeCompare(a.since ?? ''));
    const meds = mine(store.list<Medication>('medications'));
    const cur = meds.filter((m) => isCurrentMed(m, t)), past = meds.filter((m) => !isCurrentMed(m, t)).sort((a, b) => (b.end ?? '').localeCompare(a.end ?? ''));
    parts.push(block('Allergien & Unverträglichkeiten', allergies.length
      ? h('ul', { class: 'rep-list' }, ...allergies.map((c) => h('li', null, h('strong', null, c.name), c.reaction ? ` – ${c.reaction}` : '')))
      : h('p', { class: 'rep-muted' }, 'Keine bekannt (nicht erfasst).')));
    parts.push(block('Aktuelle Medikamente', cur.length
      ? table(['Medikament', 'Dosis', 'Wofür', 'Seit'], cur.map((m) => [h('strong', null, m.name), m.dose ?? '', m.reason ?? '', m.start ? formatDE(m.start) : '']))
      : h('p', { class: 'rep-muted' }, 'Keine erfasst.'),
      past.length ? h('p', { class: 'rep-small' }, 'Früher: ' + past.map((m) => `${m.name}${m.start || m.end ? ` (${m.start ? formatDE(m.start) : '?'} – ${m.end ? formatDE(m.end) : '?'})` : ''}`).join('; ')) : null));
    if (diagnoses.length) parts.push(block('Diagnosen & Erkrankungen', h('ul', { class: 'rep-list' }, ...diagnoses.slice(0, REPORT_MAX.diagnoses).map((c) => h('li', null, h('strong', null, c.name),
      [c.since ? ` seit ${formatDE(c.since)}` : '', c.until && c.until < t ? `, bis ${formatDE(c.until)}` : '', c.note ? ` – ${c.note}` : ''].join('')))), more(diagnoses.length - REPORT_MAX.diagnoses, 'Diagnosen')));
  }

  if (opts.labs) {
    const cutoff = addYears(t, -3);
    const all = seriesOf(p, data).filter((s) => !opts.onlyRecentLabs || s.latest.date >= cutoff);
    const lab = all.filter((s) => !analyte(s.analyteId)?.vital);
    const vit = all.filter((s) => analyte(s.analyteId)?.vital);
    const abnormal = lab.filter((s) => s.evaluation.level === 'warn' || s.evaluation.level === 'bad');
    const trends = all.map((s) => ({ s, tr: detectTrend(s, p) })).filter((x) => x.tr && x.tr.worsening);
    if (abnormal.length || trends.length) {
      parts.push(block('Auffälligkeiten', h('ul', { class: 'rep-list' },
        ...abnormal.slice(0, REPORT_MAX.abnormal).map((s) => h('li', null, h('strong', null, analyteName(s.latest)), `: ${valueText(s.latest, s.evaluation)} am ${formatDE(s.latest.date)} – ${s.evaluation.label}`)),
        ...trends.slice(0, REPORT_MAX.trends).map(({ s, tr }) => h('li', null, h('strong', null, analyteName(s.latest)), `: ${tr!.text}`))),
        more(abnormal.length - REPORT_MAX.abnormal, 'auffällige Werte'), more(trends.length - REPORT_MAX.trends, 'Verläufe')));
    }
    if (vit.length) parts.push(block('Blutdruck, Gewicht & Co.', labTable(vit.slice(0, REPORT_MAX.vitals), p), more(vit.length - REPORT_MAX.vitals, 'Messwerte')));
    // Auffällige Werte zuerst, damit beim Kürzen nur unauffällige wegfallen
    const labSorted = [...lab.filter((s) => abnormal.includes(s)), ...lab.filter((s) => !abnormal.includes(s))];
    if (lab.length) parts.push(block(`Blutwerte${opts.onlyRecentLabs ? ' (letzte 3 Jahre)' : ''}`, labTable(labSorted.slice(0, REPORT_MAX.labs), p),
      more(lab.length - REPORT_MAX.labs, 'unauffällige Blutwerte')));
    else parts.push(block('Blutwerte', h('p', { class: 'rep-muted' }, 'Keine Werte im gewählten Zeitraum.')));
  }

  if (opts.vaccines) {
    const st = vaccinationStatus(p, store.list<Vaccination>('vaccinations'), t).filter((s) => s.doses.length || s.recommended);
    parts.push(block('Impfungen', st.length ? table(['Impfung', 'Letzte Impfung', 'Impfstoff', 'Status'], st.map((s) => {
      const l = s.doses[s.doses.length - 1];
      return [s.disease.name, l ? formatDE(l.date) + (s.doses.length > 1 ? ` (${s.doses.length}×)` : '') : '—', l ? (l.product || vaccinationLabel(l)) : '', `${VAX_LEVEL_TEXT[s.level]}: ${s.title}`];
    })) : h('p', { class: 'rep-muted' }, 'Keine Impfungen erfasst.')));
  }

  if (opts.checkups) {
    const st = checkupStatus(p, store.list<Checkup>('checkups'), t).filter((s) => s.entries.length || s.applicable);
    if (st.length) parts.push(block('Vorsorge', table(['Untersuchung', 'Zuletzt', 'Ergebnis', 'Nächster Termin'], st.slice(0, REPORT_MAX.checkups).map((s) => {
      const l = s.entries[s.entries.length - 1];
      return [s.type.name, l ? formatDE(l.date) : '—', l?.result ?? '', s.nextDue ? formatDE(s.nextDue) : s.title];
    }))));
  }

  if (opts.visits) {
    const vs = mine(store.list<Visit>('visits')).filter((v) => v.date >= addYears(t, -2)).sort((a, b) => b.date.localeCompare(a.date));
    if (vs.length) parts.push(block('Arztbesuche (letzte 2 Jahre)', table(['Datum', 'Ärztin/Arzt', 'Anlass', 'Ergebnis'], vs.slice(0, REPORT_MAX.visits).map((v) => [formatDE(v.date), [v.doctor, v.specialty].filter(Boolean).join(', '), v.reason ?? '', v.result ?? ''])),
      more(vs.length - REPORT_MAX.visits, 'Arztbesuche')));
  }

  parts.push(note('Erstellt mit der privaten Gesundheits-App aus selbst erfassten Daten. Bewertungen sind automatische Richtwerte und keine ärztliche Beurteilung.'));
  return sheet({ app: 'Gesundheit', title: `Gesundheitsübersicht ${p.name}`,
    subtitle: [p.birthDate ? `geb. ${formatDE(p.birthDate)} (${ageOn(p.birthDate, t)} Jahre)` : '', p.sex ? (p.sex === 'm' ? 'männlich' : 'weiblich') : '', p.heightCm ? `${p.heightCm} cm` : ''].filter(Boolean).join(' · ') || undefined,
    date: formatDE(t) }, ...parts);
}

function block(title: string, ...content: (Node | null)[]): HTMLElement {
  return psBlock(title, ...content);
}

function table(headers: string[], rows: (string | Node)[][]): HTMLElement {
  return psTable(headers, rows);
}

function valueText(m: Measurement, e: Evaluation): string {
  if (e.value === null) return m.text ?? '–';
  return `${m.qualifier ?? ''}${formatValue(e.value, decimalsOf(m))} ${e.unit}`.trim();
}

function labTable(list: Series[], p: Person): HTMLElement {
  return table(['Wert', 'Aktuell', 'Datum', 'Vorwerte', 'Norm / Ziel', 'Bewertung', 'Verlauf'], list.map((s) => {
    const e = s.evaluation, dec = decimalsOf(s.latest);
    const prev = s.points.slice(-3, -1).reverse().map((m) => {
      const ev = evaluate(m, p);
      return `${ev.value !== null ? `${m.qualifier ?? ''}${formatValue(ev.value, decimalsOf(m))}` : m.text ?? '–'} (${formatDE(m.date).slice(3)})`;
    }).join(', ');
    const norm = [e.range ? formatRange(e.range, dec) : '', e.target ? `Ziel ${formatTarget({ low: e.target.range[0] ?? undefined, high: e.target.range[1] ?? undefined }, dec)}` : ''].filter(Boolean).join(' · ');
    const bad = e.level === 'warn' || e.level === 'bad';
    const sp = sparkline(s.points, p);
    const nw = (text: string, strong = false) => h(strong ? 'strong' : 'span', { class: 'ps-nowrap' }, text);
    return [analyteName(s.latest), nw(valueText(s.latest, e), bad), nw(formatDE(s.latest.date)), prev, nw(norm), nw(e.label, bad), sp ?? ''];
  }));
}

