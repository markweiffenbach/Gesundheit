// Katalog der Laborwerte und Messwerte mit verständlichen Erklärungen, Einheiten-Umrechnung und Bewertung.
//
// Die Referenzbereiche sind übliche Richtwerte für Erwachsene. Labore verwenden je nach Messmethode leicht
// abweichende Bereiche – steht ein Referenzbereich auf dem Befund, nutzt die App immer diesen.
import type { Measurement, Person, Sex } from './model';

export type Level = 'ok' | 'info' | 'warn' | 'bad';
export type Range = [number | null, number | null];

export interface UnitDef { unit: string; /** Wert in Haupteinheit = Wert × factor + offset */ factor: number; offset?: number; aliases?: string[] }
export interface Grade { below: number; level: Level; label: string }

export interface Analyte {
  id: string;
  name: string;
  /** Kurzname für enge Stellen */
  short?: string;
  aliases: string[];
  category: string;
  unit: string;
  unitAliases?: string[];
  units?: UnitDef[];
  ref?: { all?: Range; m?: Range; w?: Range };
  /** Medizinische Stufen statt einfachem Normbereich (z. B. Blutdruck, HbA1c). Aufsteigend. */
  grades?: { all?: Grade[]; m?: Grade[]; w?: Grade[] };
  decimals: number;
  about: string;
  high?: string;
  low?: string;
  /** Nur für ein Geschlecht sinnvoll (z. B. PSA). */
  sex?: Sex;
  vital?: boolean;
}

export const CATEGORIES = [
  'Vitalwerte', 'Blutbild', 'Blutzucker', 'Blutfette', 'Niere', 'Leber & Galle', 'Bauchspeicheldrüse', 'Elektrolyte & Mineralstoffe',
  'Schilddrüse', 'Entzündung', 'Eisenhaushalt', 'Vitamine', 'Muskel', 'Prostata', 'Weitere Werte',
];

const GPT = ['/nl', 'G/l', '10^9/l', '10E9/l', 'x10^9/l', '/µl x 1000', 'Tsd./µl', 'Tsd/ul', '10³/µl', '1000/µl', 'Gpt/l'];
const TPT = ['/pl', 'T/l', '10^12/l', '10E12/l', 'x10^12/l', 'Mio./µl', '10⁶/µl', 'Tpt/l'];

