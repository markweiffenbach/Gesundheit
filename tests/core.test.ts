// Tests des Rechenkerns – ausschließlich mit erfundenen Daten.
import assert from 'node:assert/strict';
import { evaluate, toMain, analyte } from '../src/core/analytes';
import { addMonths, ageOn, parseDateDE } from '../src/core/dates';
import { parseLabText } from '../src/core/labtext';
import { HealthData, Person, Vaccination, emptyData } from '../src/core/model';
import { mergeData } from '../src/core/merge';
import { decryptExchange, encryptExchange } from '../src/core/exchange';
import { vaccinationStatus } from '../src/core/vaccines';
import { checkupStatus } from '../src/core/checkups';
import { todosOf } from '../src/core/summary';
import { readFileSync } from 'node:fs';
import { cellDate, matchVaccine, overwrittenSince, planImport, readTables } from '../src/core/xlsximport';
import { exportXlsx } from '../src/core/xlsxexport';
import { seriesOf } from '../src/core/summary';
import { detectTrend } from '../src/core/trends';
import { travelCheck } from '../src/core/travel';
import { buildICS, upcomingEvents } from '../src/core/ics';
import { decryptExchangeWithFiles } from '../src/core/exchange';
import type { Measurement } from '../src/core/model';
import { notfallSheets } from '../src/core/handoff';
import { readHandoff } from '../src/shared/handoff';
import { deviceKind, deviceText, setupProblem, unlockProblem } from '../src/shared/device';
import { VaultError } from '../src/shared/vault';

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);

const TODAY = '2026-12-11';
const person = (o: Partial<Person> = {}): Person => ({ id: 'p1', updatedAt: 1, name: 'Testperson', birthDate: '1962-05-20', sex: 'm', ...o });
let n = 0;
const vax = (date: string, productId: string, components: string[], o: Partial<Vaccination> = {}): Vaccination => ({ id: 'v' + ++n, updatedAt: 1, personId: 'p1', date, productId, components, ...o });
const statusOf = (p: Person, list: Vaccination[], id: string) => vaccinationStatus(p, list, TODAY).find((s) => s.disease.id === id)!;

test('Datumsrechnung', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-11-15', 14), '2028-01-15');
  assert.equal(ageOn('1962-12-12', TODAY), 63);
  assert.equal(ageOn('1962-12-11', TODAY), 64);
  assert.equal(parseDateDE('3.4.25', TODAY), '2025-04-03');
  assert.equal(parseDateDE('31.02.2025'), null);
});

test('Tetanus: fällig, bald, aktuell', () => {
  const p = person();
  assert.equal(statusOf(p, [vax('2015-06-01', 'td', ['tetanus', 'diphtherie'])], 'tetanus').level, 'due');
  assert.equal(statusOf(p, [vax('2017-01-15', 'td', ['tetanus', 'diphtherie'])], 'tetanus').level, 'soon');
  assert.equal(statusOf(p, [vax('2020-01-15', 'tdap', ['tetanus', 'diphtherie', 'pertussis'])], 'tetanus').level, 'ok');
  assert.equal(statusOf(p, [], 'tetanus').level, 'open');
});

test('Keuchhusten: Erwachsenen-Impfung zählt, sonst mit nächster Td', () => {
  const p = person();
  assert.equal(statusOf(p, [vax('2020-01-15', 'tdap', ['tetanus', 'diphtherie', 'pertussis'])], 'pertussis').level, 'ok');
  assert.equal(statusOf(p, [vax('2020-01-15', 'td', ['tetanus', 'diphtherie'])], 'pertussis').level, 'later');
  assert.equal(statusOf(p, [vax('2014-01-15', 'td', ['tetanus', 'diphtherie'])], 'pertussis').level, 'due');
});

test('Grippe: Saison und Alter', () => {
  const p = person();
  assert.equal(statusOf(p, [vax('2026-10-20', 'flu', ['influenza'])], 'influenza').level, 'ok');
  assert.equal(statusOf(p, [vax('2025-10-20', 'flu', ['influenza'])], 'influenza').level, 'due');
  assert.equal(statusOf(person({ birthDate: '1980-01-01' }), [], 'influenza').level, 'info');
  assert.equal(statusOf(person({ birthDate: '1980-01-01', indications: ['chronisch'] }), [], 'influenza').level, 'due');
});

