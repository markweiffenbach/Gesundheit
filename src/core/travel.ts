// Reise-Check: Welche Impfungen sind für ein Reiseziel üblich, und ist der eigene Schutz zur Reisezeit noch gültig?
// Grundlage: gängige reisemedizinische Empfehlungen (z. B. DTG, STIKO-Reiseimpfempfehlungen), stark vereinfacht.
// Die Tabelle ersetzt keine reisemedizinische Beratung – Einreisebestimmungen ändern sich.
import { ISODate, addMonths, addYears, daysBetween, formatDE, formatMonth, parts } from './dates';
import type { Person, Vaccination } from './model';
import { vaccinationStatus } from './vaccines';

/** E = für die meisten Reisenden empfohlen, R = je nach Reiseart (z. B. ländlich, lange Aufenthalte, Tierkontakt),
 *  P = Nachweis kann bei der Einreise verlangt werden (Einreisebestimmungen prüfen). */
type Need = 'E' | 'R' | 'P';
type TravelDisease = 'hepa' | 'hepb' | 'typhus' | 'tollwut' | 'je' | 'gelbfieber' | 'cholera' | 'menacwy' | 'polio' | 'fsme';

export interface Destination {
  id: string;
  name: string;
  region: string;
  vax: Partial<Record<TravelDisease, Need>>;
  /** Malaria kommt (zumindest in Teilen des Landes) vor */
  malaria?: boolean;
  /** Tropen: Dengue & Co. – Mückenschutz */
  tropics?: boolean;
  note?: string;
}

const SEA: Destination['vax'] = { hepa: 'E', typhus: 'R', tollwut: 'R', je: 'R', hepb: 'R' };
const SOUTH_ASIA: Destination['vax'] = { hepa: 'E', typhus: 'E', tollwut: 'R', je: 'R', hepb: 'R', cholera: 'R' };
const NORTH_AFRICA: Destination['vax'] = { hepa: 'E', typhus: 'R', tollwut: 'R', hepb: 'R' };
const EAST_AFRICA: Destination['vax'] = { hepa: 'E', typhus: 'E', tollwut: 'R', hepb: 'R', menacwy: 'R', cholera: 'R', polio: 'R' };
const LATAM: Destination['vax'] = { hepa: 'E', typhus: 'R', tollwut: 'R', hepb: 'R' };
const YF_ENTRY = 'Gelbfieber: Ein Impfnachweis wird verlangt, wenn man aus einem Gelbfieber-Gebiet einreist (auch bei Transit).';