export const ANALYTES: Analyte[] = [
  // ---------- Vitalwerte ----------
  { id: 'bp_sys', name: 'Blutdruck oberer Wert (systolisch)', short: 'Blutdruck sys.', aliases: ['Blutdruck systolisch', 'systolisch', 'RR sys'], category: 'Vitalwerte', unit: 'mmHg', decimals: 0, vital: true,
    grades: { all: [
      { below: 90, level: 'warn', label: 'niedrig' }, { below: 120, level: 'ok', label: 'optimal' }, { below: 130, level: 'ok', label: 'normal' },
      { below: 140, level: 'info', label: 'hoch-normal' }, { below: 160, level: 'warn', label: 'Bluthochdruck Grad 1' },
      { below: 180, level: 'bad', label: 'Bluthochdruck Grad 2' }, { below: Infinity, level: 'bad', label: 'Bluthochdruck Grad 3' }] },
    about: 'Druck in den Gefäßen, wenn das Herz pumpt. Aussagekräftig sind mehrere Messungen in Ruhe (z. B. morgens und abends über eine Woche).',
    high: 'Dauerhaft erhöhter Blutdruck belastet Herz, Gefäße, Nieren und Gehirn. Ab 140 mmHg (in der Praxis gemessen) spricht man von Bluthochdruck; zu Hause gemessen gelten 135 mmHg als Grenze.',
    low: 'Niedriger Blutdruck ist meist harmlos, kann aber Schwindel verursachen.' },
  { id: 'bp_dia', name: 'Blutdruck unterer Wert (diastolisch)', short: 'Blutdruck dia.', aliases: ['Blutdruck diastolisch', 'diastolisch', 'RR dia'], category: 'Vitalwerte', unit: 'mmHg', decimals: 0, vital: true,
    grades: { all: [
      { below: 60, level: 'info', label: 'niedrig' }, { below: 80, level: 'ok', label: 'optimal' }, { below: 85, level: 'ok', label: 'normal' },
      { below: 90, level: 'info', label: 'hoch-normal' }, { below: 100, level: 'warn', label: 'Bluthochdruck Grad 1' },
      { below: 110, level: 'bad', label: 'Bluthochdruck Grad 2' }, { below: Infinity, level: 'bad', label: 'Bluthochdruck Grad 3' }] },
    about: 'Druck in den Gefäßen, während sich das Herz zwischen zwei Schlägen entspannt.',
    high: 'Ab 90 mmHg (Praxis) bzw. 85 mmHg (Selbstmessung) spricht man von Bluthochdruck.' },
  { id: 'pulse', name: 'Ruhepuls', aliases: ['Puls', 'Herzfrequenz'], category: 'Vitalwerte', unit: '/min', unitAliases: ['bpm', 'Schläge/min', '1/min'], decimals: 0, vital: true, ref: { all: [50, 100] },
    about: 'Herzschläge pro Minute in Ruhe. Bei trainierten Menschen kann er auch unter 50 liegen.',
    high: 'Ein dauerhaft hoher Ruhepuls kann auf Stress, Fieber, Schilddrüsenüberfunktion oder Herzrhythmusstörungen hinweisen.',
    low: 'Ein niedriger Puls ist bei Sportlern normal; mit Beschwerden wie Schwindel ärztlich abklären.' },
  { id: 'weight', name: 'Gewicht', aliases: ['Körpergewicht'], category: 'Vitalwerte', unit: 'kg', decimals: 1, vital: true,
    about: 'Körpergewicht. Zusammen mit der Körpergröße ergibt sich daraus der BMI.' },
  { id: 'bmi', name: 'Body-Mass-Index (BMI)', short: 'BMI', aliases: ['BMI'], category: 'Vitalwerte', unit: 'kg/m²', decimals: 1, vital: true,
    grades: { all: [
      { below: 18.5, level: 'warn', label: 'Untergewicht' }, { below: 25, level: 'ok', label: 'Normalgewicht' },
      { below: 30, level: 'info', label: 'Übergewicht' }, { below: 35, level: 'warn', label: 'Adipositas Grad 1' }, { below: Infinity, level: 'bad', label: 'Adipositas Grad 2+' }] },
    about: 'Gewicht (kg) geteilt durch Größe (m) zum Quadrat. Wird aus Gewicht und Körpergröße berechnet. Ab etwa 65 Jahren gilt ein etwas höherer BMI (bis ca. 28) noch als günstig.' },
  { id: 'waist', name: 'Taillenumfang', aliases: ['Bauchumfang', 'Taille'], category: 'Vitalwerte', unit: 'cm', decimals: 0, vital: true,
    grades: {
      m: [{ below: 94, level: 'ok', label: 'günstig' }, { below: 102, level: 'warn', label: 'erhöht' }, { below: Infinity, level: 'bad', label: 'deutlich erhöht' }],
      w: [{ below: 80, level: 'ok', label: 'günstig' }, { below: 88, level: 'warn', label: 'erhöht' }, { below: Infinity, level: 'bad', label: 'deutlich erhöht' }] },
    about: 'Gemessen in Höhe des Bauchnabels. Bauchfett ist ein eigenständiger Risikofaktor für Herz-Kreislauf-Erkrankungen und Diabetes.' },
  { id: 'spo2', name: 'Sauerstoffsättigung', short: 'SpO₂', aliases: ['SpO2', 'Sauerstoffsättigung'], category: 'Vitalwerte', unit: '%', decimals: 0, vital: true, ref: { all: [95, 100] },
    about: 'Anteil des mit Sauerstoff beladenen roten Blutfarbstoffs, gemessen mit einem Fingerclip.',
    low: 'Werte unter 92 % sollten ärztlich abgeklärt werden.' },
  { id: 'bodyfat', name: 'Körperfettanteil', short: 'Körperfett', aliases: ['Körperfett', 'Fettanteil'], category: 'Vitalwerte', unit: '%', decimals: 1, vital: true,
    about: 'Anteil des Körperfetts am Gewicht. Waagen schätzen ihn über den elektrischen Widerstand; der Wert schwankt mit dem Wasserhaushalt. Aussagekräftig ist deshalb der Verlauf auf derselben Waage, nicht der einzelne Wert.' },
  { id: 'muscle', name: 'Muskelmasse', aliases: ['Muskelmasse'], category: 'Vitalwerte', unit: 'kg', decimals: 1, vital: true,
    about: 'Von der Waage geschätzte Muskelmasse. Wie beim Körperfett zählt der Verlauf auf derselben Waage.' },

  // ---------- Blutbild ----------
  { id: 'hb', name: 'Hämoglobin', short: 'Hb', aliases: ['Hämoglobin', 'Haemoglobin', 'Hämoglobin (Hb)', 'Hb', 'HGB'], category: 'Blutbild', unit: 'g/dl',
    units: [{ unit: 'mmol/l', factor: 1.611 }, { unit: 'g/l', factor: 0.1 }], ref: { m: [13.5, 17.5], w: [12.0, 16.0] }, decimals: 1,
    about: 'Roter Blutfarbstoff, der Sauerstoff transportiert.',
    low: 'Ein niedriger Wert bedeutet Blutarmut (Anämie), z. B. durch Eisenmangel, Blutverlust oder Vitaminmangel. Folge können Müdigkeit und Leistungsschwäche sein.',
    high: 'Erhöhte Werte kommen z. B. bei Flüssigkeitsmangel, Rauchen oder Aufenthalt in großer Höhe vor.' },
  { id: 'hkt', name: 'Hämatokrit', short: 'Hkt', aliases: ['Hämatokrit', 'Haematokrit', 'Hkt', 'HCT', 'HK'], category: 'Blutbild', unit: '%',
    units: [{ unit: 'l/l', factor: 100 }], ref: { m: [40, 52], w: [37, 47] }, decimals: 1,
    about: 'Anteil der Blutzellen am Blutvolumen.',
    low: 'Niedrig bei Blutarmut oder viel Flüssigkeit im Blut.', high: 'Erhöht z. B. bei Flüssigkeitsmangel – das Blut ist dann „dicker“.' },
  { id: 'ery', name: 'Erythrozyten (rote Blutkörperchen)', short: 'Erythrozyten', aliases: ['Erythrozyten', 'Erys', 'Ery', 'RBC'], category: 'Blutbild', unit: 'Mio/µl', unitAliases: TPT,
    ref: { m: [4.3, 5.9], w: [3.9, 5.2] }, decimals: 2,
    about: 'Rote Blutkörperchen transportieren Sauerstoff.', low: 'Niedrig bei Blutarmut.', high: 'Erhöht z. B. bei Flüssigkeitsmangel oder Rauchen.' },
  { id: 'leuko', name: 'Leukozyten (weiße Blutkörperchen)', short: 'Leukozyten', aliases: ['Leukozyten', 'Leukos', 'Leuko', 'WBC'], category: 'Blutbild', unit: 'Tsd/µl', unitAliases: GPT,
    ref: { all: [4.0, 10.0] }, decimals: 1,
    about: 'Zellen der Immunabwehr.', high: 'Erhöht meist bei Infekten oder Entzündungen, auch durch Stress, Rauchen oder Kortison.', low: 'Erniedrigt z. B. bei Virusinfekten oder durch Medikamente.' },
  { id: 'thrombo', name: 'Thrombozyten (Blutplättchen)', short: 'Thrombozyten', aliases: ['Thrombozyten', 'Thrombos', 'Thrombo', 'PLT'], category: 'Blutbild', unit: 'Tsd/µl', unitAliases: GPT,
    ref: { all: [150, 400] }, decimals: 0,
    about: 'Blutplättchen sind für die Blutgerinnung wichtig.', low: 'Zu wenige können zu Blutungsneigung führen.', high: 'Erhöht z. B. nach Infekten, bei Eisenmangel oder Entzündungen.' },
  { id: 'mcv', name: 'MCV (Größe der roten Blutkörperchen)', short: 'MCV', aliases: ['MCV'], category: 'Blutbild', unit: 'fl', unitAliases: ['fL'], ref: { all: [80, 96] }, decimals: 0,
    about: 'Durchschnittliche Größe der roten Blutkörperchen.', low: 'Kleine Zellen deuten oft auf Eisenmangel hin.', high: 'Große Zellen z. B. bei Vitamin-B12- oder Folsäuremangel oder Alkohol.' },
  { id: 'mch', name: 'MCH (Farbstoff je Blutkörperchen)', short: 'MCH', aliases: ['MCH', 'HbE'], category: 'Blutbild', unit: 'pg', ref: { all: [27, 33] }, decimals: 1,
    about: 'Durchschnittliche Menge Hämoglobin in einem roten Blutkörperchen.', low: 'Niedrig oft bei Eisenmangel.', high: 'Erhöht z. B. bei Vitamin-B12- oder Folsäuremangel.' },
  { id: 'mchc', name: 'MCHC (Farbstoffkonzentration)', short: 'MCHC', aliases: ['MCHC'], category: 'Blutbild', unit: 'g/dl', units: [{ unit: 'g/l', factor: 0.1 }], ref: { all: [32, 36] }, decimals: 1,
    about: 'Hämoglobin-Konzentration in den roten Blutkörperchen.' },

  // ---------- Blutzucker ----------
  { id: 'glucose', name: 'Glukose (Blutzucker, nüchtern)', short: 'Glukose', aliases: ['Glukose nüchtern', 'Glucose nüchtern', 'Nüchternglukose', 'Nüchtern-Glukose', 'Glukose', 'Glucose', 'Blutzucker', 'BZ'],
    category: 'Blutzucker', unit: 'mg/dl', units: [{ unit: 'mmol/l', factor: 18.016 }], decimals: 0,
    grades: { all: [
      { below: 70, level: 'warn', label: 'niedrig' }, { below: 100, level: 'ok', label: 'normal' },
      { below: 126, level: 'warn', label: 'erhöht (Vorstufe möglich)' }, { below: Infinity, level: 'bad', label: 'Diabetes-Bereich' }] },
    about: 'Zuckergehalt im Blut. Die Bewertung gilt für nüchtern gemessene Werte (mind. 8 Stunden nichts gegessen).',
    high: 'Nüchtern 100–125 mg/dl kann eine Vorstufe des Diabetes sein; ab 126 mg/dl (bei Wiederholung) spricht man von Diabetes. Aussagekräftiger für den Langzeitverlauf ist der HbA1c.',
    low: 'Unterzucker kann Zittern, Schwitzen und Konzentrationsprobleme verursachen.' },
  { id: 'hba1c', name: 'HbA1c (Langzeit-Blutzucker)', short: 'HbA1c', aliases: ['HbA1c', 'HbA1c (IFCC)', 'HbA1c (DCCT)', 'Hämoglobin A1c', 'HbA1c-Wert', 'glykiertes Hämoglobin'],
    category: 'Blutzucker', unit: '%', units: [{ unit: 'mmol/mol', factor: 0.09148, offset: 2.152 }], decimals: 1,
    grades: { all: [{ below: 5.7, level: 'ok', label: 'normal' }, { below: 6.5, level: 'warn', label: 'Vorstufe (Prädiabetes)' }, { below: Infinity, level: 'bad', label: 'Diabetes-Bereich' }] },
    about: 'Zeigt den durchschnittlichen Blutzucker der letzten 8–12 Wochen – unabhängig davon, ob man nüchtern ist.',
    high: '5,7–6,4 % gilt als Vorstufe (Prädiabetes): Bewegung, Gewicht und Ernährung haben hier großen Einfluss. Ab 6,5 % spricht man von Diabetes.' },

  // ---------- Blutfette ----------
  { id: 'chol', name: 'Gesamtcholesterin', short: 'Cholesterin', aliases: ['Cholesterin gesamt', 'Cholesterin, gesamt', 'Gesamtcholesterin', 'Gesamt-Cholesterin', 'Cholesterin', 'Cholesterol'],
    category: 'Blutfette', unit: 'mg/dl', units: [{ unit: 'mmol/l', factor: 38.67 }], decimals: 0,
    grades: { all: [{ below: 200, level: 'ok', label: 'wünschenswert' }, { below: 240, level: 'warn', label: 'grenzwertig erhöht' }, { below: Infinity, level: 'bad', label: 'erhöht' }] },
    about: 'Summe aus „gutem“ HDL- und „schlechtem“ LDL-Cholesterin. Für das Herz-Kreislauf-Risiko ist vor allem das LDL entscheidend.' },
  { id: 'ldl', name: 'LDL-Cholesterin', short: 'LDL', aliases: ['LDL-Cholesterin', 'LDL Cholesterin', 'LDL-Chol.', 'LDL-C', 'LDL'],
    category: 'Blutfette', unit: 'mg/dl', units: [{ unit: 'mmol/l', factor: 38.67 }], decimals: 0,
    grades: { all: [{ below: 116, level: 'ok', label: 'günstig (Zielwert bei niedrigem Risiko)' }, { below: 160, level: 'warn', label: 'erhöht' }, { below: 190, level: 'warn', label: 'hoch' }, { below: Infinity, level: 'bad', label: 'sehr hoch' }] },
    about: 'Das „schlechte“ Cholesterin: Es lagert sich in den Gefäßwänden ab und fördert Arterienverkalkung.',
    high: 'Der persönliche Zielwert hängt vom Herz-Kreislauf-Risiko ab (Alter, Blutdruck, Rauchen, Diabetes, Vorerkrankungen): niedriges Risiko unter 116, mittleres unter 100, hohes unter 70, sehr hohes unter 55 mg/dl. Bitte mit der Ärztin bzw. dem Arzt besprechen.' },
  { id: 'hdl', name: 'HDL-Cholesterin', short: 'HDL', aliases: ['HDL-Cholesterin', 'HDL Cholesterin', 'HDL-Chol.', 'HDL-C', 'HDL'],
    category: 'Blutfette', unit: 'mg/dl', units: [{ unit: 'mmol/l', factor: 38.67 }], ref: { m: [40, null], w: [50, null] }, decimals: 0,
    about: 'Das „gute“ Cholesterin: Es transportiert Cholesterin aus den Gefäßen zur Leber. Höhere Werte sind günstig.',
    low: 'Ein niedriger HDL-Wert erhöht das Herz-Kreislauf-Risiko. Bewegung und Rauchverzicht heben ihn.' },
  { id: 'trig', name: 'Triglyzeride', aliases: ['Triglyzeride', 'Triglyceride', 'Triglyzerid', 'TG'],
    category: 'Blutfette', unit: 'mg/dl', units: [{ unit: 'mmol/l', factor: 88.57 }], decimals: 0,
    grades: { all: [{ below: 150, level: 'ok', label: 'normal' }, { below: 200, level: 'warn', label: 'grenzwertig' }, { below: 500, level: 'warn', label: 'erhöht' }, { below: Infinity, level: 'bad', label: 'stark erhöht' }] },
    about: 'Neutralfette im Blut. Sie steigen nach dem Essen – aussagekräftig ist ein Nüchternwert.',
    high: 'Erhöht durch Zucker, Alkohol, Übergewicht oder Diabetes; ein Risikofaktor für Herz und Gefäße.' },
  { id: 'lpa', name: 'Lipoprotein (a)', short: 'Lp(a)', aliases: ['Lipoprotein (a)', 'Lipoprotein(a)', 'Lp(a)', 'Lp (a)'],
    category: 'Blutfette', unit: 'mg/dl', decimals: 0,
    grades: { all: [{ below: 30, level: 'ok', label: 'unauffällig' }, { below: 50, level: 'warn', label: 'leicht erhöht' }, { below: Infinity, level: 'bad', label: 'erhöht' }] },
    about: 'Weitgehend erblich festgelegter Blutfett-Wert. Er muss meist nur einmal im Leben bestimmt werden. (Wird er in nmol/l angegeben, gilt etwa 75 nmol/l als Grenze – eine exakte Umrechnung gibt es nicht.)',
    high: 'Ein erhöhter Wert steigert das Herz-Kreislauf-Risiko; dann sind die übrigen Risikofaktoren (v. a. LDL) besonders wichtig.' },

  // ---------- Niere ----------
  { id: 'crea', name: 'Kreatinin', aliases: ['Kreatinin', 'Creatinin', 'Krea', 'Kreatinin i.S.', 'Kreatinin im Serum'], category: 'Niere', unit: 'mg/dl',
    units: [{ unit: 'µmol/l', factor: 0.01131 }], ref: { m: [0.7, 1.2], w: [0.5, 0.9] }, decimals: 2,
    about: 'Abbauprodukt der Muskulatur, das über die Nieren ausgeschieden wird. Daraus wird die Nierenleistung (eGFR) berechnet.',
    high: 'Ein erhöhter Wert kann auf eine eingeschränkte Nierenfunktion hinweisen – aber auch auf viel Muskelmasse, Fleischkonsum oder Flüssigkeitsmangel.',
    low: 'Niedrige Werte sind meist unbedenklich (z. B. bei wenig Muskelmasse).' },
  { id: 'egfr', name: 'eGFR (Nierenleistung)', short: 'eGFR', aliases: ['eGFR (CKD-EPI)', 'GFR (CKD-EPI)', 'eGFR', 'GFR', 'GFR, geschätzt', 'glomeruläre Filtrationsrate', 'geschätzte GFR'],
    category: 'Niere', unit: 'ml/min/1,73m²', unitAliases: ['ml/min/1.73m²', 'ml/min/1,73 m²', 'ml/min/1.73 m2', 'ml/min/1,73m2', 'ml/min', 'mL/min/1,73m²'], decimals: 0,
    grades: { all: [
      { below: 30, level: 'bad', label: 'stark vermindert' }, { below: 45, level: 'bad', label: 'mittelgradig vermindert' },
      { below: 60, level: 'warn', label: 'leicht bis mäßig vermindert' }, { below: 90, level: 'info', label: 'leicht vermindert (im Alter häufig)' },
      { below: Infinity, level: 'ok', label: 'normal' }] },
    about: 'Geschätzte Filterleistung der Nieren, berechnet aus Kreatinin, Alter und Geschlecht. Sie nimmt mit dem Alter natürlicherweise ab.',
    low: 'Unter 60 über mindestens 3 Monate spricht man von einer chronischen Nierenerkrankung. Werte zwischen 60 und 89 ohne weitere Auffälligkeiten (z. B. Eiweiß im Urin) gelten nicht als Erkrankung.' },
  { id: 'urea', name: 'Harnstoff', aliases: ['Harnstoff', 'Harnstoff i.S.'], category: 'Niere', unit: 'mg/dl', units: [{ unit: 'mmol/l', factor: 6.006 }], ref: { all: [17, 49] }, decimals: 0,
    about: 'Abbauprodukt aus Eiweiß, wird über die Nieren ausgeschieden.', high: 'Erhöht bei eiweißreicher Ernährung, Flüssigkeitsmangel oder eingeschränkter Nierenfunktion.' },
  { id: 'uric', name: 'Harnsäure', aliases: ['Harnsäure', 'Harnsaeure', 'Urat'], category: 'Niere', unit: 'mg/dl', units: [{ unit: 'µmol/l', factor: 0.01681 }],
    ref: { m: [3.4, 7.0], w: [2.4, 5.7] }, decimals: 1,
    about: 'Abbauprodukt von Purinen (z. B. aus Fleisch, Innereien, Bier).', high: 'Hohe Werte können Gicht und Nierensteine begünstigen.' },

  // ---------- Leber & Galle ----------
  { id: 'got', name: 'GOT (AST)', aliases: ['GOT (AST)', 'AST (GOT)', 'GOT/AST', 'GOT', 'AST', 'ASAT'], category: 'Leber & Galle', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { m: [null, 50], w: [null, 35] }, decimals: 0,
    about: 'Enzym in Leber, Herz und Muskeln.', high: 'Erhöht bei Leberbelastung (z. B. Fettleber, Alkohol, Medikamente), aber auch nach intensivem Sport.' },
  { id: 'gpt', name: 'GPT (ALT)', aliases: ['GPT (ALT)', 'ALT (GPT)', 'GPT/ALT', 'GPT', 'ALT', 'ALAT'], category: 'Leber & Galle', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { m: [null, 50], w: [null, 35] }, decimals: 0,
    about: 'Enzym, das vor allem in der Leber vorkommt – der empfindlichste Leberwert.', high: 'Erhöht bei Leberzellschäden, häufig durch Fettleber, Alkohol oder Medikamente.' },
  { id: 'ggt', name: 'Gamma-GT', short: 'γ-GT', aliases: ['Gamma-GT', 'Gamma GT', 'gamma-GT', 'γ-GT', 'y-GT', 'g-GT', 'GGT', 'GGTP'], category: 'Leber & Galle', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { m: [null, 60], w: [null, 40] }, decimals: 0,
    about: 'Enzym der Leber und Gallenwege.', high: 'Empfindlicher Hinweis auf Alkohol, Fettleber, Medikamente oder Gallenstau.' },
  { id: 'ap', name: 'Alkalische Phosphatase', short: 'AP', aliases: ['Alkalische Phosphatase', 'alk. Phosphatase', 'AP', 'ALP'], category: 'Leber & Galle', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { m: [40, 130], w: [35, 105] }, decimals: 0,
    about: 'Enzym aus Leber, Gallenwegen und Knochen.', high: 'Erhöht bei Gallenstau oder vermehrtem Knochenumbau.' },
  { id: 'bili', name: 'Bilirubin gesamt', short: 'Bilirubin', aliases: ['Bilirubin gesamt', 'Bilirubin, gesamt', 'Gesamt-Bilirubin', 'Gesamtbilirubin', 'Bilirubin'], category: 'Leber & Galle', unit: 'mg/dl',
    units: [{ unit: 'µmol/l', factor: 0.05847 }], ref: { all: [null, 1.2] }, decimals: 2,
    about: 'Abbauprodukt des roten Blutfarbstoffs, wird über die Leber ausgeschieden.', high: 'Leicht erhöhte Werte sind oft harmlos (Gilbert-Syndrom); deutlich erhöhte Werte können auf Leber- oder Gallenprobleme hinweisen.' },
  { id: 'ldh', name: 'LDH (Laktatdehydrogenase)', short: 'LDH', aliases: ['LDH', 'Laktatdehydrogenase', 'Lactatdehydrogenase', 'LDH gesamt'], category: 'Leber & Galle', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { all: [null, 250] }, decimals: 0,
    about: 'Enzym, das in fast allen Körperzellen vorkommt (Leber, Herz, Muskeln, rote Blutkörperchen).', high: 'Erhöht, wenn Zellen geschädigt werden – z. B. bei Leberbelastung, nach Sport oder Muskelverletzung. Für sich allein wenig spezifisch.' },

  // ---------- Bauchspeicheldrüse ----------
  { id: 'lipase', name: 'Lipase', aliases: ['Lipase', 'LIP', 'Pankreaslipase'], category: 'Bauchspeicheldrüse', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { all: [null, 60] }, decimals: 0,
    about: 'Verdauungsenzym der Bauchspeicheldrüse.', high: 'Deutlich erhöht vor allem bei einer Entzündung der Bauchspeicheldrüse; leichte Erhöhungen sind oft unbedeutend.' },

  // ---------- Elektrolyte ----------
  { id: 'na', name: 'Natrium', aliases: ['Natrium', 'Na', 'Na+'], category: 'Elektrolyte & Mineralstoffe', unit: 'mmol/l', ref: { all: [135, 145] }, decimals: 0,
    about: 'Wichtig für den Wasserhaushalt.', low: 'Zu niedrig z. B. durch Entwässerungsmittel oder sehr viel Trinken.', high: 'Zu hoch meist bei Flüssigkeitsmangel.' },
  { id: 'k', name: 'Kalium', aliases: ['Kalium', 'K', 'K+'], category: 'Elektrolyte & Mineralstoffe', unit: 'mmol/l', ref: { all: [3.5, 5.1] }, decimals: 1,
    about: 'Wichtig für Herz und Muskeln.', low: 'Zu niedrig z. B. durch Entwässerungsmittel, Durchfall oder Erbrechen.', high: 'Zu hoch z. B. bei Nierenschwäche oder durch Medikamente (z. B. ACE-Hemmer). Kann auch durch lange Lagerung der Blutprobe falsch hoch sein.' },
  { id: 'ca', name: 'Calcium', aliases: ['Calcium', 'Kalzium', 'Ca', 'Ca++', 'Calcium gesamt'], category: 'Elektrolyte & Mineralstoffe', unit: 'mmol/l', units: [{ unit: 'mg/dl', factor: 0.2495 }], ref: { all: [2.15, 2.55] }, decimals: 2,
    about: 'Wichtig für Knochen, Muskeln und Nerven.' },
  { id: 'mg', name: 'Magnesium', aliases: ['Magnesium', 'Mg', 'Mg++'], category: 'Elektrolyte & Mineralstoffe', unit: 'mmol/l', units: [{ unit: 'mg/dl', factor: 0.4114 }], ref: { all: [0.66, 1.07] }, decimals: 2,
    about: 'Wichtig für Muskeln und Nerven.', low: 'Ein Mangel kann Wadenkrämpfe begünstigen.' },

  // ---------- Schilddrüse ----------
  { id: 'tsh', name: 'TSH (Schilddrüsen-Steuerhormon)', short: 'TSH', aliases: ['TSH basal', 'TSH', 'Thyreotropin', 'TSH (basal)'], category: 'Schilddrüse', unit: 'mU/l',
    unitAliases: ['µU/ml', 'µIU/ml', 'mIU/l', 'uU/ml', 'uIU/ml', 'mIE/l', 'µIE/ml'], ref: { all: [0.4, 4.0] }, decimals: 2,
    about: 'Steuerhormon aus der Hirnanhangsdrüse. Es ist der wichtigste Suchtest für die Schilddrüsenfunktion – und verhält sich umgekehrt: Ist die Schilddrüse zu langsam, steigt TSH.',
    high: 'Ein erhöhter TSH-Wert spricht für eine Unterfunktion (mögliche Zeichen: Müdigkeit, Frieren, Gewichtszunahme). Leicht erhöhte Werte sind im Alter häufig.',
    low: 'Ein niedriger TSH-Wert spricht für eine Überfunktion (mögliche Zeichen: Unruhe, Herzklopfen, Gewichtsverlust) oder eine zu hohe Dosis Schilddrüsenhormon.' },
  { id: 'ft4', name: 'fT4 (freies Thyroxin)', short: 'fT4', aliases: ['fT4', 'FT4', 'freies T4', 'freies Thyroxin', 'Thyroxin frei'], category: 'Schilddrüse', unit: 'ng/dl',
    units: [{ unit: 'pmol/l', factor: 0.0777 }], ref: { all: [0.93, 1.7] }, decimals: 2,
    about: 'Schilddrüsenhormon im Blut.' },
  { id: 'ft3', name: 'fT3 (freies Trijodthyronin)', short: 'fT3', aliases: ['fT3', 'FT3', 'freies T3', 'Trijodthyronin frei'], category: 'Schilddrüse', unit: 'pg/ml',
    units: [{ unit: 'pmol/l', factor: 0.651 }], ref: { all: [2.0, 4.4] }, decimals: 2,
    about: 'Aktive Form des Schilddrüsenhormons.' },

  // ---------- Entzündung ----------
  { id: 'crp', name: 'CRP (Entzündungswert)', short: 'CRP', aliases: ['CRP', 'C-reaktives Protein', 'C-reakt. Protein', 'hs-CRP', 'CRP (hs)'], category: 'Entzündung', unit: 'mg/l',
    units: [{ unit: 'mg/dl', factor: 10 }], ref: { all: [null, 5] }, decimals: 1,
    about: 'Eiweiß, das bei Entzündungen in der Leber gebildet wird.', high: 'Erhöht bei Infekten und Entzündungen; leicht erhöhte Werte auch bei Übergewicht oder Rauchen. Nach einem Infekt normalisiert er sich innerhalb von Tagen bis Wochen.' },

  // ---------- Eisen ----------
  { id: 'ferritin', name: 'Ferritin (Eisenspeicher)', short: 'Ferritin', aliases: ['Ferritin'], category: 'Eisenhaushalt', unit: 'ng/ml', unitAliases: ['µg/l', 'ug/l'],
    ref: { m: [30, 400], w: [15, 150] }, decimals: 0,
    about: 'Zeigt, wie gut die Eisenspeicher gefüllt sind.', low: 'Ein niedriger Wert zeigt einen Eisenmangel.', high: 'Erhöht bei Entzündungen, Lebererkrankungen oder Eisenüberladung.' },
  { id: 'iron', name: 'Eisen', aliases: ['Eisen', 'Eisen i.S.', 'Fe'], category: 'Eisenhaushalt', unit: 'µg/dl', units: [{ unit: 'µmol/l', factor: 5.585 }],
    ref: { m: [59, 158], w: [37, 145] }, decimals: 0,
    about: 'Eisen im Blut – schwankt im Tagesverlauf stark; Ferritin ist aussagekräftiger.' },
  { id: 'tsat', name: 'Transferrinsättigung', aliases: ['Transferrinsättigung', 'Transferrin-Sättigung', 'TSAT'], category: 'Eisenhaushalt', unit: '%', ref: { all: [16, 45] }, decimals: 0,
    about: 'Anteil des Eisen-Transporteiweißes, der mit Eisen beladen ist.' },

  // ---------- Vitamine ----------
  { id: 'vitd', name: 'Vitamin D (25-OH)', short: 'Vitamin D', aliases: ['25-OH-Vitamin D3', '25-OH-Vitamin D', '25-OH Vitamin D', 'Vitamin D3 (25-OH)', 'Vitamin D (25-OH)', '25-Hydroxy-Vitamin D', '25(OH)D', 'Vitamin D3', 'Vitamin D', '25-OH-D3'],
    category: 'Vitamine', unit: 'ng/ml', units: [{ unit: 'nmol/l', factor: 0.4006 }], unitAliases: ['µg/l'], decimals: 0,
    grades: { all: [{ below: 12, level: 'bad', label: 'Mangel' }, { below: 20, level: 'warn', label: 'unzureichend' }, { below: 100, level: 'ok', label: 'ausreichend' }, { below: Infinity, level: 'warn', label: 'sehr hoch' }] },
    about: 'Wichtig für Knochen und Muskeln. Wird vor allem mit Sonnenlicht in der Haut gebildet; im Winter sinkt der Wert. Ab 20 ng/ml (50 nmol/l) gilt die Versorgung als ausreichend (DGE); manche Labore nennen 30 ng/ml.' },
  { id: 'b12', name: 'Vitamin B12', aliases: ['Vitamin B12', 'Vit. B12', 'Vitamin B 12', 'Cobalamin', 'B12'], category: 'Vitamine', unit: 'pg/ml', units: [{ unit: 'pmol/l', factor: 1.355 }], unitAliases: ['ng/l'],
    ref: { all: [197, 771] }, decimals: 0,
    about: 'Wichtig für Blutbildung und Nerven. Kommt fast nur in tierischen Lebensmitteln vor.', low: 'Ein Mangel kann zu Blutarmut, Kribbeln und Konzentrationsstörungen führen. Grenzwertige Werte lassen sich mit Holo-Transcobalamin genauer prüfen.' },
  { id: 'folat', name: 'Folsäure', aliases: ['Folsäure', 'Folat', 'Folsaeure'], category: 'Vitamine', unit: 'ng/ml', units: [{ unit: 'nmol/l', factor: 0.4413 }], unitAliases: ['µg/l'], ref: { all: [3.9, null] }, decimals: 1,
    about: 'B-Vitamin, wichtig für Zellteilung und Blutbildung.' },

  // ---------- Muskel ----------
  { id: 'ck', name: 'CK (Creatinkinase)', short: 'CK', aliases: ['CK', 'Creatinkinase', 'Kreatinkinase', 'CK gesamt'], category: 'Muskel', unit: 'U/l', unitAliases: ['U/L', 'IU/l', 'IE/l'],
    ref: { m: [null, 190], w: [null, 170] }, decimals: 0,
    about: 'Muskelenzym.', high: 'Erhöht nach Sport, Stürzen oder Spritzen in den Muskel; auch als Nebenwirkung von Statinen möglich (dann bei Muskelschmerzen ärztlich besprechen).' },

  // ---------- Prostata ----------
  { id: 'psa', name: 'PSA (prostataspezifisches Antigen)', short: 'PSA', aliases: ['PSA gesamt', 'PSA, gesamt', 'Gesamt-PSA', 'tPSA', 'PSA'], category: 'Prostata', unit: 'ng/ml', unitAliases: ['µg/l'],
    ref: { all: [null, 4.0] }, decimals: 2, sex: 'm',
    about: 'Eiweiß aus der Prostata. Wichtiger als ein einzelner Wert ist der Verlauf über die Jahre.',
    high: 'Erhöht bei gutartiger Vergrößerung, Entzündung, nach Radfahren oder Tastuntersuchung – und bei Prostatakrebs. Ein erhöhter Wert wird in der Regel kontrolliert und ggf. weiter abgeklärt.' },
];