test('Gürtelrose: zwei Dosen, Abstand 2–6 Monate', () => {
  const p = person();
  assert.equal(statusOf(p, [], 'zoster').level, 'due');
  const one = statusOf(p, [vax('2026-11-01', 'zoster', ['zoster'])], 'zoster');
  assert.equal(one.level, 'soon');
  assert.equal(one.nextDue, '2027-01-01');
  assert.equal(statusOf(p, [vax('2026-01-01', 'zoster', ['zoster']), vax('2026-04-01', 'zoster', ['zoster'])], 'zoster').level, 'ok');
  assert.equal(statusOf(p, [vax('2015-01-01', 'zoster-live', ['zoster'])], 'zoster').level, 'due');
  assert.equal(statusOf(person({ birthDate: '1975-01-01' }), [], 'zoster').level, 'info');
});

test('Pneumokokken: PCV20 ab 60, PPSV23 + 6 Jahre', () => {
  assert.equal(statusOf(person(), [vax('2024-01-01', 'pcv', ['pneumokokken'])], 'pneumokokken').level, 'ok');
  assert.equal(statusOf(person(), [vax('2023-01-01', 'ppsv23', ['pneumokokken'])], 'pneumokokken').level, 'later');
  assert.equal(statusOf(person(), [], 'pneumokokken').level, 'due');
});

test('Masern: vor 1971 geboren gilt als immun', () => {
  assert.equal(statusOf(person({ birthDate: '1965-01-01' }), [], 'masern').level, 'info');
  assert.equal(statusOf(person({ birthDate: '1975-01-01' }), [], 'masern').level, 'open');
  assert.equal(statusOf(person({ birthDate: '1975-01-01' }), [vax('2019-03-01', 'mmr', ['masern'])], 'masern').level, 'ok');
});

test('FSME: Grundimmunisierung und Auffrischung ab 60 alle 3 Jahre', () => {
  const p = person({ indications: ['fsme'] });
  const base = [vax('2015-01-10', 'fsme', ['fsme']), vax('2015-02-20', 'fsme', ['fsme']), vax('2015-10-01', 'fsme', ['fsme']), vax('2018-10-01', 'fsme', ['fsme'])];
  assert.equal(statusOf(p, base, 'fsme').level, 'due');
  const s = statusOf(p, [...base, vax('2025-04-01', 'fsme', ['fsme'])], 'fsme');
  assert.equal(s.level, 'ok');
  assert.equal(s.nextDue, '2028-04-01');
});

test('Laborwerte: Bewertung mit Richtwert, Befund-Referenz und Einheiten', () => {
  const m = person(), w = person({ sex: 'w' });
  const base = { id: 'x', updatedAt: 1, personId: 'p1', date: TODAY };
  assert.equal(evaluate({ ...base, analyteId: 'hb', value: 12.8, unit: 'g/dl' }, w).level, 'ok');
  assert.equal(evaluate({ ...base, analyteId: 'hb', value: 12.8, unit: 'g/dl' }, m).direction, 'low');
  // mmol/l → g/dl
  const hb = evaluate({ ...base, analyteId: 'hb', value: 9.0, unit: 'mmol/l' }, m);
  assert.ok(hb.converted && Math.abs(hb.value! - 14.5) < 0.01);
  // Befund-Referenz hat Vorrang
  assert.equal(evaluate({ ...base, analyteId: 'tsh', value: 4.1, unit: 'mU/l', refLow: 0.27, refHigh: 4.2 }, m).level, 'ok');
  assert.equal(evaluate({ ...base, analyteId: 'tsh', value: 4.1, unit: 'mU/l' }, m).label, 'leicht erhöht');
  // Stufen
  assert.equal(evaluate({ ...base, analyteId: 'hba1c', value: 5.9, unit: '%' }, m).label, 'Vorstufe (Prädiabetes)');
  assert.equal(evaluate({ ...base, analyteId: 'hba1c', value: 41, unit: 'mmol/mol' }, m).level, 'warn');
  assert.equal(evaluate({ ...base, analyteId: 'bp_sys', value: 128, unit: 'mmHg' }, m).label, 'normal');
  assert.equal(evaluate({ ...base, analyteId: 'crp', value: 0.5, qualifier: '<', unit: 'mg/l' }, m).level, 'ok');
  assert.ok(Math.abs(toMain(analyte('glucose')!, 5.5, 'mmol/l')! - 99.1) < 0.1);
  // HDL niedrig
  assert.equal(evaluate({ ...base, analyteId: 'hdl', value: 45, unit: 'mg/dl' }, w).direction, 'low');
});

