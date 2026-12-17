// Impfungen: Impfstoff-Vorlagen und Bewertung des Impfstatus nach den STIKO-Empfehlungen für Erwachsene
// (Stand der Regeln: STIKO-Empfehlungen 2025/2026). Die App gibt Hinweise – die Entscheidung trifft die Ärztin bzw. der Arzt.
import { ISODate, addMonths, addYears, ageOn, daysBetween, formatDE, formatMonth, parts } from './dates';
import type { Indication, Person, Vaccination } from './model';

export interface Product { id: string; label: string; examples: string; components: string[] }

export const PRODUCTS: Product[] = [
  { id: 'tdap', label: 'Tetanus + Diphtherie + Keuchhusten (Tdap)', examples: 'z. B. Boostrix, Covaxis', components: ['tetanus', 'diphtherie', 'pertussis'] },
  { id: 'tdap-ipv', label: 'Tetanus + Diphtherie + Keuchhusten + Polio', examples: 'z. B. Boostrix Polio, Repevax', components: ['tetanus', 'diphtherie', 'pertussis', 'polio'] },
  { id: 'td', label: 'Tetanus + Diphtherie (Td)', examples: 'z. B. Td-pur, Td-Impfstoff Mérieux', components: ['tetanus', 'diphtherie'] },
  { id: 'td-ipv', label: 'Tetanus + Diphtherie + Polio', examples: 'z. B. Revaxis', components: ['tetanus', 'diphtherie', 'polio'] },
  { id: 't', label: 'Nur Tetanus', examples: 'z. B. Tetanol pur', components: ['tetanus'] },
  { id: 'flu', label: 'Grippe (Influenza)', examples: 'z. B. Efluelda, Fluad, Vaxigrip, Influsplit', components: ['influenza'] },
  { id: 'covid', label: 'COVID-19', examples: 'z. B. Comirnaty, Spikevax', components: ['covid'] },
  { id: 'pcv', label: 'Pneumokokken – Konjugatimpfstoff (PCV20/PCV21)', examples: 'z. B. Prevenar 20, Capvaxive', components: ['pneumokokken'] },
  { id: 'ppsv23', label: 'Pneumokokken – Polysaccharid (PPSV23)', examples: 'z. B. Pneumovax 23', components: ['pneumokokken'] },
  { id: 'pcv-old', label: 'Pneumokokken – älterer Konjugatimpfstoff (PCV13/PCV15)', examples: 'z. B. Prevenar 13, Vaxneuvance', components: ['pneumokokken'] },
  { id: 'zoster', label: 'Gürtelrose (Herpes zoster, Totimpfstoff)', examples: 'Shingrix', components: ['zoster'] },
  { id: 'zoster-live', label: 'Gürtelrose – Lebendimpfstoff (alt)', examples: 'Zostavax', components: ['zoster'] },
  { id: 'rsv', label: 'RSV', examples: 'z. B. Arexvy, Abrysvo, mResvia', components: ['rsv'] },
  { id: 'mmr', label: 'Masern + Mumps + Röteln (MMR)', examples: 'z. B. M-M-RVaxPro, Priorix', components: ['masern'] },
  { id: 'fsme', label: 'FSME (Zecken)', examples: 'z. B. FSME-Immun, Encepur', components: ['fsme'] },
  { id: 'ipv', label: 'Polio', examples: 'z. B. IPV Merieux', components: ['polio'] },
  { id: 'hepa', label: 'Hepatitis A', examples: 'z. B. Havrix, Vaqta, Avaxim', components: ['hepa'] },
  { id: 'hepb', label: 'Hepatitis B', examples: 'z. B. Engerix-B, HBVaxPro, Heplisav B', components: ['hepb'] },
  { id: 'hepab', label: 'Hepatitis A + B', examples: 'Twinrix', components: ['hepa', 'hepb'] },
  { id: 'typhus', label: 'Typhus', examples: 'z. B. Typhim Vi, Vivotif', components: ['typhus'] },
  { id: 'tollwut', label: 'Tollwut', examples: 'z. B. Rabipur, Verorab', components: ['tollwut'] },
  { id: 'gelbfieber', label: 'Gelbfieber', examples: 'Stamaril', components: ['gelbfieber'] },
  { id: 'je', label: 'Japanische Enzephalitis', examples: 'Ixiaro', components: ['je'] },
  { id: 'menacwy', label: 'Meningokokken ACWY', examples: 'z. B. Nimenrix, Menveo, MenQuadfi', components: ['menacwy'] },
  { id: 'menb', label: 'Meningokokken B', examples: 'z. B. Bexsero, Trumenba', components: ['menb'] },
  { id: 'cholera', label: 'Cholera', examples: 'Dukoral', components: ['cholera'] },
  { id: 'other', label: 'Andere Impfung', examples: 'Name selbst eingeben', components: ['sonstige'] },
];
const productById = new Map(PRODUCTS.map((p) => [p.id, p]));
export const product = (id: string) => productById.get(id);
export function vaccinationLabel(v: Vaccination): string {
  if (v.productId === 'other') return v.product || 'Andere Impfung';
  const p = productById.get(v.productId);
  return p ? p.label : v.product || v.productId;
}