const byId = new Map(ANALYTES.map((a) => [a.id, a]));
export const analyte = (id: string) => byId.get(id);

export function analyteName(m: Pick<Measurement, 'analyteId' | 'customName'>, short = false): string {
  const a = byId.get(m.analyteId);
  if (a) return short ? a.short ?? a.name : a.name;
  return m.customName || m.analyteId.replace(/^custom:/, '');
}
export const analyteCategory = (id: string) => byId.get(id)?.category ?? 'Weitere Werte';

export function customId(name: string): string {
  return 'custom:' + name.trim().toLowerCase().replace(/\s+/g, ' ');
}

// ---------- Einheiten ----------

export function normUnit(u: string): string {
  return u.toLowerCase().replace(/[μµ]/g, 'u').replace(/\s+/g, '').replace(/²/g, '2').replace(/³/g, '3').replace(/⁶/g, '6').replace(/,/g, '.').replace(/^x/, '');
}

/** Alle Einheiten eines Werts: Haupteinheit (Faktor 1) und Umrechnungen. */
export function unitsOf(a: Analyte): UnitDef[] {
  return [{ unit: a.unit, factor: 1, aliases: a.unitAliases }, ...(a.units ?? [])];
}

export function findUnit(a: Analyte, unit: string | undefined): UnitDef | null {
  if (!unit) return unitsOf(a)[0];
  const n = normUnit(unit);
  for (const u of unitsOf(a)) {
    if (normUnit(u.unit) === n) return u;
    if (u.aliases?.some((x) => normUnit(x) === n)) return u;
  }
  return null;
}