test('Text-Erkennung (Live Text)', () => {
  const text = `Labor Musterstadt   Befund vom 14.05.2026
Hämoglobin 14,9 g/dl 13,5 - 17,5
HbA1c (IFCC) 39 mmol/mol 20 - 42
Cholesterin gesamt 231 mg/dl < 200 H
LDL-Cholesterin 152 mg/dl
HDL-Cholesterin 52 mg/dl > 40
GPT (ALT) 34 U/l < 50
Gamma-GT 61 U/l <60 H
eGFR (CKD-EPI) 81 ml/min/1,73m²
TSH basal 2,41 mU/l 0,27-4,20
Vitamin D3 (25-OH) 48 nmol/l
CRP <0,5 mg/l < 5,0
Leukozyten 6,2 /nl 4,0-10,0
Kalium
4,4 mmol/l 3,5 - 5,1`;
  const r = parseLabText(text, TODAY);
  assert.equal(r.date, '2026-05-14');
  const get = (id: string) => r.values.find((v) => v.analyteId === id);
  assert.deepEqual([get('hb')!.value, get('hb')!.unit, get('hb')!.refLow, get('hb')!.refHigh], [14.9, 'g/dl', 13.5, 17.5]);
  assert.deepEqual([get('hba1c')!.value, get('hba1c')!.unit], [39, 'mmol/mol']);
  assert.equal(get('chol')!.refHigh, 200);
  assert.equal(get('ldl')!.value, 152);
  assert.equal(get('hdl')!.refLow, 40);
  assert.equal(get('gpt')!.value, 34);
  assert.equal(get('ggt')!.refHigh, 60);
  assert.equal(get('egfr')!.value, 81);
  assert.deepEqual([get('tsh')!.value, get('tsh')!.refLow, get('tsh')!.refHigh], [2.41, 0.27, 4.2]);
  assert.deepEqual([get('vitd')!.value, get('vitd')!.unit], [48, 'nmol/l']);
  assert.deepEqual([get('crp')!.value, get('crp')!.qualifier], [0.5, '<']);
  assert.deepEqual([get('leuko')!.value, get('leuko')!.unit], [6.2, 'Tsd/µl']);
  assert.equal(get('k')!.value, 4.4);
  assert.equal(r.values.length, 13);
});

test('Zusammenführen: neuere Änderung gewinnt, Löschungen kommen an', () => {
  const a: HealthData = { ...emptyData(), persons: [person({ updatedAt: 5 })], vaccinations: [vax('2020-01-01', 'flu', ['influenza'], { id: 'shared', updatedAt: 10 })] };
  const b: HealthData = { ...emptyData(), persons: [person({ name: 'Neu', updatedAt: 9 })],
    vaccinations: [vax('2020-01-01', 'flu', ['influenza'], { id: 'shared', updatedAt: 20, deleted: true }), vax('2021-01-01', 'covid', ['covid'], { id: 'new', updatedAt: 3 })] };
  const { data, stats } = mergeData(a, b);
  assert.equal(data.persons[0].name, 'Neu');
  assert.equal(data.vaccinations.find((v) => v.id === 'shared')!.deleted, true);
  assert.deepEqual(stats, { added: 1, updated: 1, deleted: 1, unchanged: 0 });
  assert.equal(mergeData(data, a).stats.updated, 0);
});

test('Austauschdatei: verschlüsselt, nur mit Passwort lesbar', async () => {
  const d: HealthData = { ...emptyData(), persons: [person()] };
  const file = await encryptExchange(d, 'geheimes Passwort');
  assert.ok(!file.includes('Testperson'));
  assert.deepEqual(await decryptExchange(file, 'geheimes Passwort'), d);
  await assert.rejects(decryptExchange(file, 'falsch'), /Falsches/);
});

test('Vorsorge und offene Punkte', () => {
  const p = person();
  const cs = checkupStatus(p, [{ id: 'c1', updatedAt: 1, personId: 'p1', date: '2020-03-01', typeId: 'darm' }], TODAY);
  assert.equal(cs.find((c) => c.type.id === 'darm')!.level, 'ok');
  assert.equal(cs.find((c) => c.type.id === 'stuhltest')!.level, 'ok');
  assert.equal(cs.find((c) => c.type.id === 'haut')!.level, 'open');
  assert.ok(!cs.some((c) => c.type.id === 'mammo'));
  const data: HealthData = { ...emptyData(), persons: [p], measurements: [{ id: 'm1', updatedAt: 1, personId: 'p1', date: '2026-05-14', analyteId: 'ldl', value: 165, unit: 'mg/dl' }] };
  const todos = todosOf(p, data, TODAY);
  assert.ok(todos.some((t) => t.kind === 'wert' && t.ref === 'ldl'));
  assert.ok(todos.some((t) => t.kind === 'impfung' && t.ref === 'zoster'));
});