export const DESTINATIONS: Destination[] = [
  // Südostasien
  { id: 'th', name: 'Thailand', region: 'Südostasien', vax: { ...SEA, gelbfieber: 'P' }, malaria: true, tropics: true, note: 'Malaria v. a. in Grenzregionen, in Touristengebieten gering. ' + YF_ENTRY },
  { id: 'vn', name: 'Vietnam', region: 'Südostasien', vax: SEA, malaria: true, tropics: true },
  { id: 'kh', name: 'Kambodscha', region: 'Südostasien', vax: SEA, malaria: true, tropics: true },
  { id: 'la', name: 'Laos', region: 'Südostasien', vax: SEA, malaria: true, tropics: true },
  { id: 'mm', name: 'Myanmar', region: 'Südostasien', vax: { ...SEA, typhus: 'E' }, malaria: true, tropics: true },
  { id: 'my', name: 'Malaysia', region: 'Südostasien', vax: { ...SEA, gelbfieber: 'P' }, malaria: true, tropics: true, note: 'Malaria v. a. auf Borneo (Sabah, Sarawak). ' + YF_ENTRY },
  { id: 'sg', name: 'Singapur', region: 'Südostasien', vax: { hepa: 'R', gelbfieber: 'P' }, tropics: true, note: YF_ENTRY },
  { id: 'id', name: 'Indonesien (z. B. Bali)', region: 'Südostasien', vax: { ...SEA, gelbfieber: 'P' }, malaria: true, tropics: true, note: 'Auf Bali besteht kaum Malaria-, aber Tollwutrisiko (Hunde, Affen). ' + YF_ENTRY },
  { id: 'ph', name: 'Philippinen', region: 'Südostasien', vax: { ...SEA, gelbfieber: 'P' }, malaria: true, tropics: true, note: YF_ENTRY },
  // Südasien
  { id: 'in', name: 'Indien', region: 'Südasien', vax: { ...SOUTH_ASIA, gelbfieber: 'P' }, malaria: true, tropics: true, note: YF_ENTRY },
  { id: 'lk', name: 'Sri Lanka', region: 'Südasien', vax: { ...SOUTH_ASIA, gelbfieber: 'P' }, tropics: true, note: 'Sri Lanka gilt seit 2016 als malariafrei. ' + YF_ENTRY },
  { id: 'np', name: 'Nepal', region: 'Südasien', vax: { ...SOUTH_ASIA, gelbfieber: 'P' }, malaria: true, note: 'Malaria nur im Tiefland (Terai). ' + YF_ENTRY },
  { id: 'mv', name: 'Malediven', region: 'Südasien', vax: { hepa: 'E', typhus: 'R', gelbfieber: 'P' }, tropics: true, note: YF_ENTRY },
  { id: 'pk', name: 'Pakistan', region: 'Südasien', vax: { ...SOUTH_ASIA, polio: 'E', gelbfieber: 'P' }, malaria: true, tropics: true, note: 'Bei längeren Aufenthalten kann ein Polio-Impfnachweis bei der Ausreise verlangt werden. ' + YF_ENTRY },
  // Ostasien
  { id: 'cn', name: 'China', region: 'Ostasien', vax: { hepa: 'E', typhus: 'R', tollwut: 'R', je: 'R', hepb: 'R', gelbfieber: 'P' }, note: YF_ENTRY },
  { id: 'jp', name: 'Japan', region: 'Ostasien', vax: { hepa: 'R', je: 'R' } },
  { id: 'kr', name: 'Südkorea', region: 'Ostasien', vax: { hepa: 'R', je: 'R' } },
  // Naher Osten & Nordafrika
  { id: 'tr', name: 'Türkei', region: 'Naher Osten & Nordafrika', vax: { hepa: 'E', typhus: 'R', tollwut: 'R' } },
  { id: 'eg', name: 'Ägypten', region: 'Naher Osten & Nordafrika', vax: { ...NORTH_AFRICA, gelbfieber: 'P' }, note: YF_ENTRY },
  { id: 'ma', name: 'Marokko', region: 'Naher Osten & Nordafrika', vax: NORTH_AFRICA },
  { id: 'tn', name: 'Tunesien', region: 'Naher Osten & Nordafrika', vax: { ...NORTH_AFRICA, gelbfieber: 'P' }, note: YF_ENTRY },
  { id: 'ae', name: 'Vereinigte Arabische Emirate', region: 'Naher Osten & Nordafrika', vax: { hepa: 'R', typhus: 'R' } },
  { id: 'om', name: 'Oman', region: 'Naher Osten & Nordafrika', vax: { hepa: 'E', typhus: 'R', tollwut: 'R', gelbfieber: 'P' }, note: YF_ENTRY },
  { id: 'jo', name: 'Jordanien', region: 'Naher Osten & Nordafrika', vax: { hepa: 'E', typhus: 'R', tollwut: 'R' } },
  { id: 'sa', name: 'Saudi-Arabien', region: 'Naher Osten & Nordafrika', vax: { hepa: 'E', typhus: 'R', menacwy: 'P', gelbfieber: 'P' }, note: 'Meningokokken ACWY ist für Pilgerreisen (Hadsch, Umrah) vorgeschrieben. ' + YF_ENTRY },
  // Afrika
  { id: 'ke', name: 'Kenia', region: 'Afrika', vax: { ...EAST_AFRICA, gelbfieber: 'E' }, malaria: true, tropics: true },
  { id: 'tz', name: 'Tansania (inkl. Sansibar)', region: 'Afrika', vax: { ...EAST_AFRICA, gelbfieber: 'P' }, malaria: true, tropics: true, note: YF_ENTRY },
  { id: 'ug', name: 'Uganda', region: 'Afrika', vax: { ...EAST_AFRICA, gelbfieber: 'P' }, malaria: true, tropics: true, note: 'Gelbfieber-Impfung wird für die Einreise in der Regel verlangt.' },
  { id: 'et', name: 'Äthiopien', region: 'Afrika', vax: { ...EAST_AFRICA, gelbfieber: 'E', menacwy: 'R' }, malaria: true, tropics: true },
  { id: 'gh', name: 'Ghana', region: 'Afrika', vax: { ...EAST_AFRICA, gelbfieber: 'P' }, malaria: true, tropics: true, note: 'Gelbfieber-Impfung ist für die Einreise vorgeschrieben.' },
  { id: 'sn', name: 'Senegal', region: 'Afrika', vax: { ...EAST_AFRICA, gelbfieber: 'E' }, malaria: true, tropics: true },
  { id: 'za', name: 'Südafrika', region: 'Afrika', vax: { hepa: 'E', typhus: 'R', tollwut: 'R', hepb: 'R', gelbfieber: 'P' }, malaria: true, note: 'Malaria nur im Nordosten (z. B. Krüger-Park). ' + YF_ENTRY },
  { id: 'na', name: 'Namibia', region: 'Afrika', vax: { hepa: 'E', typhus: 'R', tollwut: 'R', hepb: 'R', gelbfieber: 'P' }, malaria: true, note: 'Malaria v. a. im Norden. ' + YF_ENTRY },
  { id: 'mu', name: 'Mauritius', region: 'Afrika', vax: { hepa: 'E', typhus: 'R', gelbfieber: 'P' }, tropics: true, note: YF_ENTRY },
  { id: 'sc', name: 'Seychellen', region: 'Afrika', vax: { hepa: 'E', typhus: 'R', gelbfieber: 'P' }, tropics: true, note: YF_ENTRY },
  // Amerika
  { id: 'us', name: 'USA / Kanada', region: 'Amerika', vax: {} },
  { id: 'mx', name: 'Mexiko', region: 'Amerika', vax: LATAM, malaria: true, tropics: true, note: 'Malaria nur in wenigen ländlichen Regionen.' },
  { id: 'cu', name: 'Kuba', region: 'Amerika', vax: LATAM, tropics: true },
  { id: 'do', name: 'Dominikanische Republik', region: 'Amerika', vax: LATAM, malaria: true, tropics: true, note: 'Malaria-Risiko gering, v. a. im Westen.' },
  { id: 'kar', name: 'Karibik (übrige Inseln)', region: 'Amerika', vax: { hepa: 'E', typhus: 'R', gelbfieber: 'P' }, tropics: true, note: YF_ENTRY },
  { id: 'cr', name: 'Costa Rica', region: 'Amerika', vax: { ...LATAM, gelbfieber: 'P' }, tropics: true, note: YF_ENTRY },
  { id: 'br', name: 'Brasilien', region: 'Amerika', vax: { ...LATAM, gelbfieber: 'E' }, malaria: true, tropics: true, note: 'Gelbfieber-Impfung für die meisten Landesteile empfohlen; Malaria v. a. im Amazonasgebiet.' },
  { id: 'pe', name: 'Peru', region: 'Amerika', vax: { ...LATAM, gelbfieber: 'R' }, malaria: true, tropics: true, note: 'Gelbfieber und Malaria v. a. im Amazonasgebiet; Lima und Cusco/Machu Picchu nur geringes Risiko.' },
  { id: 'co', name: 'Kolumbien', region: 'Amerika', vax: { ...LATAM, gelbfieber: 'E' }, malaria: true, tropics: true },
  { id: 'ec', name: 'Ecuador', region: 'Amerika', vax: { ...LATAM, gelbfieber: 'R' }, malaria: true, tropics: true, note: 'Für die Galápagos-Inseln wird teils ein Gelbfieber-Nachweis verlangt, wenn man aus Risikogebieten kommt.' },
  { id: 'ar', name: 'Argentinien / Chile', region: 'Amerika', vax: { hepa: 'R', typhus: 'R', gelbfieber: 'R' }, note: 'Gelbfieber nur für den Nordosten Argentiniens (z. B. Iguazú) relevant.' },
  // Europa & Ozeanien
  { id: 'eu', name: 'Europa / Mittelmeer', region: 'Europa & Ozeanien', vax: {} },
  { id: 'at', name: 'Österreich / Süddeutschland', region: 'Europa & Ozeanien', vax: { fsme: 'E' }, note: 'FSME wichtig bei Wandern, Radfahren, Garten.' },
  { id: 'nord', name: 'Skandinavien / Baltikum', region: 'Europa & Ozeanien', vax: { fsme: 'R' }, note: 'FSME in Küsten- und Seengebieten.' },
  { id: 'au', name: 'Australien / Neuseeland', region: 'Europa & Ozeanien', vax: { gelbfieber: 'P' }, note: YF_ENTRY },
  { id: 'pac', name: 'Südsee (z. B. Fidschi, Französisch-Polynesien)', region: 'Europa & Ozeanien', vax: { hepa: 'E', typhus: 'R' }, tropics: true },
];
const destById = new Map(DESTINATIONS.map((d) => [d.id, d]));
export const destination = (id: string) => destById.get(id);
export const REGIONS = [...new Set(DESTINATIONS.map((d) => d.region))];