/** Wert in die Haupteinheit umrechnen; null, wenn die Einheit unbekannt ist. */
export function toMain(a: Analyte, value: number, unit: string | undefined): number | null {
  const u = findUnit(a, unit);
  if (!u) return null;
  return value * u.factor + (u.offset ?? 0);
}

// ---------- Bewertung ----------

export interface Evaluation {
  level: Level;
  /** z. B. „leicht erhöht“, „optimal“, „im Normbereich“ */
  label: string;
  /** Wert in Anzeige-Einheit (Haupteinheit, wenn umrechenbar) */
  value: number | null;
  unit: string;
  /** Referenzbereich in Anzeige-Einheit */
  range: Range | null;
  rangeSource: 'befund' | 'richtwert' | null;
  direction: 'high' | 'low' | null;
  converted: boolean;
  /** Persönlicher Zielwert (falls festgelegt) und ob er erreicht ist */
  target?: { range: Range; met: boolean; note?: string };
}

export const LEVEL_TEXT: Record<Level, string> = { ok: 'unauffällig', info: 'Hinweis', warn: 'auffällig', bad: 'deutlich auffällig' };

function sexPick<T>(o: { all?: T; m?: T; w?: T } | undefined, sex: Sex | undefined): T | undefined {
  if (!o) return undefined;
  if (sex && o[sex]) return o[sex];
  if (o.all) return o.all;
  return undefined;
}

