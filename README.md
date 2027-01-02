# Gesundheit (PWA)

Web-App für das iPhone, gebaut wie die Renten-Web-App ([RetirementApp](https://github.com/markweiffenbach/RetirementApp)): Impfungen, Blut- und Messwerte sowie
Vorsorgeuntersuchungen für mehrere Personen erfassen, verständlich auswerten und aktualisieren.

| Reiter | Inhalt |
| --- | --- |
| **Übersicht** | je Person: Impfstatus, Vorsorge, letzter Laborbefund, Blutdruck/Gewicht/BMI und eine Liste „Zu erledigen“ |
| **Impfungen** | Status je Krankheit nach den STIKO-Empfehlungen für Erwachsene (fällig, bald fällig, aktuell, geplant), mit Erklärung und allen eingetragenen Impfungen; Kombinationsimpfstoffe zählen für alle enthaltenen Krankheiten |
| **Werte** | aktuelle Blut- und Messwerte mit Bewertung, Bereichsbalken, Verlauf als Diagramm (mit Einnahmezeiträumen der Medikamente und persönlichem Zielwert) und Erklärung „Was bedeutet der Wert?“; **Trend-Hinweise** („steigt seit 3 Befunden“, auch im Normbereich); **persönliche Zielwerte** (z. B. LDL unter 70 laut Arzt); Befunde als Ganzes, mit abgelegtem Original (Foto/PDF); Erfassung von Hand, mit Vorlagen oder **aus einem Foto des Befunds** (Live Text) |
| **Vorsorge** | Check-up, Hautkrebs-Screening, Darmkrebs-Vorsorge, Prostata/Mammographie usw. mit Fälligkeit; ärztlich empfohlene Termine haben Vorrang |
| **Akte** | Allergien, Diagnosen, Medikamente (aktuell/früher), Arztbesuche mit nächstem Termin, **Dokumente** (Fotos und PDFs, verschlüsselt gespeichert); Werkzeuge: **Arztbericht** (Druck/PDF, höchstens zwei DIN-A4-Seiten je Person: auffällige Werte zuerst, Rest gekürzt), **Reise-Check** (Impfungen je Reiseziel und Reisezeit, auch für Kreuzfahrten), **Termine in den Kalender** (.ics, standardmäßig ohne Gesundheitsdetails) |
| **Daten** | Personen (Geburtsdatum, Geschlecht für Referenzbereiche, Größe für BMI, besondere Umstände), **Sicherung mit Erinnerung**, Austausch, Datenschutz, Hinweise |

**Excel-Import (wie bei der Renten-App):** *Daten → Aus Excel-Datei übernehmen* liest eine .xlsx-Datei, z. B. `Gesundheit.xlsx`
aus Google Drive (Dateien-App → Durchsuchen → Drive). Erkannt werden die Blätter **Personen** (Name, Geburtsdatum, Geschlecht,
Größe, ja/nein für chronische Erkrankung, FSME-Gebiet, Fernreisen), **Impfungen** (Person, Datum, Impfung gegen, Impfstoff, Charge,
Arzt/Ort, Hinweis), **Blutwerte** (Person, Datum, Wert, Ergebnis, Einheit, Referenz von/bis, Labor, Hinweis – eine Zeile je Wert)
**Vorsorge** (Person, Datum, Untersuchung, Ergebnis, nächster Termin, Hinweis) sowie optional **Medikamente** (Person, Medikament,
Dosis, Wofür, Seit, Bis), **Diagnosen** (Person, Art Diagnose/Allergie, Bezeichnung, Reaktion, Seit, Bis) und **Arztbesuche**
(Person, Datum, Ärztin/Arzt, Fachrichtung, Anlass, Ergebnis, nächster Termin). Spaltenreihenfolge und Überschriftenzeile sind frei.
Die App zeigt vorher, was neu, geändert oder entfernt wird. Jede Zeile bekommt eine feste ID – erneutes Übernehmen erzeugt keine
Doppelungen, in der Datei gelöschte Zeilen verschwinden auch in der App, direkt in der App erfasste Einträge bleiben unberührt
(`src/core/xlsximport.ts`). Die Datei wird nur auf dem iPhone gelesen.

**Excel-Export (Excel als Datenbank):** *Daten → Excel-Datei übernehmen oder sichern → Als Excel-Datei sichern* schreibt Personen,
Impfungen, Blutwerte, Vorsorge, Medikamente, Diagnosen und Arztbesuche als `Gesundheit.xlsx` im selben Aufbau wie der Import
(`src/core/xlsxexport.ts`, `src/core/xlsxwrite.ts`). Die Spalte „ID (nicht ändern)“ verbindet jede Zeile mit dem Eintrag in der App;
bei einer solchen Datei gilt das Blatt als vollständig, in Excel gelöschte Zeilen werden beim Übernehmen auch in der App entfernt.
Eine Zeile, die genau so aussieht, wie die App sie schreiben würde, gilt als unverändert. Vor dem Übernehmen warnt die App, wenn
seit dem letzten Abgleich in der App bearbeitete Einträge überschrieben oder entfernt würden. Dokumente und Zielwerte bleiben nur
in der App.

**Import aus Apple Health und Withings:** *Daten → Apple Health & Withings* liest die `Export.zip` der Health-App oder den
ZIP-/CSV-Export von Withings (`src/core/healthimport.ts`). Übernommen werden Gewicht, Körperfett, Muskelmasse (Withings),
Taillenumfang (Apple), Blutdruck, Ruhepuls und Sauerstoffsättigung als Mittelwert je Tag, Woche (Standard) oder Monat. Die Datei
wird stückweise gelesen, auch große Exporte passen so in den Speicher. Erneutes Übernehmen erzeugt keine Doppelungen; für
Zeiträume, die schon aus der anderen Quelle stammen, wird nichts doppelt angelegt. In der App geänderte oder gelöschte Werte
bleiben so. Die Werte erscheinen im Verlauf, aber nicht in der Liste der Befunde.

**Weitergabe an den Notfallordner:** *Daten → An andere Apps weitergeben* erzeugt je Person aktuelle Allergien (mit Reaktion),
Vorerkrankungen, Medikamente (mit Dosierung) und den zuletzt besuchten Hausarzt als Excel-Datei im Import-Aufbau des Notfallordners
(`src/core/handoff.ts`). Dort ändert sie nur diese Personenangaben; leere Angaben überschreiben nichts.

**Bewertung:** Steht ein Referenzbereich auf dem Befund, nutzt die App diesen; sonst übliche Richtwerte (`src/core/analytes.ts`).
Für Blutdruck, Blutzucker, HbA1c, Cholesterin, Vitamin D, eGFR, BMI gelten medizinische Stufen. Gängige Einheiten werden
umgerechnet (z. B. mmol/l ↔ mg/dl). Ein persönlicher Zielwert geht vor. Impfregeln: `src/core/vaccines.ts`, Vorsorge: `src/core/checkups.ts`,
Trends: `src/core/trends.ts`, Reiseziele: `src/core/travel.ts` (vereinfachte Orientierung, keine reisemedizinische Beratung),
Kalender: `src/core/ics.ts`.
Die App ersetzt keine ärztliche Beratung.

**Datenschutz** – wie bei der Renten-App:

> Dieses Repository enthält **keine** persönlichen Daten, nur Programmcode. Die Testdaten sind frei erfunden;
> `.gitignore` blockiert Excel-, CSV- und Austauschdateien.

* Kein Server, keine Cloud, kein Tracking; Content-Security-Policy `connect-src 'none'`.
* Gespeichert in IndexedDB, verschlüsselt mit AES-256-GCM; entsperrt mit **Face ID** (Passkey/PRF) oder Passwort.
  Beim Verlassen sofort gesperrt, Sichtschutz im App-Umschalter.
* **Austausch zwischen den beiden iPhones** ohne Server: *Daten → Austausch* erzeugt eine mit einem gemeinsamen
  Austausch-Passwort verschlüsselte Datei (AES-256-GCM, PBKDF2 mit 600.000 Runden), die per **AirDrop** direkt ans andere
  iPhone geht. Beim Empfangen werden beide Stände zusammengeführt (neuere Änderung gewinnt, Löschungen werden übertragen).
  So haben beide jederzeit Zugriff auf alle Daten, und jedes iPhone hat eine vollständige Kopie. Dokumente (Fotos, PDFs)
  reisen verschlüsselt mit. Dieselbe Datei dient als **Sicherung**; die App erinnert daran (einstellbar, Standard 4 Wochen).
* Dokumente werden getrennt verschlüsselt gespeichert (Fotos vorher auf max. 2200 px verkleinert) und nur als kurzlebige
  Blob-Adresse angezeigt. Arztbericht und Kalender-Export entstehen auf dem Gerät; der Kalender-Export enthält standardmäßig
  keine Gesundheitsdetails, weil Kalender oft in iCloud/Google synchronisiert werden.

**Einrichten:** In Safari `https://markweiffenbach.github.io/Gesundheit/` öffnen → Teilen → **Zum Home-Bildschirm**
→ App öffnen → *Mit Face ID schützen*. Auf dem ersten iPhone die Personen anlegen oder *Aus Excel-Datei übernehmen*;
auf dem zweiten iPhone stattdessen „Daten vom anderen iPhone übernehmen“ wählen.
Die App muss nur beim ersten Öffnen online sein, danach läuft sie auch ohne Verbindung.

**Entwicklung**

```bash
npm ci
npm test            # Rechenkern-Tests (nur erfundene Daten)
npm run build       # baut nach dist/
```

Bei jedem Push auf `main` prüft und baut der Workflow `pages.yml` die App und veröffentlicht sie über GitHub Pages.

## Gemeinsame Bausteine

`src/shared/` ist in allen fünf Apps (Renten, Gesundheit, Notfall, Fristen, Versicherungen) identisch:
verschlüsselte Ablage (`vault.ts`), Austauschdatei (`sealed.ts`), Zusammenführen (`merge.ts`),
Excel-Schreiber (`xlsxwrite.ts`) und dauerhafter Speicher (`persist.ts`). Was jede App über sich angibt
(Name der Datenbank, Passkey-Kennung, Format der Austauschdatei), steht in `src/app/config.ts` und darf
sich nie ändern.

`npm test` prüft zuerst, dass `src/shared/` zur Prüfsummen-Liste passt. Bei einer gewollten Änderung:
`node tools/shared.mjs stamp`, dann `node tools/shared.mjs sync ../notfall ../fristen …` in die anderen Apps
kopieren und dort jeweils testen.