/** Status-Stufen: fällig (rot), bald (orange), offen (orange, bitte prüfen), ok (grün), geplant (blau), nur bei Bedarf (grau). */
export type VaxLevel = 'due' | 'soon' | 'open' | 'ok' | 'later' | 'info';
export const VAX_LEVEL_ORDER: VaxLevel[] = ['due', 'soon', 'open', 'later', 'ok', 'info'];
export const VAX_LEVEL_TEXT: Record<VaxLevel, string> = { due: 'fällig', soon: 'bald fällig', open: 'bitte prüfen', ok: 'aktuell', later: 'geplant', info: 'bei Bedarf' };

export type DiseaseGroup = 'standard' | 'indikation' | 'reise' | 'sonstige';
export const GROUP_TEXT: Record<DiseaseGroup, string> = {
  standard: 'Standardimpfungen für Erwachsene', indikation: 'Je nach Lebensumständen', reise: 'Reiseimpfungen', sonstige: 'Weitere Impfungen',
};

export interface Disease { id: string; name: string; group: DiseaseGroup; about: string }

export const DISEASES: Disease[] = [
  { id: 'tetanus', name: 'Tetanus (Wundstarrkrampf)', group: 'standard', about: 'Erreger gelangen über Wunden in den Körper. Erwachsene frischen den Schutz alle 10 Jahre auf, meist zusammen mit Diphtherie.' },
  { id: 'diphtherie', name: 'Diphtherie', group: 'standard', about: 'Bakterielle Infektion der Atemwege. Auffrischung alle 10 Jahre, in der Regel als Kombination mit Tetanus.' },
  { id: 'pertussis', name: 'Keuchhusten (Pertussis)', group: 'standard', about: 'Auch Erwachsene erkranken und können Säuglinge (z. B. Enkel) anstecken. Empfohlen ist eine Impfung im Erwachsenenalter – am einfachsten mit der nächsten Tetanus-Auffrischung als Dreifach-Kombination (Tdap).' },
  { id: 'influenza', name: 'Grippe (Influenza)', group: 'standard', about: 'Ab 60 Jahren (und bei chronischen Erkrankungen) jedes Jahr im Herbst empfohlen, idealerweise Oktober bis Mitte Dezember. Ab 60 mit einem Hochdosis- oder verstärkten Impfstoff.' },
  { id: 'covid', name: 'COVID-19', group: 'standard', about: 'Ab 60 Jahren (und bei Risiko) jährliche Auffrischung im Herbst, frühestens 12 Monate nach der letzten Impfung oder Infektion.' },
  { id: 'pneumokokken', name: 'Pneumokokken (Lungenentzündung)', group: 'standard', about: 'Ab 60 Jahren einmalig mit einem Konjugatimpfstoff (PCV20 oder PCV21). Wer früher nur PPSV23 bekommen hat, erhält PCV20/21 frühestens 6 Jahre danach.' },
  { id: 'zoster', name: 'Gürtelrose (Herpes zoster)', group: 'standard', about: 'Ab 60 Jahren (bei Grunderkrankungen ab 50) zwei Impfungen mit dem Totimpfstoff im Abstand von 2 bis 6 Monaten. Danach keine Auffrischung nötig.' },
  { id: 'rsv', name: 'RSV (Atemwegsinfekt)', group: 'standard', about: 'Ab 75 Jahren einmalig empfohlen, bei schweren Grunderkrankungen bereits ab 60. Eine Auffrischung ist bisher nicht vorgesehen.' },
  { id: 'masern', name: 'Masern (MMR)', group: 'standard', about: 'Nach 1970 Geborene ohne oder mit nur einer Impfung in der Kindheit (oder unklarem Status) sollen einmal mit MMR geimpft werden. Vor 1971 Geborene gelten als immun.' },
  { id: 'fsme', name: 'FSME (Zecken)', group: 'indikation', about: 'Für Menschen, die sich in Risikogebieten in der Natur aufhalten – Baden-Württemberg und Bayern sind fast flächendeckend Risikogebiet, ebenso viele Urlaubsregionen (z. B. Österreich). Grundimmunisierung mit 3 Impfungen, erste Auffrischung nach 3 Jahren, danach alle 5 Jahre (ab 50 bzw. 60 Jahren je nach Impfstoff alle 3 Jahre).' },
  { id: 'polio', name: 'Polio (Kinderlähmung)', group: 'indikation', about: 'Nach der Grundimmunisierung in der Kindheit nur noch vor Reisen in Länder mit Polio-Risiko auffrischen, wenn die letzte Impfung über 10 Jahre her ist.' },
  { id: 'hepa', name: 'Hepatitis A', group: 'indikation', about: 'Vor allem für Reisen (z. B. Mittelmeerraum, Asien, Afrika, Lateinamerika). Zwei Impfungen im Abstand von 6–12 Monaten schützen sehr lange.' },
  { id: 'hepb', name: 'Hepatitis B', group: 'indikation', about: 'Bei erhöhtem Risiko (z. B. Beruf, Reisen, chronische Erkrankungen). Grundimmunisierung mit 3 Impfungen (Heplisav B: 2), danach meist kein Auffrischen nötig.' },
  { id: 'typhus', name: 'Typhus', group: 'reise', about: 'Reiseimpfung, z. B. für Südasien. Der Impfschutz hält etwa 3 Jahre (Spritze) bzw. 1 Jahr (Schluckimpfung).' },
  { id: 'tollwut', name: 'Tollwut', group: 'reise', about: 'Reiseimpfung bei Kontakt mit Tieren in Risikoländern.' },
  { id: 'gelbfieber', name: 'Gelbfieber', group: 'reise', about: 'Für Reisen in Teile Afrikas und Südamerikas, teils vorgeschrieben. Eine Impfung gilt in der Regel lebenslang.' },
  { id: 'je', name: 'Japanische Enzephalitis', group: 'reise', about: 'Reiseimpfung für Teile Asiens. Zwei Impfungen, Auffrischung nach 1–2 Jahren bei weiterem Risiko.' },
  { id: 'menacwy', name: 'Meningokokken ACWY', group: 'reise', about: 'Reiseimpfung, z. B. Pilgerreisen oder Afrika („Meningitisgürtel“).' },
  { id: 'menb', name: 'Meningokokken B', group: 'reise', about: 'Nur bei besonderem Risiko.' },
  { id: 'cholera', name: 'Cholera', group: 'reise', about: 'Schluckimpfung, nur bei besonderem Risiko auf Reisen.' },
];
const diseaseById = new Map(DISEASES.map((d) => [d.id, d]));
export const disease = (id: string) => diseaseById.get(id);