/** Referenzbereich ohne Geschlechtsangabe: der weiteste Bereich aus m/w. */
function catalogRange(a: Analyte, sex: Sex | undefined): Range | null {
  const r = sexPick(a.ref, sex);
  if (r) return r;
  if (a.ref?.m && a.ref?.w) {
    const lo = a.ref.m[0] === null || a.ref.w[0] === null ? null : Math.min(a.ref.m[0], a.ref.w[0]);
    const hi = a.ref.m[1] === null || a.ref.w[1] === null ? null : Math.max(a.ref.m[1], a.ref.w[1]);
    return [lo, hi];
  }
  return null;
}

/**
 * Bewertung eines Messwerts. Ein persönlicher Zielwert (z. B. LDL unter 70 laut Arzt) geht vor:
 * Wird er verfehlt, gilt der Wert als auffällig, auch wenn er im allgemeinen Normbereich liegt.
 */
export function evaluate(m: Measurement, person: Pick<Person, 'sex' | 'targets'> | undefined): Evaluation {
  const e = evaluateBase(m, person);
  const t = person?.targets?.[m.analyteId];
  const a = byId.get(m.analyteId);
  if (!t || e.value === null || (t.low === undefined && t.high === undefined) || (a && e.unit !== a.unit)) return e;
  const range: Range = [t.low ?? null, t.high ?? null];
  const q = m.qualifier;
  const tooHigh = t.high !== undefined && e.value > t.high && q !== '<';
  const tooLow = t.low !== undefined && e.value < t.low && q !== '>';
  const target = { range, met: !tooHigh && !tooLow, note: t.note };
  if (target.met || e.level === 'bad') return { ...e, target };
  const dir = tooHigh ? 'high' : 'low';
  return { ...e, target, level: 'warn', direction: dir, label: e.level === 'warn' ? e.label : `${dir === 'high' ? 'über' : 'unter'} dem persönlichen Zielwert` };
}

