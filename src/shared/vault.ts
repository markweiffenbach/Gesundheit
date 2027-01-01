// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
//
// Verschlüsselte Ablage auf dem Gerät.
//
// - Alle Daten der App werden mit AES-GCM (256 Bit) verschlüsselt in IndexedDB
//   gespeichert. Der Datenschlüssel liegt nur verpackt (gewrappt) auf dem Gerät.
// - Entpackt wird er mit Face ID / Touch ID über einen Passkey (WebAuthn-Erweiterung „PRF“) oder – als Alternative –
//   mit einem Passwort (PBKDF2, 600.000 Runden). Ohne eines davon sind die gespeicherten Daten nicht lesbar.
// - Beim Sperren wird der Schlüssel aus dem Speicher entfernt.
// - Name der Datenbank und des Passkeys kommen aus src/app/config.ts; sie dürfen sich nie ändern,
//   sonst findet die App die gespeicherten Daten bzw. den Schlüssel nicht mehr.
import { APP } from '../app/config';

const DB_NAME = APP.db;
const STORE = 'kv';
const PBKDF2_ROUNDS = 600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

interface Envelope { iv: Uint8Array; data: Uint8Array }
interface KeyRecord {
  version: 1;
  passkey?: { credentialId: Uint8Array; salt: Uint8Array; wrapped: Envelope };
  password?: { salt: Uint8Array; wrapped: Envelope };
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await openDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result as T);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const getRaw = <T>(key: string) => idb<T | undefined>('readonly', (s) => s.get(key));
const putRaw = (key: string, value: unknown) => idb<unknown>('readwrite', (s) => s.put(value, key));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function aesEncrypt(key: CryptoKey, data: Uint8Array): Promise<Envelope> {
  const iv = random(12);
  return { iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as BufferSource)) };
}

async function aesDecrypt(key: CryptoKey, env: Envelope): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: env.iv as BufferSource }, key, env.data as BufferSource));
}

async function kekFromSecret(secret: BufferSource, salt: Uint8Array, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: salt as BufferSource, info: enc.encode(info) }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function kekFromPassword(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: PBKDF2_ROUNDS }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// ---------- Passkey mit PRF ----------

export async function platformAuthenticatorAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

async function passkeySecret(credentialId: Uint8Array, salt: Uint8Array): Promise<ArrayBuffer> {
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: credentialId as BufferSource, transports: ['internal', 'hybrid'] }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: { prf: { eval: { first: salt as BufferSource } } } as AuthenticationExtensionsClientInputs,
    },
  }) as PublicKeyCredential | null;
  const result = (assertion?.getClientExtensionResults() as any)?.prf?.results?.first as ArrayBuffer | undefined;
  if (!result) throw new VaultError('prf-unsupported');
  return result;
}

export class VaultError extends Error {
  constructor(readonly reason: 'prf-unsupported' | 'cancelled' | 'confirm' | 'wrong-password' | 'no-keys' | 'locked') { super(reason); }
}

function mapAuthError(e: unknown): never {
  if (e instanceof VaultError) throw e;
  if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'AbortError')) throw new VaultError('cancelled');
  throw e;
}

// ---------- Tresor ----------

export class Vault {
  private key: CryptoKey | null = null;

  get isUnlocked() { return this.key !== null; }

  async keys(): Promise<KeyRecord | undefined> { return getRaw<KeyRecord>('keys'); }

  async isSetUp(): Promise<boolean> {
    const k = await this.keys();
    return !!(k && (k.passkey || k.password));
  }

  async methods(): Promise<{ passkey: boolean; password: boolean }> {
    const k = await this.keys();
    return { passkey: !!k?.passkey, password: !!k?.password };
  }

  /** Angelegter Passkey, dessen Schlüssel noch nicht abgeleitet ist (nur bis zum Neuladen der Seite). */
  private pendingCredential: Uint8Array | null = null;
  private confirmAsked = false;

  private async createPasskey(): Promise<Uint8Array> {
    let credential: PublicKeyCredential | null;
    try {
      credential = await navigator.credentials.create({
        publicKey: {
          challenge: random(32),
          rp: { id: location.hostname, name: APP.name },
          user: { id: random(16), name: APP.name, displayName: `${APP.name} (dieses Gerät)` },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
          timeout: 60_000,
          extensions: { prf: {} } as AuthenticationExtensionsClientInputs,
        },
      }) as PublicKeyCredential | null;
    } catch (e) { mapAuthError(e); }
    if (!credential) throw new VaultError('cancelled');
    const ext = credential.getClientExtensionResults() as any;
    if (ext?.prf?.enabled === false) throw new VaultError('prf-unsupported');
    return new Uint8Array(credential.rawId);
  }

