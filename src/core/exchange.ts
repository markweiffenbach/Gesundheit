// Verschlüsselte Austauschdatei für die Übertragung zwischen zwei iPhones (z. B. per AirDrop).
// Inhalt: alle Datensätze, verschlüsselt mit AES-256-GCM; der Schlüssel wird aus dem Austausch-Passwort
// abgeleitet (PBKDF2-SHA-256, 600.000 Runden). Ohne Passwort ist die Datei nicht lesbar.
// Dokumente (Fotos, PDFs) reisen im selben verschlüsselten Inhalt mit („files“: ID → Base64).
import { HealthData, isHealthData, normalizeData } from './model';

const ROUNDS = 600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export interface ExchangeFile {
  format: 'gesundheit-austausch';
  version: 1;
  createdAt: string;
  kdf: { name: 'PBKDF2-SHA256'; rounds: number; salt: string };
  iv: string;
  data: string;
}

export function b64(u: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type FileMap = Record<string, Uint8Array>;
interface Payload extends HealthData { files?: Record<string, string> }

async function keyFrom(password: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptExchange(data: HealthData, password: string, rounds = ROUNDS, files: FileMap = {}): Promise<string> {
  const payload: Payload = { ...data, files: Object.fromEntries(Object.entries(files).map(([id, bytes]) => [id, b64(bytes)])) };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, rounds);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: enc.encode('gesundheit-austausch-v1') }, key, enc.encode(JSON.stringify(payload))));
  const file: ExchangeFile = { format: 'gesundheit-austausch', version: 1, createdAt: new Date().toISOString().slice(0, 10), kdf: { name: 'PBKDF2-SHA256', rounds, salt: b64(salt) }, iv: b64(iv), data: b64(cipher) };
  return JSON.stringify(file);
}

export class ExchangeError extends Error {
  constructor(readonly reason: 'format' | 'password') { super(reason === 'format' ? 'Das ist keine Austauschdatei der Gesundheits-App.' : 'Falsches Austausch-Passwort.'); }
}

export async function decryptExchange(text: string, password: string): Promise<HealthData> {
  return (await decryptExchangeWithFiles(text, password)).data;
}

export async function decryptExchangeWithFiles(text: string, password: string): Promise<{ data: HealthData; files: FileMap }> {
  let file: ExchangeFile;
  try { file = JSON.parse(text); } catch { throw new ExchangeError('format'); }
  if (file?.format !== 'gesundheit-austausch' || file.version !== 1 || !file.kdf?.salt) throw new ExchangeError('format');
  const rounds = Math.min(Math.max(file.kdf.rounds, 100_000), 5_000_000);
  const key = await keyFrom(password, unb64(file.kdf.salt), rounds);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.iv) as BufferSource, additionalData: enc.encode('gesundheit-austausch-v1') }, key, unb64(file.data) as BufferSource);
  } catch { throw new ExchangeError('password'); }
  const payload = JSON.parse(dec.decode(plain)) as Payload;
  if (!isHealthData(payload)) throw new ExchangeError('format');
  const files: FileMap = {};
  for (const [id, s] of Object.entries(payload.files ?? {})) if (typeof s === 'string') files[id] = unb64(s);
  delete payload.files;
  return { data: normalizeData(payload), files };
}