test('Excel-Import: Blätter erkennen, abgleichen, erneut übernehmen', async () => {
  assert.equal(cellDate(45000), '2023-03-15');
  assert.equal(cellDate('ca. 09/2013'), '2013-09-01');
  assert.equal(cellDate('31.02.2025'), null);
  assert.equal(matchVaccine('Tetanus, Diphtherie, Keuchhusten, Polio', 'Boostrix Polio').productId, 'tdap-ipv');
  assert.equal(matchVaccine('Hepatitis A+B', '').productId, 'hepab');
  assert.equal(matchVaccine('Pneumokokken', 'Pneumovax 23').productId, 'ppsv23');
  assert.equal(matchVaccine('', 'Shingrix').productId, 'zoster');

  const bytes = new Uint8Array(readFileSync(new URL('./tests/fixtures/beispiel.xlsx', import.meta.url) /* Test läuft gebündelt aus health/ */));
  const tables = await readTables(bytes);
  // Vorhandene Person „Anna“ wird wiederverwendet, ein in der App eingetragener Wert bleibt
  const own = { id: 'eigen', updatedAt: 1, personId: 'anna', date: '2026-01-01', analyteId: 'ldl', value: 120, unit: 'mg/dl' };
  const base: HealthData = { ...emptyData(), persons: [{ id: 'anna', updatedAt: 1, name: 'anna' }], measurements: [own] };
  const plan = planImport(tables, base);
  assert.deepEqual(plan.stats.persons, { added: 1, updated: 1, removed: 0, unchanged: 0 });
  const anna = plan.upserts.persons.find((p) => p.id === 'anna') as Person;
  assert.equal(anna.birthDate, '1964-03-02');
  assert.equal(anna.sex, 'w');
  assert.deepEqual(anna.indications, ['fsme']);
  const ben = plan.upserts.persons.find((p) => p.id !== 'anna') as Person;
  assert.equal(ben.birthDate, '1970-08-15');
  assert.ok(ben.id.startsWith('xl-p-'));

  const v = plan.upserts.vaccinations as Vaccination[];
  assert.equal(plan.stats.vaccinations.added, 7);
  assert.equal(plan.warnings.filter((w) => w.startsWith('Impfungen')).length, 2);
  const boostrix = v.find((x) => x.productId === 'tdap-ipv')!;
  assert.equal(boostrix.batch, 'AB12C345');
  assert.equal(boostrix.personId, 'anna');
  assert.equal(v.find((x) => x.productId === 'td')!.product, 'Td (Erwachsene)');
  assert.ok(v.some((x) => x.productId === 'pcv') && v.some((x) => x.productId === 'ppsv23') && v.some((x) => x.productId === 'je'));
  assert.equal(v.find((x) => x.productId === 'other')!.product, 'Menjugate');

  const m = plan.upserts.measurements as any[];
  assert.equal(m.length, 7);
  assert.equal(m.find((x) => x.analyteId === 'gpt').refHigh, 35);
  assert.equal(m.find((x) => x.analyteId === 'ldl').unit, 'mmol/l');
  assert.equal(m.find((x) => x.analyteId === 'crp').qualifier, '<');
  assert.equal(m.find((x) => x.analyteId === 'hba1c').value, 5.8);
  assert.equal(m.find((x) => x.analyteId === 'lipase').unit, 'U/l');
  assert.equal(m.find((x) => x.analyteId === 'weight').value, 64.5);
  assert.equal(m.find((x) => x.customName === 'Vitamin K2').analyteId, 'custom:vitamin k2');
  assert.equal(new Set(m.filter((x) => x.source === 'Labor X').map((x) => x.batchId)).size, 1);
  assert.ok(plan.warnings.some((w) => w.includes('LDH')));

  const c = plan.upserts.checkups as any[];
  assert.equal(c.find((x) => x.typeId === 'darm').nextDue, '2025-03-01');
  assert.equal(c.find((x) => x.typeId === 'other').name, 'Osteoporose-Messung');

  // Übernehmen und dieselbe Datei erneut lesen: nichts ändert sich
  const after: HealthData = { ...emptyData() };
  for (const k of ['persons', 'vaccinations', 'measurements', 'checkups'] as const) {
    const map = new Map((base[k] as any[]).map((r) => [r.id, r]));
    for (const r of plan.upserts[k]) map.set(r.id, { ...r, updatedAt: 2 });
    (after as any)[k] = [...map.values()];
  }
  const again = planImport(tables, after);
  for (const k of ['persons', 'vaccinations', 'measurements', 'checkups'] as const) {
    assert.equal(again.upserts[k].length, 0, k);
    assert.equal(again.removals[k].length, 0, k);
  }
  // Eine Zeile fehlt in der neuen Datei → nur dieser importierte Eintrag wird entfernt, der eigene bleibt
  const fewer = tables.map((t) => (t.name === 'Blutwerte' ? { ...t, rows: t.rows.filter((r) => r[2] !== 'Lipase') } : t));
  const third = planImport(fewer, after);
  assert.equal(third.removals.measurements.length, 1);
  assert.ok(!third.removals.measurements.includes('eigen'));
  // Ohne Blatt „Vorsorge“ wird dort nichts entfernt
  assert.equal(planImport(tables.filter((t) => t.name !== 'Vorsorge'), after).removals.checkups.length, 0);
});

