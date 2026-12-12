# Gesundheit (PWA)

Web-App für das iPhone, gebaut wie die Renten-Web-App ([RetirementApp](https://github.com/markweiffenbach/RetirementApp)): Impfungen, Blut- und Messwerte sowie
Vorsorgeuntersuchungen für mehrere Personen erfassen, verständlich auswerten und aktualisieren.

| Reiter | Inhalt |
| --- | --- |
| **Übersicht** | je Person: Impfstatus, Vorsorge, letzter Laborbefund, Blutdruck/Gewicht/BMI und eine Liste „Zu erledigen“ |
| **Impfungen** | Status je Krankheit nach den STIKO-Empfehlungen für Erwachsene (fällig, bald fällig, aktuell, geplant), mit Erklärung und allen eingetragenen Impfungen; Kombinationsimpfstoffe zählen für alle enthaltenen Krankheiten |
| **Werte** | aktuelle Blut- und Messwerte mit Bewertung, Bereichsbalken, Verlauf als Diagramm und Erklärung „Was bedeutet der Wert?“; Befunde als Ganzes; Erfassung von Hand, mit Vorlagen (Check-up, Blutbild) oder **aus einem Foto des Befunds** (Live Text kopieren → einfügen → „Werte erkennen“) |
| **Vorsorge** | Check-up, Hautkrebs-Screening, Darmkrebs-Vorsorge, Prostata/Mammographie usw. mit Fälligkeit; ärztlich empfohlene Termine haben Vorrang |
| **Daten** | Personen (Geburtsdatum, Geschlecht für Referenzbereiche, Größe für BMI, besondere Umstände), Austausch, Datenschutz, Hinweise |

**Excel-Import (wie bei der Renten-App):** *Daten → Aus Excel-Datei übernehmen* liest eine .xlsx-Datei, z. B. `Gesundheit.xlsx`
aus Google Drive (Dateien-App → Durchsuchen → Drive). Erkannt werden die Blätter **Personen** (Name, Geburtsdatum, Geschlecht,
Größe, ja/nein für chronische Erkrankung, FSME-Gebiet, Fernreisen), **Impfungen** (Person, Datum, Impfung gegen, Impfstoff, Charge,
Arzt/Ort, Hinweis), **Blutwerte** (Person, Datum, Wert, Ergebnis, Einheit, Referenz von/bis, Labor, Hinweis – eine Zeile je Wert)
und **Vorsorge** (Person, Datum, Untersuchung, Ergebnis, nächster Termin, Hinweis). Spaltenreihenfolge und Überschriftenzeile sind frei.
Die App zeigt vorher, was neu, geändert oder entfernt wird. Jede Zeile bekommt eine feste ID – erneutes Übernehmen erzeugt keine
Doppelungen, in der Datei gelöschte Zeilen verschwinden auch in der App, direkt in der App erfasste Einträge bleiben unberührt
(`src/core/xlsximport.ts`). Die Datei wird nur auf dem iPhone gelesen.

**Bewertung:** Steht ein Referenzbereich auf dem Befund, nutzt die App diesen; sonst übliche Richtwerte (`src/core/analytes.ts`).
Für Blutdruck, Blutzucker, HbA1c, Cholesterin, Vitamin D, eGFR, BMI gelten medizinische Stufen. Gängige Einheiten werden
umgerechnet (z. B. mmol/l ↔ mg/dl). Impfregeln: `src/core/vaccines.ts`, Vorsorge: `src/core/checkups.ts`.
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
  So haben beide jederzeit Zugriff auf alle Daten, und jedes iPhone hat eine vollständige Kopie.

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
