// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
// Zwei Datenstände zusammenführen (z. B. die beiden iPhones). Pro Datensatz gewinnt die neuere Änderung;
// gelöschte Einträge bleiben als „gelöscht“ markiert, damit das Löschen beim anderen iPhone ankommt.

export interface SyncRec { id: string; updatedAt: number; deleted?: boolean }
export interface MergeStats { added: number; updated: number; deleted: number; unchanged: number }

/** Führt die genannten Listen von `local` und `incoming` in `target` zusammen. */
export function mergeCollections<D>(collections: readonly (keyof D)[], local: D, incoming: D, target: D): MergeStats {
  const stats: MergeStats = { added: 0, updated: 0, deleted: 0, unchanged: 0 };
  for (const c of collections) {
    const map = new Map<string, SyncRec>();
    for (const r of (local[c] ?? []) as unknown as SyncRec[]) map.set(r.id, r);
    for (const r of (incoming[c] ?? []) as unknown as SyncRec[]) {
      if (!r || typeof r.id !== 'string' || typeof r.updatedAt !== 'number') continue;
      const mine = map.get(r.id);
      if (!mine) {
        map.set(r.id, r);
        if (!r.deleted) stats.added++;
      } else if (r.updatedAt > mine.updatedAt) {
        map.set(r.id, r);
        if (r.deleted && !mine.deleted) stats.deleted++; else stats.updated++;
      } else stats.unchanged++;
    }
    (target[c] as unknown) = [...map.values()];
  }
  return stats;
}