/** Text für einen Zielbereich, z. B. „unter 70“ oder „60 – 100“. */
export function formatTarget(t: { low?: number; high?: number }, decimals: number): string {
  return formatRange([t.low ?? null, t.high ?? null], decimals);
}

function evaluateBase(m: Measurement, person: Pick<Person, 'sex'> | undefined): Evaluation {
  const a = byId.get(m.analyteId);
  const sex = person?.sex;
  if (m.value === undefined || m.value === null || !isFinite(m.value)) {
    return { level: 'info', label: m.text ? m.text : 'kein Zahlenwert', value: null, unit: m.unit ?? '', range: null, rangeSource: null, direction: null, converted: false };
  }
  // Umrechnen in die Haupteinheit, falls möglich
  let value = m.value, unit = m.unit ?? a?.unit ?? '', converted = false;
  let toDisplay = (v: number) => v;
  if (a) {
    const u = findUnit(a, m.unit);
    if (u) {
      toDisplay = (v: number) => v * u.factor + (u.offset ?? 0);
      value = toDisplay(m.value);
      converted = u.factor !== 1 || !!u.offset;
      unit = a.unit;
    }
  }
  // Referenzbereich: Befund vor Richtwert
  let range: Range | null = null, rangeSource: Evaluation['rangeSource'] = null;
  if (m.refLow !== undefined || m.refHigh !== undefined) {
    range = [m.refLow !== undefined ? toDisplay(m.refLow) : null, m.refHigh !== undefined ? toDisplay(m.refHigh) : null];
    rangeSource = 'befund';
  } else if (a && (unit === a.unit)) {
    const r = catalogRange(a, sex);
    if (r) { range = r; rangeSource = 'richtwert'; }
  }
  const grades = a && unit === a.unit ? sexPick(a.grades, sex) : undefined;
  const q = m.qualifier;

  // Stufen (z. B. Blutdruck) haben Vorrang, wenn kein Befund-Bereich vorliegt
  if (grades && rangeSource !== 'befund') {
    const g = grades.find((x) => value < x.below) ?? grades[grades.length - 1];
    const idxOk = grades.findIndex((x) => x.level === 'ok');
    const gi = grades.indexOf(g);
    const direction = g.level === 'ok' ? null : gi < idxOk ? 'low' : 'high';
    // „<“-Werte unterhalb der ersten Stufe sind nicht wirklich niedrig
    if (q === '<' && direction === 'low') return { level: 'ok', label: 'unauffällig', value, unit, range: gradeRange(grades), rangeSource: 'richtwert', direction: null, converted };
    return { level: g.level, label: g.label, value, unit, range: gradeRange(grades), rangeSource: 'richtwert', direction, converted };
  }

  if (!range) return { level: 'info', label: a?.vital ? 'Messwert' : a ? 'kein Referenzbereich' : 'eigener Wert', value, unit, range: null, rangeSource: null, direction: null, converted };

  const [lo, hi] = range;
  if (hi !== null && value > hi && q !== '<') return { level: deviationLevel(value, hi, lo, 'high'), label: deviationLabel(value, hi, lo, 'high'), value, unit, range, rangeSource, direction: 'high', converted };
  if (lo !== null && value < lo && q !== '>') return { level: deviationLevel(value, lo, hi, 'low'), label: deviationLabel(value, lo, hi, 'low'), value, unit, range, rangeSource, direction: 'low', converted };
  return { level: 'ok', label: 'im Normbereich', value, unit, range, rangeSource, direction: null, converted };
}

