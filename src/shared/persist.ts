// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
// Dauerhafter Speicher: Safari darf Website-Daten sonst nach längerer Nicht-Nutzung oder bei
// Speichermangel löschen. Für Apps auf dem Home-Bildschirm ist das selten, aber möglich –
// deshalb bitten die Apps nach dem Entsperren um dauerhaften Speicher.

/** Bittet den Browser, die Daten dieser App nicht von selbst zu löschen. Ergebnis: ob das jetzt gilt. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Ob die Daten dauerhaft gespeichert sind (null: kann dieser Browser nicht sagen). */
export async function isPersisted(): Promise<boolean | null> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}

/** Text für die Daten-Seite. */
export function persistenceText(state: boolean | null): string {
  if (state === true) return 'Dauerhaft gespeichert: Safari löscht die Daten nicht von selbst.';
  if (state === false) return 'Nicht dauerhaft gespeichert: Safari könnte die Daten bei Speichermangel oder nach Wochen ohne Nutzung löschen. Regelmäßig sichern; als App auf dem Home-Bildschirm ist das Risiko gering.';
  return 'Ob die Daten dauerhaft gespeichert sind, verrät dieser Browser nicht.';
}
