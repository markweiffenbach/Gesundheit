// Reiter „Werte“: Blutwerte und Messwerte – aktueller Stand, Befunde, Verlauf, Erfassung (auch aus Live-Text).
import {
  ANALYTES, CATEGORIES, Evaluation, LEVEL_TEXT, analyte, analyteName, customId, decimalsOf, evaluate, formatRange, formatTarget, formatValue, unitsOf,
} from '../../core/analytes';
import { detectTrend } from '../../core/trends';
import { ISODate, formatDE } from '../../core/dates';
import { parseLabText, parseRefText, parseValueText, refText } from '../../core/labtext';
import type { DocumentMeta, Measurement, Medication, Person, Target } from '../../core/model';
import { Report, Series, reportsOf, seriesOf, trend } from '../../core/summary';
import { rangeBar, sparkline, trendChart } from '../charts';
import { h, icon, parseNumber } from '../dom';
import { healthPage } from './health';
import { addDocument, docRow } from './records';
import { store } from '../store';
import {
  Page, actionSheet, back, badge, card, confirmDelete, dateInput, empty, field, flash, navRow, navigate, personSelect, personSwitcher, refresh,
  section, selectInput, textInput, today, toolButton,
} from '../ui';

let mode: 'current' | 'reports' = 'current';

export function addValuesMenu(personId: string) {
  actionSheet('Werte eintragen', [
    { label: 'Laborbefund eintragen', icon: 'drop', run: () => navigate(reportForm({ personId })) },
    { label: 'Befund aus Foto / Text übernehmen', icon: 'text', run: () => navigate(reportForm({ personId, showPaste: true })) },
    { label: 'Blutdruck, Puls, Gewicht', icon: 'heart', run: () => navigate(vitalsForm(personId)) },
    { label: 'Aus Apple Health oder Withings', icon: 'download', run: () => { store.select(personId); navigate(healthPage()); } },
  ]);
}

export const valuesPage = (): Page => ({
  id: 'values', title: 'Werte', large: true,
  toolbar: () => (store.selected ? [toolButton('plus', 'Werte eintragen', () => addValuesMenu(store.selected!.id))] : []),
  render() {
    const p = store.selected;
    if (!p) return h('div', { class: 'page' }, empty('Lege zuerst unter „Daten“ eine Person an.'));
    const data = store.data!;
    const series = seriesOf(p, data);
    const seg = h('div', { class: 'segmented' },
      h('button', { class: mode === 'current' ? 'active' : '', onclick: () => { mode = 'current'; refresh(); } }, 'Aktuelle Werte'),
      h('button', { class: mode === 'reports' ? 'active' : '', onclick: () => { mode = 'reports'; refresh(); } }, 'Befunde'));
    if (!series.length) {
      return h('div', { class: 'page stack' }, personSwitcher(),
        empty('Noch keine Werte eingetragen.',
          h('button', { class: 'primary', onclick: () => navigate(reportForm({ personId: p.id, showPaste: true })) }, icon('text'), ' Befund aus Foto übernehmen'),
          h('button', { class: 'secondary', onclick: () => navigate(reportForm({ personId: p.id })) }, icon('drop'), ' Laborwerte von Hand eintragen'),
          h('button', { class: 'secondary', onclick: () => navigate(vitalsForm(p.id)) }, icon('heart'), ' Blutdruck & Gewicht')),
        howToPhoto());
    }
    if (mode === 'reports') {
      const reports = reportsOf(p, data);
      return h('div', { class: 'page stack' }, personSwitcher(), seg,
        section(null, ...reports.map((r) => reportRow(r, p))));
    }
    const abnormal = series.filter((s) => s.evaluation.level === 'warn' || s.evaluation.level === 'bad');
    const cats = CATEGORIES.filter((c) => series.some((s) => s.category === c));
    return h('div', { class: 'page stack' }, personSwitcher(), seg,
      abnormal.length ? section('Auffällig beim letzten Messen', ...abnormal.map((s) => seriesRow(s, p))) : h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('div', { class: 'strong' }, 'Alle aktuellen Werte unauffällig')),
      ...cats.map((c) => section(c, ...series.filter((s) => s.category === c).map((s) => seriesRow(s, p)))),
      h('p', { class: 'caption pad' }, 'Bewertet wird mit dem Referenzbereich vom Befund, sonst mit üblichen Richtwerten für Erwachsene. Auffällige Werte bitte ärztlich besprechen – ein einzelner Wert knapp außerhalb ist oft harmlos.'));
  },
});