export type TravelState = 'ok' | 'partial' | 'refresh' | 'missing';
export interface TravelItem {
  id: string;
  name: string;
  need: 'empfohlen' | 'je nach Reise' | 'Einreise prüfen';
  state: TravelState;
  text: string;
  /** Für welche Ziele (Namen) */
  why: string[];
}
export interface TravelResult { items: TravelItem[]; notes: string[]; malaria: boolean; tropics: boolean; shortNotice: boolean }

const NAMES: Record<string, string> = {
  tetanus: 'Tetanus & Diphtherie', masern: 'Masern', influenza: 'Grippe', covid: 'COVID-19',
  hepa: 'Hepatitis A', hepb: 'Hepatitis B', typhus: 'Typhus', tollwut: 'Tollwut', je: 'Japanische Enzephalitis',
  gelbfieber: 'Gelbfieber', cholera: 'Cholera', menacwy: 'Meningokokken ACWY', polio: 'Polio', fsme: 'FSME',
};
const NEED_TEXT: Record<Need, TravelItem['need']> = { E: 'empfohlen', R: 'je nach Reise', P: 'Einreise prüfen' };
const RANK: Record<Need, number> = { P: 3, E: 2, R: 1 };

/** Gültig bis (Monatsgenauigkeit reicht) – liegt das Ende nach der Rückkehr? */
const validThrough = (until: ISODate, ret: ISODate) => until >= ret;

