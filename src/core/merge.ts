// Zwei Datenstände zusammenführen (z. B. die beiden iPhones); die Regeln stehen in src/shared/merge.ts.
import { MergeStats, mergeCollections } from '../shared/merge';
import { COLLECTIONS, HealthData, emptyData, normalizeData } from './model';

export type { MergeStats };

export function mergeData(local: HealthData, incoming: HealthData): { data: HealthData; stats: MergeStats } {
  const data = emptyData();
  normalizeData(local); normalizeData(incoming);
  const stats = mergeCollections(COLLECTIONS, local, incoming, data);
  return { data, stats };
}