function valueText(m: Measurement, e: Evaluation): string {
  if (e.value === null) return m.text ?? '–';
  return `${m.qualifier ?? ''}${formatValue(e.value, decimalsOf(m))} ${e.unit}`.trim();
}

function seriesRow(s: Series, p: Person): HTMLElement {
  const e = s.evaluation;
  const tr = detectTrend(s, p);
  return navRow([
    h('div', { class: 'grow' }, h('div', { class: 'row-title' }, analyteName(s.latest, true)),
      h('div', { class: 'caption' }, `${formatDE(s.latest.date)} · ${e.label}`,
        tr?.worsening ? h('span', { class: 'warn-text' }, ` · ${tr.direction === 'up' ? '↑ steigt' : '↓ sinkt'} seit ${tr.count}×`) : null)),
    sparkline(s.points, p),
    h('div', { class: 'value-cell' }, h('div', { class: `value ${e.level}` }, valueText(s.latest, e)), levelMark(e)),
  ], () => navigate(analytePage(p.id, s.analyteId)));
}

function levelMark(e: Evaluation): HTMLElement | null {
  if (e.level === 'ok') return badge('ok', e.direction ? e.label : 'normal');
  if (e.level === 'info') return null;
  return badge(e.level, e.direction === 'high' ? 'hoch' : e.direction === 'low' ? 'niedrig' : LEVEL_TEXT[e.level]);
}

function reportRow(r: Report, p: Person): HTMLElement {
  const evs = r.items.map((m) => evaluate(m, p));
  const bad = evs.filter((e) => e.level === 'warn' || e.level === 'bad').length;
  return navRow([
    h('div', { class: 'grow' }, h('div', { class: 'row-title' }, formatDE(r.date) + (r.source ? ` · ${r.source}` : '')),
      h('div', { class: 'caption' }, `${r.items.length} ${r.items.length === 1 ? 'Wert' : 'Werte'}: ${r.items.slice(0, 4).map((m) => analyteName(m, true)).join(', ')}${r.items.length > 4 ? ' …' : ''}`)),
    bad ? badge('warn', `${bad} auffällig`) : badge('ok', 'unauffällig'),
  ], () => navigate(reportPage(p.id, r.key)));
}

// ---------- Ein Wert im Verlauf ----------

const LIST_MAX = 50;