export interface VaxStatus {
  disease: Disease;
  level: VaxLevel;
  title: string;
  detail: string;
  nextDue?: ISODate;
  doses: Vaccination[];
  /** Für diese Person empfohlen (Standardimpfung im passenden Alter oder Indikation gesetzt) */
  recommended: boolean;
}

const SOON_DAYS = 90;

interface Ctx { person: Person; today: ISODate; age: number | null; birthYear: number | null; has: (i: Indication) => boolean }

function dueLevel(next: ISODate, today: ISODate): VaxLevel {
  const d = daysBetween(today, next);
  return d <= 0 ? 'due' : d <= SOON_DAYS ? 'soon' : 'ok';
}

/** Alter zum Zeitpunkt einer Impfung (null bei unbekanntem Geburtsdatum). */
const ageAt = (ctx: Ctx, date: ISODate) => (ctx.person.birthDate ? ageOn(ctx.person.birthDate, date) : null);

/** Datum, an dem die Person ein Alter erreicht. */
const birthdayAt = (ctx: Ctx, age: number) => (ctx.person.birthDate ? addYears(ctx.person.birthDate, age) : undefined);

export function vaccinationStatus(person: Person, all: Vaccination[], today: ISODate): VaxStatus[] {
  const mine = all.filter((v) => !v.deleted && v.personId === person.id).sort((a, b) => a.date.localeCompare(b.date));
  const age = person.birthDate ? ageOn(person.birthDate, today) : null;
  const ctx: Ctx = { person, today, age, birthYear: person.birthDate ? parts(person.birthDate).y : null, has: (i) => !!person.indications?.includes(i) };
  const dosesOf = (c: string) => mine.filter((v) => v.components.includes(c));
  const result: VaxStatus[] = [];
  for (const d of DISEASES) {
    const doses = dosesOf(d.id);
    const r = RULES[d.id]?.(ctx, doses, mine) ?? generic(ctx, doses);
    result.push({ disease: d, doses, ...r });
  }
  // Weitere (freie) Impfungen gruppiert nach Namen
  const others = new Map<string, Vaccination[]>();
  for (const v of mine.filter((x) => x.components.includes('sonstige'))) {
    const key = (v.product || 'Andere Impfung').trim();
    others.set(key, [...(others.get(key) ?? []), v]);
  }
  for (const [name, doses] of others) {
    const last = doses[doses.length - 1];
    result.push({ disease: { id: 'sonstige:' + name, name, group: 'sonstige', about: 'Selbst erfasste Impfung.' }, doses, level: 'info',
      title: `Zuletzt am ${formatDE(last.date)}`, detail: 'Schutzdauer bitte ärztlich klären.', recommended: false });
  }
  return result;
}