const meas = (date: string, analyteId: string, value: number, unit: string, o: Partial<Measurement> = {}): Measurement =>
  ({ id: 'm' + ++n, updatedAt: 1, personId: 'p1', date, analyteId, value, unit, ...o });

test('Persönlicher Zielwert geht vor dem Normbereich', () => {
  const m = meas('2026-05-01', 'ldl', 110, 'mg/dl');
  assert.equal(evaluate(m, person()).level, 'ok');
  const strict = person({ targets: { ldl: { high: 70, note: 'Dr. Test' } } });
  const e = evaluate(m, strict);
  assert.equal(e.level, 'warn');
  assert.equal(e.direction, 'high');
  assert.equal(e.target!.met, false);
  assert.match(e.label, /Zielwert/);
  assert.equal(evaluate(meas('2026-05-01', 'ldl', 65, 'mg/dl'), strict).target!.met, true);
  // Umrechnung: 1,5 mmol/l ≈ 58 mg/dl → Ziel erreicht
  assert.equal(evaluate(meas('2026-05-01', 'ldl', 1.5, 'mmol/l'), strict).target!.met, true);
});

test('Trend: steigt seit drei Befunden, auch im Normbereich', () => {
  const p = person();
  const data: HealthData = { ...emptyData(), persons: [p], measurements: [
    meas('2022-01-10', 'ggt', 22, 'U/l'), meas('2023-02-10', 'ggt', 28, 'U/l'), meas('2024-03-10', 'ggt', 35, 'U/l'), meas('2025-04-10', 'ggt', 44, 'U/l'),
    meas('2023-01-10', 'hb', 15, 'g/dl'), meas('2024-01-10', 'hb', 15.05, 'g/dl'), meas('2025-01-10', 'hb', 14.9, 'g/dl'),
  ] };
  const ggt = seriesOf(p, data).find((s) => s.analyteId === 'ggt')!;
  const tr = detectTrend(ggt, p)!;
  assert.equal(tr.direction, 'up');
  assert.equal(tr.count, 4);
  assert.equal(tr.worsening, true);
  assert.match(tr.text, /Steigt seit 4 Befunden/);
  assert.equal(detectTrend(seriesOf(p, data).find((s) => s.analyteId === 'hb')!, p), null);
  const todos = todosOf(p, data, TODAY);
  assert.ok(todos.some((t) => t.kind === 'trend' && t.ref === 'ggt'));
  // Älter als 3 Jahre → kein offener Punkt mehr
  assert.ok(!todosOf(p, data, '2029-12-01').some((t) => t.kind === 'trend'));
});