export const analytePage = (personId: string, analyteId: string, showAll = false): Page => ({
  id: 'analyte-' + analyteId, title: analyte(analyteId)?.short ?? analyte(analyteId)?.name ?? analyteId.replace(/^custom:/, ''),
  render() {
    const p = store.person(personId);
    const s = p && seriesOf(p, store.data!).find((x) => x.analyteId === analyteId);
    if (!p || !s) return h('div', { class: 'page' }, empty('Keine Werte vorhanden.'));
    const a = analyte(analyteId);
    const e = s.evaluation, dec = decimalsOf(s.latest);
    const t = trend(s, p);
    const tr = detectTrend(s, p);
    const explain = e.direction === 'high' ? a?.high : e.direction === 'low' ? a?.low : undefined;
    const meds = store.list<Medication>('medications').filter((m) => m.personId === p.id);
    const target = p.targets?.[analyteId];
    return h('div', { class: 'page stack' },
      card(
        h('div', { class: 'caption' }, `${p.name} · ${formatDE(s.latest.date)}${s.latest.source ? ' · ' + s.latest.source : ''}`),
        h('div', { class: 'hero-value' }, h('span', { class: 'big-number' }, valueText(s.latest, e)), levelMark(e)),
        h('div', { class: 'strong' }, e.label[0].toUpperCase() + e.label.slice(1)),
        rangeBar(e, dec),
        e.range ? h('p', { class: 'note' }, `${e.rangeSource === 'befund' ? 'Referenzbereich laut Befund' : 'Richtwert'}: ${formatRange(e.range, dec)} ${e.unit}`) : null,
        e.target ? h('p', { class: 'note' }, h('strong', null, 'Persönlicher Zielwert: '), `${formatTarget(target ?? {}, dec)} ${e.unit} – ${e.target.met ? 'erreicht ✓' : 'nicht erreicht'}${e.target.note ? ` (${e.target.note})` : ''}`) : null,
        e.converted ? h('p', { class: 'caption' }, `Umgerechnet aus ${s.latest.value?.toString().replace('.', ',')} ${s.latest.unit}.`) : null,
        t ? h('p', { class: 'note' }, `${t.arrow} ${t.text}`) : null),
      explain ? h('div', { class: `banner ${e.level === 'bad' ? 'bad' : 'warn'}` }, icon('info', 'icon big'), h('p', { class: 'sub' }, explain)) : null,
      tr ? h('div', { class: `banner ${tr.worsening ? 'warn' : 'info'}` }, icon('trendUp', 'icon big'),
        h('p', { class: 'sub' }, `${tr.text}. ${tr.worsening === true ? (e.level === 'ok' ? 'Noch im Normbereich, aber die Richtung ist ungünstig – beim nächsten Arztbesuch ansprechen.' : 'Die Entwicklung geht in die ungünstige Richtung – ärztlich besprechen.') : tr.worsening === false ? 'Die Entwicklung geht in eine günstige Richtung.' : ''}`)) : null,
      s.points.length > 1 ? card(h('div', { class: 'card-title' }, 'Verlauf'), trendChart(s.points, p, dec, { meds, target: e.target?.range ?? null })) : null,
      e.value !== null && (!a || !a.vital || ['bp_sys', 'bp_dia', 'weight', 'pulse', 'waist', 'bodyfat', 'muscle'].includes(analyteId)) ? section(null,
        navRow([icon('target', 'icon accent'), h('div', { class: 'grow' }, h('div', { class: 'row-title' }, target ? 'Persönlichen Zielwert ändern' : 'Persönlichen Zielwert festlegen'),
          h('div', { class: 'caption' }, target ? `Ziel ${formatTarget(target, dec)} ${e.unit}${target.note ? ' · ' + target.note : ''}` : 'Z. B. ein strengeres LDL-Ziel, wenn die Ärztin oder der Arzt es so festgelegt hat'))], () => navigate(targetForm(p.id, analyteId)))) : null,
      a ? card(h('div', { class: 'card-title' }, 'Was bedeutet der Wert?'), h('p', { class: 'sub' }, a.about),
        a.high && e.direction !== 'high' ? h('p', { class: 'note' }, h('strong', null, 'Zu hoch: '), a.high) : null,
        a.low && e.direction !== 'low' ? h('p', { class: 'note' }, h('strong', null, 'Zu niedrig: '), a.low) : null) : null,
      section(`Alle Messungen (${s.points.length})`, ...[...s.points].reverse().slice(0, showAll ? undefined : LIST_MAX).map((m) => {
        const ev = evaluate(m, p);
        return navRow([h('div', { class: 'grow' }, h('div', { class: 'row-title' }, formatDE(m.date)), h('div', { class: 'caption' }, ev.label + (m.source ? ' · ' + m.source : ''))),
          h('div', { class: `value ${ev.level}` }, valueText(m, ev))], () => {
          if (m.analyteId === 'bmi') { alert('Der BMI wird aus Gewicht und Körpergröße berechnet. Bitte das Gewicht bearbeiten.'); return; }
          navigate(measurementForm(m));
        });
      }), !showAll && s.points.length > LIST_MAX ? h('button', { class: 'row link', onclick: () => { showAll = true; refresh(); } }, `Alle ${s.points.length} Messungen zeigen`) : null),
      a?.vital ? h('button', { class: 'secondary', onclick: () => navigate(vitalsForm(personId)) }, icon('plus'), ' Neue Messung') : null);
  },
});

// ---------- Befund ----------