type Rule = (ctx: Ctx, doses: Vaccination[], all: Vaccination[]) => Omit<VaxStatus, 'disease' | 'doses'>;

const last = (doses: Vaccination[]) => doses[doses.length - 1];
const ageUnknown = 'Geburtsdatum fehlt – unter „Daten → Personen“ eintragen, dann prüft die App die Altersempfehlungen.';

function interval(ctx: Ctx, doses: Vaccination[], years: number, what: string): Omit<VaxStatus, 'disease' | 'doses'> {
  if (!doses.length) return { level: 'open', title: 'Keine Impfung erfasst', detail: `Bitte im Impfpass nachsehen und die letzte ${what} eintragen. Auffrischung alle ${years} Jahre.`, recommended: true };
  const next = addYears(last(doses).date, years);
  const level = dueLevel(next, ctx.today);
  const title = level === 'due' ? `Auffrischung fällig seit ${formatMonth(next)}` : level === 'soon' ? `Auffrischung fällig ab ${formatDE(next)}` : `Geschützt bis ca. ${formatMonth(next)}`;
  return { level, title, detail: `Letzte Impfung am ${formatDE(last(doses).date)}. Auffrischung alle ${years} Jahre.`, nextDue: next, recommended: true };
}

/** Saison der Grippeimpfung: ab August zählt eine Impfung für den kommenden Winter. */
const season = (d: ISODate) => { const p = parts(d); return p.m >= 8 ? p.y : p.y - 1; };
const seasonText = (s: number) => `${s}/${String(s + 1).slice(2)}`;