test('Reise-Check: Gültigkeit zur Reisezeit', () => {
  const p = person();
  const list = [
    vax('2018-03-01', 'td', ['tetanus', 'diphtherie']),
    vax('2024-01-10', 'hepa', ['hepa']),
    vax('2024-08-10', 'hepa', ['hepa']),
    vax('2022-02-01', 'typhus', ['typhus'], { product: 'Typhim Vi' }),
    vax('2015-05-05', 'gelbfieber', ['gelbfieber']),
  ];
  const r = travelCheck(p, list, { destinations: ['th'], depart: '2027-02-01', ret: '2028-03-15' }, TODAY);
  const item = (id: string) => r.items.find((i) => i.id === r.items.find((x) => x.name.startsWith(id))?.id)!;
  assert.equal(item('Tetanus').state, 'refresh');   // gültig nur bis 03/2028, Rückkehr danach
  assert.equal(item('Hepatitis A').state, 'ok');
  assert.equal(item('Typhus').state, 'refresh');    // 3 Jahre → 02/2025 abgelaufen
  assert.equal(item('Gelbfieber').state, 'ok');
  assert.equal(item('Tollwut').state, 'missing');
  assert.equal(item('Tollwut').need, 'je nach Reise');
  assert.ok(r.malaria && r.tropics);
  const cruise = travelCheck(p, list, { destinations: [], depart: '2027-02-01', ret: '2027-02-15', cruise: true }, TODAY);
  assert.equal(cruise.items.find((i) => i.id === 'influenza')!.state, 'missing');
});

test('Kalender: Termine und neutrale Titel', () => {
  const p = person();
  const data: HealthData = { ...emptyData(), persons: [p], vaccinations: [vax('2017-06-01', 'td', ['tetanus', 'diphtherie'])],
    visits: [{ id: 'v1', updatedAt: 1, personId: 'p1', date: '2026-11-01', doctor: 'Dr. Test', nextDate: '2027-01-20' }] };
  const ev = upcomingEvents([p], data, TODAY);
  const tet = ev.find((e) => e.uid.endsWith('impfung-tetanus'))!;
  assert.equal(tet.date, '2027-06-01');
  assert.ok(ev.some((e) => e.uid.endsWith('termin-v1') && e.date === '2027-01-20'));
  assert.ok(ev.find((e) => e.uid.endsWith('impfung-zoster'))!.overdue);
  const neutral = buildICS(ev, true);
  assert.ok(neutral.startsWith('BEGIN:VCALENDAR') && neutral.includes('DTSTART;VALUE=DATE:20270601'));
  assert.ok(!neutral.includes('Tetanus') && !neutral.includes('Gürtelrose'));
  assert.ok(buildICS(ev, false).includes('Tetanus'));
  assert.ok(neutral.split('\r\n').every((l) => l.length <= 75));
});

test('Austauschdatei mit Dokumenten und älteren Dateien', async () => {
  const d: HealthData = { ...emptyData(), persons: [person()], documents: [{ id: 'd1', updatedAt: 1, personId: 'p1', date: '2026-01-01', title: 'Befund', category: 'befund', mime: 'image/jpeg', size: 3 }] };
  const file = await encryptExchange(d, 'geheimes Passwort', 100_000, { d1: new Uint8Array([1, 2, 255]) });
  const { data, files } = await decryptExchangeWithFiles(file, 'geheimes Passwort');
  assert.deepEqual([...files.d1], [1, 2, 255]);
  assert.equal(data.documents.length, 1);
  // Eine Datei der ersten App-Version (ohne neue Sammlungen) wird ergänzt
  const old = { format: 'gesundheit', version: 1, persons: [person()], vaccinations: [], measurements: [], checkups: [] } as unknown as HealthData;
  const merged = mergeData({ ...emptyData() }, old).data;
  assert.deepEqual(merged.medications, []);
});

test('Excel-Import: Medikamente, Diagnosen, Arztbesuche', () => {
  const tables = [
    { name: 'Medikamente', rows: [['Person', 'Medikament', 'Dosis', 'Wofür', 'Seit', 'Bis'], ['Ben', 'Testostatin', '10 mg', 'Cholesterin', '01.03.2020', null], ['Ben', 'Altmittel', null, null, 43000, 44000]] },
    { name: 'Diagnosen', rows: [['Person', 'Art', 'Bezeichnung', 'Reaktion', 'Seit'], ['Ben', 'Allergie', 'Penicillin', 'Ausschlag', null], ['Ben', 'Diagnose', 'Fettleber', null, '2019']] },
    { name: 'Arztbesuche', rows: [['Person', 'Datum', 'Arzt', 'Fachrichtung', 'Anlass', 'Ergebnis', 'Nächster Termin'], ['Ben', '12.05.2026', 'Dr. Test', 'Hausarzt', 'Kontrolle', 'ok', '12.11.2026']] },
  ];
  const plan = planImport(tables as any, emptyData());
  const meds = plan.upserts.medications as any[];
  assert.equal(meds.length, 2);
  assert.equal(meds[0].start, '2020-03-01');
  assert.equal(meds[1].end, cellDate(44000));
  const conds = plan.upserts.conditions as any[];
  assert.equal(conds.find((c) => c.name === 'Penicillin').kind, 'allergie');
  assert.equal(conds.find((c) => c.name === 'Fettleber').kind, 'diagnose');
  assert.ok(plan.warnings.some((w) => w.includes('2019')));
  assert.equal((plan.upserts.visits[0] as any).nextDate, '2026-11-12');
  assert.equal(plan.stats.persons.added, 1);
});