export const reportPage = (personId: string, key: string): Page => ({
  id: 'report', title: 'Befund',
  toolbar: () => [toolButton('edit', 'Befund bearbeiten', () => {
    const p = store.person(personId); const r = p && reportsOf(p, store.data!).find((x) => x.key === key);
    if (r) navigate(reportForm({ personId, date: r.date, source: r.source, existing: r.items.filter((m) => m.analyteId !== 'bmi') }));
  })],
  render() {
    const p = store.person(personId);
    const r = p && reportsOf(p, store.data!).find((x) => x.key === key);
    if (!p || !r) return h('div', { class: 'page' }, empty('Dieser Befund ist nicht mehr vorhanden.'));
    const items = r.items.map((m) => ({ m, e: evaluate(m, p) }));
    const bad = items.filter((x) => x.e.level === 'warn' || x.e.level === 'bad');
    const okCount = items.filter((x) => x.e.level === 'ok').length;
    const cats = CATEGORIES.filter((c) => items.some((x) => (analyte(x.m.analyteId)?.category ?? 'Weitere Werte') === c));
    return h('div', { class: 'page stack' },
      card(h('div', { class: 'card-title big' }, formatDE(r.date)), h('p', { class: 'sub' }, `${p.name}${r.source ? ' · ' + r.source : ''}`),
        h('p', { class: 'note' }, `${items.length} Werte: ${okCount} im Normbereich${bad.length ? `, ${bad.length} auffällig` : ''}${items.length - okCount - bad.length ? `, ${items.length - okCount - bad.length} mit Hinweis` : ''}.`)),
      bad.length ? section('Auffällig', ...bad.map((x) => reportItem(x.m, x.e, p))) : h('div', { class: 'banner ok' }, icon('checkCircle', 'icon big'), h('div', { class: 'strong' }, 'Alle Werte unauffällig')),
      ...cats.map((c) => section(c, ...items.filter((x) => (analyte(x.m.analyteId)?.category ?? 'Weitere Werte') === c).map((x) => reportItem(x.m, x.e, p)))),
      section('Original-Befund', ...store.list<DocumentMeta>('documents').filter((d) => d.personId === p.id && d.date === r.date).map(docRow),
        h('button', { class: 'row link', onclick: () => void addDocument({ personId: p.id, date: r.date, category: 'befund', title: `Laborbefund${r.source ? ' ' + r.source : ''} ${formatDE(r.date)}` }) },
          icon('camera', 'icon accent'), ' Foto oder PDF des Befunds ablegen')),
      h('button', { class: 'secondary danger', onclick: async () => {
        if (!confirmDelete(`Den Befund vom ${formatDE(r.date)} mit ${items.length} Werten`)) return;
        await store.upsertMany('measurements', [], r.items.filter((m) => m.analyteId !== 'bmi').map((m) => m.id));
        back();
      } }, icon('trash'), ' Befund löschen'));
  },
});

function reportItem(m: Measurement, e: Evaluation, p: Person): HTMLElement {
  const dec = decimalsOf(m);
  return h('button', { class: 'report-item', onclick: () => navigate(analytePage(p.id, m.analyteId)) },
    h('div', { class: 'ri-head' }, h('span', { class: 'row-title grow' }, analyteName(m)), h('span', { class: `value ${e.level}` }, valueText(m, e))),
    h('div', { class: 'ri-sub' }, h('span', { class: 'caption grow' }, e.label + (e.range ? ` · Norm ${formatRange(e.range, dec)}` : '')), levelMark(e)),
    rangeBar(e, dec));
}

// ---------- Erfassung: Laborbefund ----------

interface Row { key: number; id?: string; analyteId: string; customName?: string; valueText: string; unit: string; refText: string }
interface ReportDraft { personId: string; date?: ISODate; source?: string; existing?: Measurement[]; showPaste?: boolean }

const TEMPLATES: { label: string; ids: string[] }[] = [
  { label: 'Check-up', ids: ['glucose', 'hba1c', 'chol', 'ldl', 'hdl', 'trig', 'crea', 'egfr', 'got', 'gpt', 'ggt', 'tsh'] },
  { label: 'Blutbild', ids: ['hb', 'hkt', 'ery', 'leuko', 'thrombo', 'mcv', 'mch', 'mchc'] },
  { label: 'Elektrolyte', ids: ['na', 'k', 'ca', 'mg'] },
];

let rowSeq = 0;

