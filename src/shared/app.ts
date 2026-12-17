// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
// Was jede App in src/app/config.ts über sich angibt.

export interface AppConfig {
  /** Name der IndexedDB – nie ändern, sonst sind die gespeicherten Daten nicht mehr auffindbar. */
  db: string;
  /** Anzeigename, u. a. beim Anlegen des Passkeys (Face ID). */
  name: string;
  /** Kennung bei der Schlüsselableitung aus dem Passkey – nie ändern, sonst passt der Schlüssel nicht mehr. */
  passkeyInfo: string;
  /** Austauschdatei zwischen zwei iPhones (nur Apps mit AirDrop-Austausch). */
  exchange?: {
    /** Kennung im Dateiinhalt – nie ändern, sonst lassen sich ältere Dateien nicht mehr öffnen. */
    format: string;
    /** Für Meldungen: „Das ist keine Austauschdatei …“ */
    label: string;
  };
}
