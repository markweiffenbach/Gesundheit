// Zentrale App-Daten: alle Datensätze (entschlüsselt nur im Speicher, solange die App entsperrt ist).
import { decryptExchange, encryptExchange } from '../core/exchange';
import { mergeData, MergeStats } from '../core/merge';
import { COLLECTIONS, Collection, HealthData, Person, Rec, alive, emptyData, isHealthData, uid } from '../core/model';
import type { ImportPlan } from '../core/xlsximport';
import { Vault } from './vault';

type Listener = () => void;
interface Prefs { personId?: string; exchangePassword?: string; lastExchange?: number }

export class HealthStore {
  readonly vault = new Vault();
  data: HealthData | null = null;
  prefs: Prefs = {};
  private listeners = new Set<Listener>();
  private saving: Promise<void> = Promise.resolve();

  subscribe(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const l of this.listeners) l(); }

  async load() {
    const d = await this.vault.getJSON<HealthData>('db');
    this.data = d && isHealthData(d) ? d : emptyData();
    this.prefs = (await this.vault.getJSON<Prefs>('prefs')) ?? {};
    this.emit();
  }

  unload() { this.data = null; this.prefs = {}; }

  private persist() {
    const snapshot = this.data;
    const prefs = this.prefs;
    this.saving = this.saving.then(async () => {
      if (!snapshot || !this.vault.isUnlocked) return;
      await this.vault.putJSON('db', snapshot);
      await this.vault.putJSON('prefs', prefs);
    }).catch((e) => { console.error(e); alert('Speichern fehlgeschlagen: ' + (e instanceof Error ? e.message : e)); });
    return this.saving;
  }

  get persons(): Person[] { return this.data ? alive(this.data.persons).sort((a, b) => a.name.localeCompare(b.name, 'de')) : []; }
  person(id: string | undefined) { return this.persons.find((p) => p.id === id); }

  /** Ausgewählte Person für die Reiter Impfungen, Werte, Vorsorge. */
  get selected(): Person | undefined { return this.person(this.prefs.personId) ?? this.persons[0]; }
  select(id: string) { this.prefs.personId = id; void this.persist(); this.emit(); }

  list<T extends Rec>(c: Collection): T[] { return this.data ? alive(this.data[c] as unknown as T[]) : []; }

  async upsert<T extends Rec>(c: Collection, rec: Omit<T, 'id' | 'updatedAt'> & Partial<Pick<T, 'id'>>): Promise<T> {
    if (!this.data) throw new Error('gesperrt');
    const full = { ...rec, id: rec.id ?? uid(), updatedAt: Date.now() } as unknown as T;
    const list = this.data[c] as unknown as T[];
    const i = list.findIndex((r) => r.id === full.id);
    if (i >= 0) list[i] = full; else list.push(full);
    await this.persist();
    this.emit();
    return full;
  }

  async upsertMany<T extends Rec>(c: Collection, recs: (Omit<T, 'id' | 'updatedAt'> & Partial<Pick<T, 'id'>>)[], removeIds: string[] = []) {
    if (!this.data) throw new Error('gesperrt');
    const now = Date.now();
    const list = this.data[c] as unknown as T[];
    for (const rec of recs) {
      const full = { ...rec, id: rec.id ?? uid(), updatedAt: now } as unknown as T;
      const i = list.findIndex((r) => r.id === full.id);
      if (i >= 0) list[i] = full; else list.push(full);
    }
    for (const id of removeIds) this.markDeleted(c, id, now);
    await this.persist();
    this.emit();
  }

  private markDeleted(c: Collection, id: string, now: number) {
    const list = this.data![c] as Rec[];
    const i = list.findIndex((r) => r.id === id);
    // Nur ID und Löschvermerk behalten – die Inhalte werden entfernt
    if (i >= 0) list[i] = { id, updatedAt: now, deleted: true, ...('personId' in list[i] ? { personId: (list[i] as any).personId } : {}) } as Rec;
  }

  async remove(c: Collection, id: string) {
    if (!this.data) return;
    const now = Date.now();
    this.markDeleted(c, id, now);
    if (c === 'persons') {
      for (const k of ['vaccinations', 'measurements', 'checkups'] as Collection[]) {
        for (const r of this.data[k] as (Rec & { personId?: string })[]) if (r.personId === id && !r.deleted) this.markDeleted(k, r.id, now);
      }
    }
    await this.persist();
    this.emit();
  }

  // ---------- Excel-Import ----------

  /** Übernimmt einen geprüften Import-Plan (siehe core/xlsximport) in einem Schritt. */
  async applyImport(plan: ImportPlan) {
    if (!this.data) throw new Error('gesperrt');
    const now = Date.now();
    for (const c of COLLECTIONS) {
      const list = this.data[c] as Rec[];
      for (const rec of plan.upserts[c]) {
        const full = { ...rec, updatedAt: now };
        const i = list.findIndex((r) => r.id === full.id);
        if (i >= 0) list[i] = full; else list.push(full);
      }
      for (const id of plan.removals[c]) this.markDeleted(c, id, now);
    }
    if (!this.selected && this.persons.length) this.prefs.personId = this.persons[0].id;
    await this.persist();
    this.emit();
  }

  // ---------- Austausch ----------

  async exportExchange(password: string): Promise<string> {
    if (!this.data) throw new Error('gesperrt');
    return encryptExchange(this.data, password);
  }

  async importExchange(text: string, password: string): Promise<MergeStats> {
    if (!this.data) throw new Error('gesperrt');
    const incoming = await decryptExchange(text, password);
    const { data, stats } = mergeData(this.data, incoming);
    this.data = data;
    this.prefs.lastExchange = Date.now();
    await this.persist();
    this.emit();
    return stats;
  }

  async rememberExchangePassword(pw: string | undefined) { this.prefs.exchangePassword = pw; await this.persist(); }

  async wipe() {
    this.unload();
    await this.vault.wipe();
    this.emit();
  }
}

export const store = new HealthStore();
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