export function reportForm(init: ReportDraft): Page {
  const d = { personId: init.personId, date: init.date ?? today(), source: init.source ?? '' };
  const rows: Row[] = (init.existing ?? []).map((m) => ({ key: ++rowSeq, id: m.id, analyteId: m.analyteId, customName: m.customName,
    valueText: m.value !== undefined ? `${m.qualifier ?? ''}${String(m.value).replace('.', ',')}` : m.text ?? '', unit: m.unit ?? analyte(m.analyteId)?.unit ?? '', refText: refText(m) }));
  const removed: string[] = [];
  let pasteOpen = !!init.showPaste, pasteText = '', pasteInfo = '', error = '';
  const isEdit = !!init.existing;

  const addRow = (analyteId: string, customName?: string, preset?: Partial<Row>) => {
    if (!customName && rows.some((r) => r.analyteId === analyteId)) return false;
    rows.push({ key: ++rowSeq, analyteId, customName, valueText: '', unit: analyte(analyteId)?.unit ?? '', refText: '', ...preset });
    return true;
  };

  const page: Page = {
    id: 'report-form', title: isEdit ? 'Befund bearbeiten' : 'Laborbefund',
    render() {
      const person = store.person(d.personId);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; refresh(); })) : null,
          field('Datum der Blutabnahme', dateInput(d.date, (v) => { if (v) d.date = v; })),
          field('Labor / Praxis (optional)', textInput(d.source, (v) => { d.source = v; }, { placeholder: 'z. B. Hausarzt Dr. Muster' })))),
        pasteBox(),
        rows.length ? section(`Werte (${rows.length})`, ...rows.map((r) => rowEditor(r, person))) : h('p', { class: 'note pad' }, 'Noch keine Werte. Text einfügen oder Werte auswählen:'),
        h('div', { class: 'chips' },
          h('button', { class: 'pill', onclick: () => navigate(analytePicker((id, name) => { addRow(id, name); back(); })) }, icon('plus', 'icon tiny'), ' Wert hinzufügen'),
          ...TEMPLATES.map((t) => h('button', { class: 'pill', onclick: () => { t.ids.forEach((id) => addRow(id)); refresh(); } }, `+ ${t.label}`))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, isEdit ? 'Änderungen speichern' : 'Befund speichern'),
        h('p', { class: 'caption' }, 'Leere Werte werden nicht gespeichert. Den Referenzbereich vom Befund übernehmen, wenn er angegeben ist – Labore messen unterschiedlich.'));
    },
  };

  function pasteBox(): HTMLElement {
    const ta = h('textarea', { class: 'text paste', rows: 7, placeholder: 'Hier den Text des Befunds einfügen …', oninput: (e: Event) => { pasteText = (e.target as HTMLTextAreaElement).value; } }) as HTMLTextAreaElement;
    ta.value = pasteText;
    const details = h('details', { class: 'disclosure-group', open: pasteOpen, ontoggle: (e: Event) => { pasteOpen = (e.target as HTMLDetailsElement).open; } },
      h('summary', null, icon('text', 'icon accent'), ' Aus Foto oder Text übernehmen'),
      h('div', { class: 'group-body pad-box stack' },
        howToPhoto(true), ta,
        h('button', { class: 'primary', onclick: recognize }, icon('search'), ' Werte erkennen'),
        pasteInfo ? h('p', { class: 'note' }, pasteInfo) : null));
    return details;
  }

  function recognize() {
    const r = parseLabText(pasteText, today());
    let added = 0, updated = 0;
    for (const v of r.values) {
      const vt = v.value !== undefined ? `${v.qualifier ?? ''}${String(v.value).replace('.', ',')}` : v.text ?? '';
      const ref = refText(v);
      const existing = rows.find((x) => x.analyteId === v.analyteId);
      if (existing) { existing.valueText = vt; existing.unit = v.unit ?? existing.unit; if (ref) existing.refText = ref; updated++; }
      else { addRow(v.analyteId, undefined, { valueText: vt, unit: v.unit ?? analyte(v.analyteId)?.unit ?? '', refText: ref }); added++; }
    }
    if (r.date && !isEdit) d.date = r.date;
    pasteInfo = r.values.length
      ? `${r.values.length} Werte erkannt${r.date ? `, Datum ${formatDE(r.date)}` : ''}. Bitte unten prüfen.${r.unmatched.length ? ` Nicht zugeordnet (ggf. von Hand ergänzen): ${r.unmatched.slice(0, 6).join(' | ')}${r.unmatched.length > 6 ? ' …' : ''}` : ''}`
      : 'Keine bekannten Werte gefunden. Prüfe, ob der Text Wertnamen und Zahlen enthält, oder trage die Werte von Hand ein.';
    if (r.values.length) pasteOpen = false;
    void added; void updated;
    refresh();
  }

  function rowEditor(r: Row, person: Person | undefined): HTMLElement {
    const a = analyte(r.analyteId);
    const status = h('div', { class: 'caption row-eval' });
    const update = () => {
      const m = rowToMeasurement(r, d);
      status.replaceChildren();
      if (!m) { status.textContent = r.valueText.trim() ? 'Eingabe prüfen (z. B. „4,2“, „<0,5“, Bereich „3,5 – 5,1“)' : ''; return; }
      const e = evaluate({ ...m, id: 'x', updatedAt: 0 }, person);
      status.append(levelMark(e) ?? '', ' ', e.label + (e.range ? ` (Norm ${formatRange(e.range, decimalsOf(m))} ${e.unit})` : ''));
    };
    const units = a ? unitsOf(a).map((u) => u.unit) : [];
    if (r.unit && !units.includes(r.unit)) units.push(r.unit);
    const el = h('div', { class: 'input-row' },
      h('div', { class: 'input-label' }, h('span', null, a?.name ?? r.customName ?? r.analyteId),
        h('button', { class: 'icon-button small', 'aria-label': 'Entfernen', onclick: () => { rows.splice(rows.indexOf(r), 1); if (r.id) removed.push(r.id); refresh(); } }, icon('close'))),
      h('div', { class: 'value-line' },
        textInput(r.valueText, (v) => { r.valueText = v; update(); }, { inputmode: 'decimal', placeholder: 'Wert', class: 'text value-input' }),
        a ? selectInput(units.map((u) => ({ value: u, label: u })), r.unit, (v) => { r.unit = v; update(); })
          : textInput(r.unit, (v) => { r.unit = v; update(); }, { placeholder: 'Einheit', class: 'text unit-input' }),
        textInput(r.refText, (v) => { r.refText = v; update(); }, { placeholder: 'Norm lt. Befund', class: 'text ref-input', inputmode: 'text' })),
      status);
    update();
    return el;
  }

  async function save() {
    error = '';
    const out: Measurement[] = [];
    for (const r of rows) {
      if (!r.valueText.trim()) { if (r.id) removed.push(r.id); continue; }
      const m = rowToMeasurement(r, d);
      if (!m) { error = `Bitte „${analyte(r.analyteId)?.name ?? r.customName}“ prüfen: Wert oder Referenzbereich nicht lesbar.`; refresh(); return; }
      out.push(m as Measurement);
    }
    if (!out.length && !removed.length) { error = 'Bitte mindestens einen Wert eintragen.'; refresh(); return; }
    if (d.date > today()) { error = 'Das Datum liegt in der Zukunft.'; refresh(); return; }
    const batchId = init.existing?.find((m) => m.batchId)?.batchId ?? crypto.randomUUID();
    await store.upsertMany<Measurement>('measurements', out.map((m) => ({ ...m, batchId })), removed);
    flash(`${out.length} ${out.length === 1 ? 'Wert' : 'Werte'} gespeichert`);
    back();
    if (!isEdit) navigate(reportPage(d.personId, batchId));
  }

  return page;
}