export interface TravelInput { destinations: string[]; depart: ISODate; ret: ISODate; cruise?: boolean }

export function travelCheck(person: Person, all: Vaccination[], input: TravelInput, today: ISODate): TravelResult {
  const mine = all.filter((v) => !v.deleted && v.personId === person.id).sort((a, b) => a.date.localeCompare(b.date));
  const dosesOf = (c: string) => mine.filter((v) => v.components.includes(c));
  const last = (l: Vaccination[]) => l[l.length - 1];
  const dests = input.destinations.map((id) => destById.get(id)).filter((d): d is Destination => !!d);
  const { depart, ret } = input;

  // Benötigte Impfungen sammeln (höchste Stufe gewinnt)
  const needs = new Map<string, { need: Need; why: string[] }>();
  const add = (id: string, need: Need, why: string) => {
    const cur = needs.get(id);
    if (!cur) needs.set(id, { need, why: [why] });
    else { if (RANK[need] > RANK[cur.need]) cur.need = need; if (!cur.why.includes(why)) cur.why.push(why); }
  };
  const allNames = dests.map((d) => d.name);
  add('tetanus', 'E', 'alle Reisen');
  add('masern', 'E', 'alle Reisen');
  for (const d of dests) for (const [id, need] of Object.entries(d.vax)) add(id, need as Need, d.name);
  if (input.cruise) { add('influenza', 'E', 'Kreuzfahrt'); add('covid', 'R', 'Kreuzfahrt'); }

  const statuses = vaccinationStatus(person, all, today);
  const st = (id: string) => statuses.find((s) => s.disease.id === id)!;

  const judge = (id: string): { state: TravelState; text: string } => {
    const doses = dosesOf(id);
    const l = doses.length ? last(doses) : undefined;
    const lastText = l ? `Letzte Impfung am ${formatDE(l.date)}.` : 'Keine Impfung erfasst.';
    const byYears = (years: number, what = 'Auffrischung'): { state: TravelState; text: string } => {
      if (!l) return { state: 'missing', text: lastText };
      const until = addYears(l.date, years);
      return validThrough(until, ret) ? { state: 'ok', text: `Gültig bis ca. ${formatMonth(until)}. ${lastText}` }
        : { state: 'refresh', text: `${what} vor der Reise nötig – Schutz endet ca. ${formatMonth(until)}. ${lastText}` };
    };
    switch (id) {
      case 'tetanus': return byYears(10);
      case 'polio': return byYears(10);
      case 'masern': {
        const s = st('masern');
        return s.level === 'ok' || s.level === 'info' ? { state: 'ok', text: s.title } : { state: 'missing', text: s.title + '. Einmal MMR impfen lassen.' };
      }
      case 'hepa': {
        const twin = doses.filter((v) => v.productId === 'hepab').length, mono = doses.length - twin;
        if (mono >= 2 || twin >= 3 || mono + twin >= 3) return { state: 'ok', text: 'Vollständig geimpft – Langzeitschutz.' };
        if (doses.length) return { state: 'partial', text: `${lastText} Eine Impfung schützt für die Reise; für Langzeitschutz die Serie abschließen.` };
        return { state: 'missing', text: 'Keine Impfung erfasst. Eine Impfung bis kurz vor Abreise schützt bereits.' };
      }
      case 'hepb': {
        const s = st('hepb');
        if (s.level === 'ok') return { state: 'ok', text: s.title };
        return doses.length ? { state: 'partial', text: `${doses.length} von 3 Impfungen. ${s.title}` } : { state: 'missing', text: 'Keine Impfung erfasst. Grundimmunisierung braucht mehrere Termine (Schnellschema möglich).' };
      }
      case 'typhus': {
        if (!l) return { state: 'missing', text: lastText };
        const oral = /vivotif/i.test(l.product ?? '');
        return byYears(oral ? 1 : 3, 'Neue Impfung');
      }
      case 'tollwut':
        if (doses.length >= 2) return { state: 'ok', text: `Grundimmunisierung vorhanden (${doses.length} Impfungen). Nach einem Biss oder Kratzer trotzdem sofort ärztlich auffrischen lassen.` };
        return doses.length ? { state: 'partial', text: `${lastText} Grundimmunisierung unvollständig.` } : { state: 'missing', text: 'Keine Impfung erfasst. Vorbeugend 2 Impfungen im Abstand von 7 Tagen.' };
      case 'je':
        if (doses.length >= 3) return byYears(10);
        if (doses.length === 2) return byYears(2, 'Auffrischung');
        return doses.length ? { state: 'partial', text: `${lastText} Zweite Impfung fehlt.` } : { state: 'missing', text: 'Keine Impfung erfasst. Zwei Impfungen im Abstand von 7–28 Tagen.' };
      case 'gelbfieber':
        return l ? { state: 'ok', text: `Geimpft am ${formatDE(doses[0].date)} – gilt lebenslang. Impfpass mitnehmen (Nachweis).` }
          : { state: 'missing', text: 'Keine Impfung erfasst. Nur in Gelbfieber-Impfstellen; mindestens 10 Tage vor Einreise.' };
      case 'cholera': return byYears(2, 'Neue Impfung');
      case 'menacwy': return byYears(5);
      case 'fsme': {
        const s = st('fsme');
        if (!s.doses.length) return { state: 'missing', text: 'Keine Impfung erfasst. Grundimmunisierung braucht Zeit (Schnellschema möglich).' };
        if (s.doses.length < 3) return { state: 'partial', text: s.title };
        return s.nextDue && validThrough(s.nextDue, ret) ? { state: 'ok', text: s.title } : { state: 'refresh', text: `Auffrischung vor der Reise. ${s.title}` };
      }
      case 'influenza': {
        const season = (d: ISODate) => { const p = parts(d); return p.m >= 8 ? p.y : p.y - 1; };
        if (l && season(l.date) === season(depart)) return { state: 'ok', text: `Für diese Saison geimpft (${formatDE(l.date)}).` };
        return { state: 'missing', text: `${lastText} Auf Schiffen breitet sich Grippe leicht aus – Impfung für die aktuelle Saison sinnvoll (auf der Südhalbkugel ist von April bis September Grippesaison).` };
      }
      case 'covid':
        if (l && addMonths(l.date, 12) >= depart) return { state: 'ok', text: lastText };
        return { state: 'refresh', text: `${lastText} Auffrischung je nach Alter und Risiko sinnvoll.` };
      default:
        return l ? { state: 'ok', text: lastText } : { state: 'missing', text: lastText };
    }
  };

  const items: TravelItem[] = [];
  for (const [id, { need, why }] of needs) {
    const j = judge(id);
    items.push({ id, name: NAMES[id] ?? id, need: NEED_TEXT[need], state: j.state, text: j.text, why: why.length === allNames.length && allNames.length > 1 ? ['alle Ziele'] : why });
  }
  const order: Record<TravelState, number> = { missing: 0, refresh: 1, partial: 2, ok: 3 };
  const needOrder = { 'Einreise prüfen': 0, empfohlen: 1, 'je nach Reise': 2 };
  items.sort((a, b) => needOrder[a.need] - needOrder[b.need] || order[a.state] - order[b.state] || a.name.localeCompare(b.name, 'de'));

  const notes = dests.filter((d) => d.note).map((d) => `${d.name}: ${d.note}`);
  const lead = daysBetween(today, depart);
  return { items, notes, malaria: dests.some((d) => d.malaria), tropics: dests.some((d) => d.tropics), shortNotice: lead >= 0 && lead < 28 };
}