const RULES: Record<string, Rule> = {
  tetanus: (ctx, doses) => interval(ctx, doses, 10, 'Tetanus-Impfung'),
  diphtherie: (ctx, doses) => interval(ctx, doses, 10, 'Diphtherie-Impfung'),

  pertussis(ctx, doses, all) {
    const adult = doses.filter((v) => { const a = ageAt(ctx, v.date); return a === null || a >= 18; });
    if (adult.length) return { level: 'ok', title: `Erwachsenen-Impfung erfolgt (${formatDE(last(adult).date)})`, detail: 'Einmalige Impfung im Erwachsenenalter liegt vor. Bei Kontakt zu Neugeborenen kann eine erneute Impfung sinnvoll sein, wenn die letzte über 10 Jahre her ist.', recommended: true };
    const tet = interval(ctx, all.filter((v) => v.components.includes('tetanus')), 10, 'Tetanus-Impfung');
    if (tet.level === 'due' || tet.level === 'soon' || tet.level === 'open') {
      return { level: tet.level === 'open' ? 'open' : tet.level, title: 'Bei der nächsten Tetanus-Impfung mitimpfen', detail: 'Für die fällige Tetanus/Diphtherie-Auffrischung einen Kombinationsimpfstoff mit Keuchhusten (Tdap) wählen.', nextDue: tet.nextDue, recommended: true };
    }
    return { level: 'later', title: `Mit der nächsten Tetanus-Auffrischung (${formatMonth(tet.nextDue!)})`, detail: 'Keuchhusten-Impfung im Erwachsenenalter noch nicht erfasst. Am einfachsten zusammen mit der nächsten Tetanus/Diphtherie-Auffrischung als Tdap-Kombination. Bei Kontakt zu Säuglingen (z. B. Enkel) auch früher sinnvoll.', nextDue: tet.nextDue, recommended: true };
  },

  influenza(ctx, doses) {
    const rec = (ctx.age !== null && ctx.age >= 60) || ctx.has('chronisch');
    const now = season(ctx.today);
    const m = parts(ctx.today).m;
    const nextAutumn = `${m >= 10 ? parts(ctx.today).y + 1 : parts(ctx.today).y}-10-01`;
    const l = doses.length ? last(doses) : null;
    if (l && season(l.date) === now) {
      return { level: 'ok', title: `Für die Saison ${seasonText(now)} geimpft`, detail: `Geimpft am ${formatDE(l.date)}. Nächste Impfung im Herbst ${now + 1}.`, nextDue: `${now + 1}-10-01`, recommended: rec || !!l };
    }
    if (!rec && !l) {
      return { level: 'info', title: ctx.age === null ? 'Ab 60 Jahren jährlich empfohlen' : `Empfohlen ab 60 (ab ${formatMonth(birthdayAt(ctx, 60)!)})`, detail: ctx.age === null ? ageUnknown : 'Vorher nur bei chronischen Erkrankungen oder besonderem Risiko. Freiwillig jederzeit möglich.', nextDue: undefined, recommended: false };
    }
    const lastText = l ? ` Letzte Grippeimpfung am ${formatDE(l.date)}.` : '';
    if (m >= 10 || m <= 3) {
      return { level: 'due', title: `Für die Saison ${seasonText(now)} noch nicht geimpft`, detail: `Am besten von Oktober bis Mitte Dezember impfen, aber auch später im Winter noch sinnvoll.${lastText}`, nextDue: m >= 10 ? `${now}-10-01` : ctx.today, recommended: true };
    }
    return { level: m >= 8 ? 'soon' : 'later', title: `Nächste Impfung im Herbst ${parts(nextAutumn).y}`, detail: `Jährlich im Herbst, am besten Oktober bis Mitte Dezember.${lastText}`, nextDue: nextAutumn, recommended: true };
  },

  covid(ctx, doses) {
    const rec = (ctx.age !== null && ctx.age >= 60) || ctx.has('chronisch');
    const l = doses.length ? last(doses) : null;
    if (!rec) {
      if (l) return { level: 'info', title: `Zuletzt am ${formatDE(l.date)}`, detail: 'Unter 60 Jahren ohne Risikofaktoren ist nach der Grundimmunität keine regelmäßige Auffrischung empfohlen.' + (ctx.age === null ? ' ' + ageUnknown : ''), recommended: false };
      return { level: 'info', title: ctx.age === null ? 'Ab 60 Jahren jährlich empfohlen' : `Jährliche Auffrischung ab 60 (ab ${formatMonth(birthdayAt(ctx, 60)!)})`, detail: ctx.age === null ? ageUnknown : 'Vorher nur bei Risikofaktoren.', recommended: false };
    }
    if (!l) return { level: 'open', title: 'Keine Impfung erfasst', detail: 'Ab 60 jährliche Auffrischung im Herbst. Bitte vorhandene Impfungen nachtragen.', recommended: true };
    const next = addMonths(l.date, 12);
    const level = dueLevel(next, ctx.today);
    return { level, title: level === 'due' ? 'Auffrischung fällig' : level === 'soon' ? `Auffrischung ab ${formatDE(next)}` : `Nächste Auffrischung ab ${formatMonth(next)}`,
      detail: `Letzte Impfung am ${formatDE(l.date)}. Jährlich, möglichst im Herbst; frühestens 12 Monate nach der letzten Impfung oder Infektion (durchgemachte Infektionen sind hier nicht erfasst).`, nextDue: next, recommended: true };
  },

  pneumokokken(ctx, doses) {
    const rec = (ctx.age !== null && ctx.age >= 60) || ctx.has('chronisch');
    const pcv = doses.filter((v) => v.productId === 'pcv');
    if (pcv.length) return { level: 'ok', title: `Geimpft (${formatDE(last(pcv).date)})`, detail: 'Die einmalige Impfung mit PCV20/PCV21 ist erfolgt – nach heutigem Stand keine Auffrischung nötig.', recommended: true };
    const older = doses.filter((v) => v.productId !== 'pcv');
    if (!rec) {
      return { level: 'info', title: ctx.age === null ? 'Ab 60 Jahren einmalig empfohlen' : `Einmalig ab 60 (ab ${formatMonth(birthdayAt(ctx, 60)!)})`, detail: ctx.age === null ? ageUnknown : 'Vorher nur bei chronischen Erkrankungen.', nextDue: birthdayAt(ctx, 60), recommended: false };
    }
    if (older.length) {
      const next = addYears(last(older).date, 6);
      const level = dueLevel(next, ctx.today);
      return { level: level === 'ok' ? 'later' : level, title: level === 'due' ? 'PCV20/PCV21-Impfung empfohlen' : `PCV20/PCV21 ab ${formatMonth(next)}`,
        detail: `Bisher nur ältere Pneumokokken-Impfung (${formatDE(last(older).date)}). Empfohlen ist zusätzlich einmal PCV20/PCV21 mit mindestens 6 Jahren Abstand.`, nextDue: next, recommended: true };
    }
    return { level: 'due', title: 'Einmalige Impfung empfohlen', detail: 'Ab 60 Jahren einmal mit einem Konjugatimpfstoff (PCV20 oder PCV21). Falls schon geimpft: bitte nachtragen.', nextDue: ctx.today, recommended: true };
  },

  zoster(ctx, doses) {
    const rec = (ctx.age !== null && (ctx.age >= 60 || (ctx.age >= 50 && ctx.has('chronisch'))));
    const dead = doses.filter((v) => v.productId !== 'zoster-live');
    if (dead.length >= 2) return { level: 'ok', title: 'Vollständig geimpft', detail: `Zwei Impfungen (${dead.slice(-2).map((v) => formatDE(v.date)).join(' und ')}). Keine Auffrischung nötig.`, recommended: true };
    if (dead.length === 1) {
      const from = addMonths(dead[0].date, 2), to = addMonths(dead[0].date, 6);
      const lvl = daysBetween(ctx.today, from) > 0 ? (daysBetween(ctx.today, from) <= SOON_DAYS ? 'soon' : 'later') : 'due';
      return { level: lvl, title: lvl === 'due' ? '2. Impfung fällig' : `2. Impfung ab ${formatDE(from)}`,
        detail: `1. Impfung am ${formatDE(dead[0].date)}. Die 2. Impfung 2 bis 6 Monate danach (bis ${formatDE(to)}). Wurde der Abstand überschritten, wird sie trotzdem nachgeholt – kein Neubeginn.`, nextDue: from, recommended: true };
    }
    if (!rec) return { level: 'info', title: ctx.age === null ? 'Ab 60 Jahren empfohlen' : `Empfohlen ab 60 (ab ${formatMonth(birthdayAt(ctx, 60)!)})`, detail: ctx.age === null ? ageUnknown : 'Bei Grunderkrankungen schon ab 50.', nextDue: birthdayAt(ctx, 60), recommended: false };
    const live = doses.length > dead.length ? ' Die frühere Impfung mit dem Lebendimpfstoff ersetzt diese Impfung nicht.' : '';
    return { level: 'due', title: 'Impfung empfohlen (2 Dosen)', detail: `Zwei Impfungen mit dem Totimpfstoff (Shingrix) im Abstand von 2–6 Monaten.${live}`, nextDue: ctx.today, recommended: true };
  },

  rsv(ctx, doses) {
    const rec = ctx.age !== null && (ctx.age >= 75 || (ctx.age >= 60 && ctx.has('chronisch')));
    if (doses.length) return { level: 'ok', title: `Geimpft (${formatDE(last(doses).date)})`, detail: 'Einmalige Impfung erfolgt. Eine Auffrischung wird derzeit nicht empfohlen.', recommended: rec };
    if (rec) return { level: 'due', title: 'Einmalige Impfung empfohlen', detail: 'Am besten im Spätsommer oder Herbst vor der RSV-Saison.', nextDue: ctx.today, recommended: true };
    return { level: 'info', title: ctx.age === null ? 'Ab 75 Jahren empfohlen' : `Empfohlen ab 75 (ab ${formatMonth(birthdayAt(ctx, 75)!)})`, detail: ctx.age === null ? ageUnknown : 'Bei schweren Grunderkrankungen bereits ab 60.', nextDue: birthdayAt(ctx, 75), recommended: false };
  },

  masern(ctx, doses) {
    if (ctx.birthYear !== null && ctx.birthYear <= 1970) {
      return doses.length ? { level: 'ok', title: `Geimpft (${formatDE(last(doses).date)})`, detail: 'Vor 1971 Geborene gelten ohnehin als immun.', recommended: false }
        : { level: 'info', title: 'Vor 1971 geboren – gilt als immun', detail: 'Eine Masernimpfung ist nicht nötig (Infektion in der Kindheit sehr wahrscheinlich).', recommended: false };
    }
    if (doses.length >= 2) return { level: 'ok', title: 'Zwei Impfungen erfasst', detail: 'Lebenslanger Schutz.', recommended: true };
    const adult = doses.filter((v) => { const a = ageAt(ctx, v.date); return a !== null && a >= 18; });
    if (adult.length) return { level: 'ok', title: `Erwachsenen-Impfung erfolgt (${formatDE(adult[0].date)})`, detail: 'Einmalige MMR-Impfung im Erwachsenenalter liegt vor.', recommended: true };
    if (ctx.birthYear === null) return { level: 'info', title: 'Abhängig vom Geburtsjahr', detail: ageUnknown, recommended: false };
    return { level: 'open', title: doses.length ? 'Nur eine Impfung erfasst' : 'Impfstatus unklar', detail: 'Nach 1970 Geborene mit unklarem Status oder nur einer Impfung in der Kindheit sollen einmal mit MMR geimpft werden. Bitte Impfpass prüfen und Kinderimpfungen nachtragen.', recommended: true };
  },

  fsme(ctx, doses) {
    const rec = ctx.has('fsme');
    if (!doses.length) {
      return rec ? { level: 'open', title: 'Keine Impfung erfasst', detail: 'Grundimmunisierung: 3 Impfungen (2. nach 1–3 Monaten, 3. nach 5–12 Monaten). Am besten im Winter beginnen, damit der Schutz zur Zeckensaison steht.', recommended: true }
        : { level: 'info', title: 'Bei Aufenthalten im Grünen in Risikogebieten', detail: 'Baden-Württemberg und Bayern sind fast flächendeckend FSME-Risikogebiet, dazu Teile Hessens, Thüringens und Sachsens (Karte beim RKI). Unter „Daten → Personen“ kann FSME als relevant markiert werden.', recommended: false };
    }
    const n = doses.length, l = last(doses);
    if (n < 3) {
      const next = n === 1 ? addMonths(l.date, 1) : addMonths(l.date, 5);
      const level = dueLevel(next, ctx.today);
      return { level: level === 'ok' ? 'later' : level, title: `${n + 1}. Impfung der Grundimmunisierung ${level === 'due' ? 'fällig' : 'ab ' + formatDE(next)}`,
        detail: n === 1 ? '2. Impfung 1–3 Monate nach der ersten.' : '3. Impfung 5–12 Monate (Encepur: 9–12 Monate) nach der zweiten.', nextDue: next, recommended: true };
    }
    const older = ctx.age !== null && ctx.age >= 60;
    const years = n === 3 ? 3 : older ? 3 : 5;
    const next = addYears(l.date, years);
    const level = dueLevel(next, ctx.today);
    return { level: !rec && level !== 'ok' ? 'info' : level, title: level === 'due' ? `Auffrischung fällig seit ${formatMonth(next)}` : `Geschützt bis ca. ${formatMonth(next)}`,
      detail: `${n} Impfungen erfasst, letzte am ${formatDE(l.date)}. ${n === 3 ? 'Erste Auffrischung 3 Jahre nach der Grundimmunisierung' : `Auffrischung alle ${years} Jahre`}${older ? ' (ab 60 alle 3 Jahre; bei Encepur bereits ab 50)' : ' (ab 60 bzw. bei Encepur ab 50: alle 3 Jahre)'}. Ist die Auffrischung länger überfällig, genügt in der Regel eine einzelne Impfung.`,
      nextDue: next, recommended: rec };
  },

  polio(ctx, doses) {
    if (!doses.length) return { level: 'info', title: 'Nur vor Reisen in Risikoländer', detail: 'Grundimmunisierung erfolgt meist in der Kindheit. Vor Reisen in Länder mit Polio-Risiko auffrischen, wenn die letzte Impfung über 10 Jahre her ist.', recommended: false };
    const next = addYears(last(doses).date, 10);
    return daysBetween(ctx.today, next) > 0
      ? { level: 'ok', title: `Aufgefrischt (${formatDE(last(doses).date)})`, detail: 'Für Reisen in Risikoländer ausreichend bis ca. ' + formatMonth(next) + '.', nextDue: next, recommended: false }
      : { level: 'info', title: `Letzte Impfung ${formatDE(last(doses).date)}`, detail: 'Für Deutschland ausreichend. Vor Reisen in Länder mit Polio-Risiko auffrischen (über 10 Jahre her).', recommended: false };
  },

  hepa(ctx, doses) {
    const rec = ctx.has('reisen');
    const twin = doses.filter((v) => v.productId === 'hepab').length, mono = doses.length - twin;
    if (mono >= 2 || twin >= 3 || mono + twin >= 3) return { level: 'ok', title: 'Vollständig geimpft', detail: 'Langzeitschutz, in der Regel keine Auffrischung nötig.', recommended: rec };
    if (!doses.length) return { level: 'info', title: 'Für Reisen empfohlen', detail: 'Zwei Impfungen im Abstand von 6–12 Monaten (oder als Kombination mit Hepatitis B: 3 Impfungen).', recommended: false };
    const next = twin && !mono ? (twin === 1 ? addMonths(doses[0].date, 1) : addMonths(doses[0].date, 6)) : addMonths(last(doses).date, 6);
    const level = dueLevel(next, ctx.today);
    return { level: level === 'ok' ? 'later' : level, title: `Nächste Impfung ${level === 'due' ? 'fällig' : 'ab ' + formatDE(next)}`, detail: 'Für langanhaltenden Schutz die Impfserie abschließen.', nextDue: next, recommended: true };
  },

  hepb(ctx, doses) {
    const rec = ctx.has('reisen') || ctx.has('chronisch');
    const heplisav = doses.some((v) => /heplisav/i.test(v.product ?? ''));
    const needed = heplisav ? 2 : 3;
    if (doses.length >= needed) return { level: 'ok', title: 'Grundimmunisierung vollständig', detail: 'Meist kein Auffrischen nötig. Bei besonderem Risiko kann der Impferfolg (Anti-HBs) kontrolliert werden.', recommended: rec };
    if (!doses.length) return { level: 'info', title: 'Bei erhöhtem Risiko', detail: 'Grundimmunisierung mit 3 Impfungen (0, 1 und 6 Monate).', recommended: false };
    const next = doses.length === 1 ? addMonths(doses[0].date, 1) : addMonths(doses[0].date, 6);
    const level = dueLevel(next, ctx.today);
    return { level: level === 'ok' ? 'later' : level, title: `${doses.length + 1}. Impfung ${level === 'due' ? 'fällig' : 'ab ' + formatDE(next)}`, detail: 'Für vollständigen Schutz die Impfserie abschließen.', nextDue: next, recommended: true };
  },

  typhus(ctx, doses) {
    if (!doses.length) return { level: 'info', title: 'Reiseimpfung', detail: 'Schutz ca. 3 Jahre.', recommended: false };
    const next = addYears(last(doses).date, 3);
    return daysBetween(ctx.today, next) > 0 ? { level: 'ok', title: `Geschützt bis ca. ${formatMonth(next)}`, detail: `Geimpft am ${formatDE(last(doses).date)} (Spritze: ca. 3 Jahre; Schluckimpfung: ca. 1 Jahr).`, nextDue: next, recommended: false }
      : { level: 'info', title: 'Schutz abgelaufen', detail: `Letzte Impfung am ${formatDE(last(doses).date)}. Vor der nächsten Reise ggf. erneuern.`, recommended: false };
  },

  gelbfieber(_ctx, doses) {
    return doses.length ? { level: 'ok', title: `Geimpft (${formatDE(doses[0].date)})`, detail: 'Gilt in der Regel lebenslang. Einige Länder verlangen den Nachweis im Impfpass.', recommended: false }
      : { level: 'info', title: 'Reiseimpfung', detail: 'Nur in Gelbfieberimpfstellen erhältlich.', recommended: false };
  },
};

