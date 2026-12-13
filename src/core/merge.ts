// Zwei Datenstände zusammenführen (z. B. Marks und Saschas iPhone). Pro Datensatz gewinnt die neuere Änderung.
import { COLLECTIONS, HealthData, Rec, emptyData, normalizeData } from './model';

export interface MergeStats { added: number; updated: number; deleted: number; unchanged: number }

export function mergeData(local: HealthData, incoming: HealthData): { data: HealthData; stats: MergeStats } {
  const data = emptyData();
  const stats: MergeStats = { added: 0, updated: 0, deleted: 0, unchanged: 0 };
  normalizeData(local); normalizeData(incoming);
  for (const c of COLLECTIONS) {
    const map = new Map<string, Rec>();
    for (const r of local[c] as Rec[]) map.set(r.id, r);
    for (const r of incoming[c] as Rec[]) {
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
    (data[c] as Rec[]) = [...map.values()];
  }
  return { data, stats };
}