test('Excel-Export: zurück übernehmen ohne Änderungen, Löschen und Überschreiben erkennen', async () => {
  const bytes = new Uint8Array(readFileSync(new URL('./tests/fixtures/beispiel.xlsx', import.meta.url)));
  const data: HealthData = emptyData();
  const plan = planImport(await readTables(bytes), data);
  for (const c of ['persons', 'vaccinations', 'measurements', 'checkups', 'medications', 'conditions', 'visits'] as const) {
    (data[c] as unknown[]).push(...plan.upserts[c].map((r) => ({ ...r, updatedAt: 1 })));
  }
  const ben = data.persons[0];
  // In der App eingetragen: Impfung mit Teilkomponenten, Wert mit „<“, Text-Ergebnis, Allergie mit „allergie“ im Namen als Diagnose, Arztbesuch
  data.vaccinations.push({ id: 'v1', updatedAt: 1, personId: ben.id, date: '2025-10-01', productId: 'flu', components: ['influenza'], product: 'Efluelda', batch: 'X12' });
  data.vaccinations.push({ id: 'v2', updatedAt: 1, personId: ben.id, date: '2024-05-01', productId: 'other', components: ['sonstige'], product: 'Erfundenimpfung', note: 'Test & <x>' });
  data.measurements.push({ id: 'm1', updatedAt: 1, personId: ben.id, date: '2026-02-01', analyteId: 'crp', value: 0.5, qualifier: '<', unit: 'mg/l', batchId: 'b1' });
  data.measurements.push({ id: 'm2', updatedAt: 1, personId: ben.id, date: '2026-02-01', analyteId: 'custom:Testwert', customName: 'Testwert', text: 'negativ', batchId: 'b1' });
  data.conditions.push({ id: 'c1', updatedAt: 1, personId: ben.id, kind: 'diagnose', name: 'Allergie-Abklärung' });
  data.visits.push({ id: 'a1', updatedAt: 1, personId: ben.id, date: '2026-03-01', doctor: 'Dr. Erfunden', nextDate: '2026-09-01' });
  const tables = await readTables(exportXlsx(data, '2026-12-16'));
  const back = planImport(tables, data);
  for (const c of ['persons', 'vaccinations', 'measurements', 'checkups', 'medications', 'conditions', 'visits'] as const) {
    assert.equal(back.upserts[c].length + back.removals[c].length, 0, `${c}: ${JSON.stringify(back.upserts[c])} ${back.removals[c]}`);
  }
  // In Excel geändert: Charge der Grippeimpfung → wird aktualisiert, Vorlage bleibt
  const imp = tables.find((t) => t.name === 'Impfungen')!;
  const h = imp.rows[0].map(String);
  const row = imp.rows.find((r) => r.includes('v1'))!;
  row[h.indexOf('Charge')] = 'Y99';
  const upd = planImport(tables, data);
  assert.equal(upd.upserts.vaccinations.length, 1);
  const v1 = upd.upserts.vaccinations[0] as Vaccination;
  assert.deepEqual([v1.productId, v1.batch, v1.components], ['flu', 'Y99', ['influenza']]);
  // Zeile in Excel gelöscht → wird entfernt
  const besuche = tables.find((t) => t.name === 'Arztbesuche')!;
  besuche.rows = besuche.rows.filter((r) => !r.includes('a1'));
  assert.deepEqual(planImport(tables, data).removals.visits, ['a1']);
  // Inzwischen in der App geändert → Warnung
  const changed = { ...data, visits: data.visits.map((v) => (v.id === 'a1' ? { ...v, updatedAt: 500 } : v)) };
  const warn = overwrittenSince(planImport(tables, changed), changed, 100);
  assert.equal(warn.length, 1);
  assert.match(warn[0], /^Arztbesuch Dr\. Erfunden, 01\.03\.2026 \(.+\) – in der App angelegt oder geändert, würde entfernt$/);
});