function rowToMeasurement(r: Row, d: { personId: string; date: ISODate; source: string }): Omit<Measurement, 'updatedAt' | 'id'> & { id?: string } | null {
  const v = parseValueText(r.valueText);
  const ref = parseRefText(r.refText);
  if (!v || !ref) return null;
  return {
    id: r.id, personId: d.personId, date: d.date, analyteId: r.analyteId, customName: r.customName, unit: r.unit || undefined,
    ...v, ...ref, source: d.source.trim() || undefined,
  };
}

function howToPhoto(compact = false): HTMLElement {
  const steps = ['Befund mit der Kamera-App fotografieren (oder ein PDF öffnen).', 'Im Foto auf das Text-Symbol tippen (Live Text) → „Alles auswählen“ → „Kopieren“.', 'Hier einfügen und „Werte erkennen“ tippen – dann prüfen und speichern.'];
  return h('div', { class: compact ? 'howto' : 'card howto' }, compact ? null : h('div', { class: 'card-title' }, 'Befund aus Foto übernehmen'),
    h('ol', { class: 'small' }, ...steps.map((s) => h('li', null, s))),
    h('p', { class: 'caption' }, 'Die Texterkennung läuft auf dem iPhone selbst – das Foto wird nicht hochgeladen. Das Foto danach bei Bedarf aus der Mediathek löschen.'));
}

// ---------- Auswahl eines Werts ----------

export function analytePicker(onPick: (analyteId: string, customName?: string) => void): Page {
  let q = '';
  let listBox: HTMLElement;
  const fill = () => {
    const n = q.trim().toLowerCase();
    const hits = ANALYTES.filter((a) => !a.vital && a.id !== 'bmi' && (!n || [a.name, ...a.aliases].some((x) => x.toLowerCase().includes(n))));
    const cats = CATEGORIES.filter((c) => hits.some((a) => a.category === c));
    listBox.replaceChildren(
      ...(n ? [section(null, h('button', { class: 'row link', onclick: () => onPick(customId(q), q.trim()) }, icon('plus', 'icon accent'), ` Eigener Wert „${q.trim()}“`))] : []),
      ...cats.map((c) => section(c, ...hits.filter((a) => a.category === c).map((a) => h('button', { class: 'row', onclick: () => onPick(a.id) },
        h('span', { class: 'row-label' }, a.name), h('span', { class: 'row-value' }, a.unit))))));
  };
  return {
    id: 'picker', title: 'Wert auswählen',
    render() {
      listBox = h('div', { class: 'stack' });
      const search = h('input', { type: 'search', class: 'search', placeholder: 'Suchen, z. B. LDL, TSH, Ferritin', value: q, oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; fill(); } });
      fill();
      return h('div', { class: 'page stack' }, search, listBox);
    },
  };
}