function generic(ctx: Ctx, doses: Vaccination[]): Omit<VaxStatus, 'disease' | 'doses'> {
  if (!doses.length) return { level: 'info', title: 'Reiseimpfung', detail: 'Bei Bedarf vor einer Reise ärztlich beraten lassen.', recommended: false };
  return { level: 'info', title: `${doses.length} ${doses.length === 1 ? 'Impfung' : 'Impfungen'}, zuletzt ${formatDE(last(doses).date)}`, detail: 'Schutzdauer und Auffrischung vor der nächsten Reise ärztlich klären.', recommended: false };
}

/** Sortierung für Listen: Dringendes zuerst. */
export function sortByUrgency(list: VaxStatus[]): VaxStatus[] {
  return [...list].sort((a, b) => VAX_LEVEL_ORDER.indexOf(a.level) - VAX_LEVEL_ORDER.indexOf(b.level) || (a.nextDue ?? '9').localeCompare(b.nextDue ?? '9'));
}

export const INDICATIONS: { id: Indication; label: string; detail: string }[] = [
  { id: 'chronisch', label: 'Chronische Erkrankung', detail: 'z. B. Herz, Lunge, Diabetes, Niere, geschwächte Abwehr – Impfungen werden dann teils früher empfohlen.' },
  { id: 'fsme', label: 'FSME-Risiko', detail: 'Wandern, Garten oder Urlaub in Risikogebieten (z. B. Baden-Württemberg, Bayern, Österreich).' },
  { id: 'reisen', label: 'Fernreisen', detail: 'Hepatitis A/B und Reiseimpfungen werden mit bewertet.' },
];