let failed = 0;
test('Weitergabe an den Notfallordner', () => {
  const d = emptyData();
  d.persons.push(person(), person({ id: 'p2', name: 'Ohne Angaben' }));
  d.conditions.push(
    { id: 'c1', updatedAt: 1, personId: 'p1', kind: 'allergie', name: 'Penicillin', reaction: 'Hautausschlag' },
    { id: 'c2', updatedAt: 1, personId: 'p1', kind: 'diagnose', name: 'Bluthochdruck' },
    { id: 'c3', updatedAt: 1, personId: 'p1', kind: 'diagnose', name: 'Bronchitis', until: '2025-03-01' },
    { id: 'c4', updatedAt: 1, personId: 'p1', kind: 'allergie', name: 'Nüsse', deleted: true });
  d.medications.push(
    { id: 'm1', updatedAt: 1, personId: 'p1', name: 'Ramipril', dose: '5 mg morgens', reason: 'Bluthochdruck' },
    { id: 'm2', updatedAt: 1, personId: 'p1', name: 'Antibiotikum', end: '2025-03-10' });
  d.visits.push(
    { id: 'v1', updatedAt: 1, personId: 'p1', date: '2024-01-10', doctor: 'Dr. Alt', specialty: 'Allgemeinmedizin' },
    { id: 'v2', updatedAt: 1, personId: 'p1', date: '2026-05-10', doctor: 'Dr. Neu', specialty: 'Hausarzt' },
    { id: 'v3', updatedAt: 1, personId: 'p1', date: '2026-09-10', doctor: 'Dr. Auge', specialty: 'Augenheilkunde' });
  const sheets = notfallSheets(d, TODAY);
  assert.equal(readHandoff(sheets.map((s) => ({ name: s.name, rows: s.rows }))), 'gesundheit');
  const [head, p1, p2] = sheets[1].rows;
  assert.deepEqual(head, ['Name', 'Allergien', 'Vorerkrankungen', 'Medikamente', 'Hausarzt']);
  assert.deepEqual(p1, ['Testperson', 'Penicillin (Hautausschlag)', 'Bluthochdruck', 'Ramipril, 5 mg morgens, gegen Bluthochdruck', 'Dr. Neu']);
  assert.deepEqual(p2, ['Ohne Angaben', undefined, undefined, undefined, undefined]);
});

test('Gerät und Entsperrung: Bezeichnungen und Hilfe bei Fehlern', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
  assert.equal(deviceKind(iphone, 5), 'iphone');
  assert.equal(deviceKind(mac, 0), 'mac');
  assert.equal(deviceKind(mac, 5), 'ipad', 'iPads melden sich als Mac');
  assert.equal(deviceKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 0), 'other');
  const m = deviceText('mac'), i = deviceText('iphone');
  assert.deepEqual([m.bio, m.diesem, i.bio, i.diesem], ['Touch ID', 'diesem Mac', 'Face ID', 'diesem iPhone']);
  assert.match(setupProblem(new VaultError('cancelled'), false, m)!, /zugeklappt.*Schlüsselbund.*Passwort festlegen/);
  assert.match(setupProblem(new VaultError('cancelled'), false, i)!, /^Face ID wurde abgebrochen.*Passwort festlegen/);
  assert.match(setupProblem(new VaultError('confirm'), false, m)!, /„Mit Touch ID schützen“/);
  assert.match(setupProblem(new VaultError('confirm'), true, m)!, /„Touch ID einrichten“ tippen\.$/);
  assert.match(setupProblem(new VaultError('prf-unsupported'), false, i)!, /ab iOS 18/);
  assert.equal(setupProblem(new DOMException('voll', 'QuotaExceededError'), false, m), null, 'Speicherfehler ist kein Touch-ID-Problem');
  assert.equal(setupProblem(new Error('x'), false, m), null);
  assert.equal(unlockProblem(new VaultError('wrong-password'), true, m), 'Falsches Passwort.');
  assert.match(unlockProblem(new VaultError('cancelled'), true, m), /^Touch ID wurde abgebrochen.*Passwort eingeben/);
  assert.doesNotMatch(unlockProblem(new VaultError('cancelled'), false, i), /Passwort/);
});

for (const [name, fn] of tests) {
  try { await fn(); console.log('✓ ' + name); }
  catch (e) { failed++; console.log('✗ ' + name); console.log(e); }
}
console.log(failed ? `${failed} Test(s) fehlgeschlagen` : `Alle ${tests.length} Tests bestanden`);
process.exit(failed ? 1 : 0);