  /** Ersteinrichtung mit Passkey (Face ID). Zwei Abfragen: Passkey anlegen, dann Schlüssel ableiten. */
  async setUpWithPasskey(): Promise<void> {
    // Passkey schon angelegt, nur die zweite Abfrage fehlte? Dann keinen weiteren anlegen.
    const credentialId = this.pendingCredential ?? await this.createPasskey();
    this.pendingCredential = credentialId;
    const salt = random(32);
    let secret: ArrayBuffer;
    try { secret = await passkeySecret(credentialId, salt); } catch (e) {
      // Safari erlaubt die zweite Abfrage teils nur nach einem eigenen Klick – der nächste Versuch macht hier weiter.
      if (e instanceof DOMException && e.name === 'NotAllowedError' && !this.confirmAsked) { this.confirmAsked = true; throw new VaultError('confirm'); }
      this.pendingCredential = null;
      this.confirmAsked = false;
      mapAuthError(e);
    }
    this.pendingCredential = null;
    this.confirmAsked = false;
    const kek = await kekFromSecret(secret, salt, APP.passkeyInfo);
    const existing = await this.keys();
    const dataKeyRaw = this.key ? null : random(32);
    const raw = dataKeyRaw ?? await this.exportCurrent(existing);
    const record: KeyRecord = { version: 1, ...(existing ?? {}), passkey: { credentialId, salt, wrapped: await aesEncrypt(kek, raw) } };
    await putRaw('keys', record);
    this.key = await importDataKey(raw);
    this.rawKey = raw;
  }

  async setUpWithPassword(password: string): Promise<void> {
    const salt = random(16);
    const kek = await kekFromPassword(password, salt);
    const existing = await this.keys();
    const raw = this.key ? await this.exportCurrent(existing) : random(32);
    const record: KeyRecord = { version: 1, ...(existing ?? {}), password: { salt, wrapped: await aesEncrypt(kek, raw) } };
    await putRaw('keys', record);
    this.key = await importDataKey(raw);
    this.rawKey = raw;
  }

  /** Nur während entsperrt: Rohschlüssel zum Hinzufügen einer weiteren Entsperr-Methode. */
  private rawKey: Uint8Array | null = null;
  private async exportCurrent(_existing: KeyRecord | undefined): Promise<Uint8Array> {
    if (!this.rawKey) throw new VaultError('locked');
    return this.rawKey;
  }

  async unlockWithPasskey(): Promise<void> {
    const k = await this.keys();
    if (!k?.passkey) throw new VaultError('no-keys');
    let secret: ArrayBuffer;
    try { secret = await passkeySecret(k.passkey.credentialId, k.passkey.salt); } catch (e) { mapAuthError(e); }
    const kek = await kekFromSecret(secret, k.passkey.salt, APP.passkeyInfo);
    const raw = await aesDecrypt(kek, k.passkey.wrapped);
    this.key = await importDataKey(raw);
    this.rawKey = raw;
  }

  async unlockWithPassword(password: string): Promise<void> {
    const k = await this.keys();
    if (!k?.password) throw new VaultError('no-keys');
    const kek = await kekFromPassword(password, k.password.salt);
    let raw: Uint8Array;
    try { raw = await aesDecrypt(kek, k.password.wrapped); } catch { throw new VaultError('wrong-password'); }
    this.key = await importDataKey(raw);
    this.rawKey = raw;
  }

  lock() {
    this.key = null;
    if (this.rawKey) this.rawKey.fill(0);
    this.rawKey = null;
  }

  async put(name: string, data: Uint8Array): Promise<void> {
    if (!this.key) throw new VaultError('locked');
    await putRaw('data:' + name, await aesEncrypt(this.key, data));
  }

  async get(name: string): Promise<Uint8Array | null> {
    if (!this.key) throw new VaultError('locked');
    const env = await getRaw<Envelope>('data:' + name);
    return env ? aesDecrypt(this.key, env) : null;
  }

  async putJSON(name: string, value: unknown) { await this.put(name, enc.encode(JSON.stringify(value))); }
  async getJSON<T>(name: string): Promise<T | null> {
    const d = await this.get(name);
    return d ? JSON.parse(dec.decode(d)) as T : null;
  }

  async remove(name: string) { await idb('readwrite', (s) => s.delete('data:' + name)); }

  /** Namen aller gespeicherten Einträge mit diesem Anfang (z. B. „file:“). */
  async names(prefix: string): Promise<string[]> {
    const keys = await idb<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    return keys.map(String).filter((k) => k.startsWith('data:' + prefix)).map((k) => k.slice(5));
  }

  /** Löscht alle Daten und Schlüssel. */
  async wipe() {
    this.lock();
    await idb('readwrite', (s) => s.clear());
  }
}