function gradeRange(grades: Grade[]): Range {
  const okIdx = grades.map((g, i) => (g.level === 'ok' ? i : -1)).filter((i) => i >= 0);
  if (!okIdx.length) return [null, null];
  const first = okIdx[0], last = okIdx[okIdx.length - 1];
  const lo = first > 0 ? grades[first - 1].below : null;
  const hi = isFinite(grades[last].below) ? grades[last].below : null;
  return [lo, hi];
}

/** Relative Abweichung von der Grenze, bezogen auf die Breite des Normbereichs (bzw. die Grenze selbst). */
function deviation(value: number, limit: number, other: number | null): number {
  const width = other !== null ? Math.abs(limit - other) : Math.abs(limit);
  return width > 0 ? Math.abs(value - limit) / width : 1;
}
function deviationLevel(value: number, limit: number, other: number | null, _dir: 'high' | 'low'): Level {
  return deviation(value, limit, other) > 0.5 ? 'bad' : 'warn';
}
function deviationLabel(value: number, limit: number, other: number | null, dir: 'high' | 'low'): string {
  const d = deviation(value, limit, other);
  const word = dir === 'high' ? 'erhöht' : 'erniedrigt';
  if (d <= 0.1) return `leicht ${word}`;
  if (d <= 0.5) return word;
  return `deutlich ${word}`;
}