// ---------- Erfassung: Vitalwerte ----------

export function vitalsForm(personId: string): Page {
  const d = { personId, date: today(), sys: '', dia: '', pulse: '', weight: '', waist: '', spo2: '' };
  let error = '';
  const num = (label: string, key: keyof typeof d, unit: string, placeholder = '') => h('label', { class: 'field inline' }, h('span', { class: 'field-label grow' }, label),
    textInput(d[key], (v) => { (d as Record<string, string>)[key] = v; }, { inputmode: 'decimal', class: 'text short', placeholder }), h('span', { class: 'unit' }, unit));
  return {
    id: 'vitals', title: 'Messung eintragen',
    render() {
      const p = store.person(d.personId);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          store.persons.length > 1 ? field('Person', personSelect(d.personId, (v) => { d.personId = v; refresh(); })) : null,
          field('Datum', dateInput(d.date, (v) => { if (v) d.date = v; })))),
        section('Blutdruck & Puls', num('Oberer Wert (systolisch)', 'sys', 'mmHg', '120'), num('Unterer Wert (diastolisch)', 'dia', 'mmHg', '80'), num('Puls', 'pulse', '/min', '65')),
        section('Körper', num('Gewicht', 'weight', 'kg', '75,0'), num('Taillenumfang', 'waist', 'cm'), num('Sauerstoffsättigung', 'spo2', '%')),
        p && !p.heightCm ? h('p', { class: 'caption pad' }, 'Tipp: Mit der Körpergröße (Daten → Personen) berechnet die App den BMI.') : null,
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, 'Speichern'),
        h('p', { class: 'caption pad' }, 'Blutdruck am besten sitzend nach 5 Minuten Ruhe messen, am Oberarm in Herzhöhe. Aussagekräftig ist der Durchschnitt mehrerer Tage.'));
    },
  };
  async function save() {
    const map: [keyof typeof d, string, string][] = [['sys', 'bp_sys', 'mmHg'], ['dia', 'bp_dia', 'mmHg'], ['pulse', 'pulse', '/min'], ['weight', 'weight', 'kg'], ['waist', 'waist', 'cm'], ['spo2', 'spo2', '%']];
    const batchId = crypto.randomUUID();
    const out: Omit<Measurement, 'id' | 'updatedAt'>[] = [];
    for (const [k, id, unit] of map) {
      if (!String(d[k]).trim()) continue;
      const v = parseNumber(String(d[k]));
      if (v === null || v <= 0) { error = `Bitte ${analyte(id)!.name} prüfen.`; refresh(); return; }
      out.push({ personId: d.personId, date: d.date, analyteId: id, value: v, unit, batchId });
    }
    if (!out.length) { error = 'Bitte mindestens einen Wert eintragen.'; refresh(); return; }
    if ((d.sys && !d.dia) || (!d.sys && d.dia)) { error = 'Beim Blutdruck bitte beide Werte eintragen.'; refresh(); return; }
    await store.upsertMany<Measurement>('measurements', out);
    flash('Gespeichert');
    back();
  }
}

// ---------- Einzelwert bearbeiten ----------

export function measurementForm(m: Measurement): Page {
  const r = { valueText: m.value !== undefined ? `${m.qualifier ?? ''}${String(m.value).replace('.', ',')}` : m.text ?? '', unit: m.unit ?? '', refText: refText(m), date: m.date, source: m.source ?? '', note: m.note ?? '' };
  let error = '';
  const a = analyte(m.analyteId);
  return {
    id: 'measurement', title: analyteName(m, true),
    render() {
      const units = a ? unitsOf(a).map((u) => u.unit) : [];
      if (r.unit && !units.includes(r.unit)) units.push(r.unit);
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'form' },
          field('Datum', dateInput(r.date, (v) => { if (v) r.date = v; })),
          field('Wert', textInput(r.valueText, (v) => { r.valueText = v; }, { inputmode: 'decimal' })),
          field('Einheit', a ? selectInput(units.map((u) => ({ value: u, label: u })), r.unit, (v) => { r.unit = v; }) : textInput(r.unit, (v) => { r.unit = v; })),
          a?.vital ? null : field('Referenzbereich laut Befund (optional)', textInput(r.refText, (v) => { r.refText = v; }, { placeholder: 'z. B. 3,5 – 5,1 oder < 200' })),
          field('Labor / Praxis (optional)', textInput(r.source, (v) => { r.source = v; })),
          field('Notiz (optional)', textInput(r.note, (v) => { r.note = v; })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, 'Speichern'),
        h('button', { class: 'secondary danger', onclick: async () => { if (confirmDelete('Diesen Wert')) { await store.remove('measurements', m.id); back(); } } }, icon('trash'), ' Wert löschen'));
    },
  };
  async function save() {
    const v = parseValueText(r.valueText), ref = parseRefText(r.refText);
    if (!v || !ref) { error = 'Wert oder Referenzbereich nicht lesbar.'; refresh(); return; }
    await store.upsert<Measurement>('measurements', { ...m, date: r.date, unit: r.unit || undefined, value: undefined, qualifier: undefined, text: undefined, refLow: undefined, refHigh: undefined,
      ...v, ...ref, source: r.source.trim() || undefined, note: r.note.trim() || undefined });
    back();
  }
}

// ---------- Persönlicher Zielwert ----------

export function targetForm(personId: string, analyteId: string): Page {
  const p0 = store.person(personId);
  const cur: Target = p0?.targets?.[analyteId] ?? {};
  const a = analyte(analyteId);
  const unit = a?.unit ?? seriesOf(p0!, store.data!).find((s) => s.analyteId === analyteId)?.evaluation.unit ?? '';
  const d = { low: cur.low !== undefined ? String(cur.low).replace('.', ',') : '', high: cur.high !== undefined ? String(cur.high).replace('.', ',') : '', note: cur.note ?? '' };
  let error = '';
  return {
    id: 'target', title: 'Zielwert',
    render() {
      return h('div', { class: 'page stack' },
        card(h('div', { class: 'card-title' }, `${a?.name ?? analyteId.replace(/^custom:/, '')} – persönlicher Zielwert`),
          h('p', { class: 'small' }, 'Für manche Werte legt die Ärztin oder der Arzt ein eigenes Ziel fest, z. B. LDL-Cholesterin unter 70 mg/dl bei erhöhtem Herz-Kreislauf-Risiko. Ist ein Zielwert eingetragen, bewertet die App danach und zeigt ihn im Verlauf an.')),
        card(h('div', { class: 'form' },
          field(`Höchstens (${unit})`, textInput(d.high, (v) => { d.high = v; }, { inputmode: 'decimal', placeholder: 'z. B. 70' })),
          field(`Mindestens (${unit}, optional)`, textInput(d.low, (v) => { d.low = v; }, { inputmode: 'decimal', placeholder: 'leer lassen, wenn nur eine Obergrenze gilt' })),
          field('Festgelegt von / Notiz (optional)', textInput(d.note, (v) => { d.note = v; }, { placeholder: 'z. B. Dr. Muster, 03/2026' })))),
        error ? h('p', { class: 'error' }, error) : null,
        h('button', { class: 'primary', onclick: save }, 'Speichern'),
        cur.low !== undefined || cur.high !== undefined ? h('button', { class: 'secondary danger', onclick: () => setTarget(undefined) }, icon('trash'), ' Zielwert entfernen') : null,
        h('p', { class: 'caption pad' }, 'Zielwerte gelten für die Person und werden beim Austausch mit dem anderen iPhone übertragen.'));
    },
  };
  async function save() {
    const low = d.low.trim() ? parseNumber(d.low) : undefined, high = d.high.trim() ? parseNumber(d.high) : undefined;
    if (low === null || high === null) { error = 'Bitte Zahlen eingeben, z. B. „70“ oder „5,5“.'; refresh(); return; }
    if (low === undefined && high === undefined) { error = 'Bitte mindestens eine Grenze angeben.'; refresh(); return; }
    if (low !== undefined && high !== undefined && low >= high) { error = '„Mindestens“ muss kleiner als „Höchstens“ sein.'; refresh(); return; }
    await setTarget({ low, high, note: d.note.trim() || undefined });
  }
  async function setTarget(t: Target | undefined) {
    const p = store.person(personId);
    if (!p) return;
    const targets = { ...(p.targets ?? {}) };
    if (t) targets[analyteId] = t; else delete targets[analyteId];
    await store.upsert<Person>('persons', { ...p, targets: Object.keys(targets).length ? targets : undefined });
    flash(t ? 'Zielwert gespeichert' : 'Zielwert entfernt');
    back();
  }
}