/** Wo liegt der Wert relativ zum Bereich? Für die Balkengrafik. */
export function rangePosition(value: number, range: Range): { min: number; max: number; lo: number | null; hi: number | null } {
  const [lo, hi] = range;
  const span = lo !== null && hi !== null ? hi - lo : Math.abs((hi ?? lo ?? value) || 1);
  let min = lo !== null ? lo - span * 0.6 : 0;
  let max = hi !== null ? hi + span * 0.6 : (lo ?? 0) + span * 2;
  if (lo === null && hi !== null) { min = 0; max = hi * 1.8; }
  min = Math.min(min, value - span * 0.1);
  max = Math.max(max, value + span * 0.1);
  if (min < 0 && (lo === null || lo >= 0) && value >= 0) min = 0;
  return { min, max, lo, hi };
}

export function formatValue(v: number, decimals: number): string {
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: decimals }).format(v);
}
export function formatRange(r: Range | null, decimals: number): string {
  if (!r) return '';
  const [lo, hi] = r;
  // Nachkommastellen nur zeigen, wenn eine Grenze sie braucht (z. B. „4,0 – 6,0“, aber „20 – 100“)
  const d = [lo, hi].some((v) => v !== null && Math.abs(v - Math.round(v)) > 1e-9) ? decimals : 0;
  const f = (v: number) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  if (lo !== null && hi !== null) return `${f(lo)} – ${f(hi)}`;
  if (hi !== null) return `unter ${f(hi)}`;
  if (lo !== null) return `über ${f(lo)}`;
  return '';
}

/** Nachkommastellen für die Anzeige: wie im Katalog, mindestens aber so genau wie eingegeben (max. 3). */
export function decimalsOf(m: Pick<Measurement, 'analyteId' | 'value'>): number {
  const base = byId.get(m.analyteId)?.decimals ?? 2;
  const entered = m.value !== undefined && isFinite(m.value) ? (String(m.value).split('.')[1]?.length ?? 0) : 0;
  return Math.max(base, Math.min(entered, 3));
}

/** BMI aus Gewicht (kg) und Größe (cm). */
export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}
