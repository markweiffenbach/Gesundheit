// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
// Verschlüsselte Austauschdatei für die Übertragung zwischen zwei iPhones (z. B. per AirDrop).
// Inhalt: beliebiges JSON, verschlüsselt mit AES-256-GCM; der Schlüssel wird aus dem Austausch-Passwort
// abgeleitet (PBKDF2-SHA-256, 600.000 Runden). Ohne Passwort ist die Datei nicht lesbar.
import { APP } from '../app/config';

export const EXCHANGE_ROUNDS = 600_000;
const enc = new TextEncoder();
const dec = new TextDecoder();

export interface ExchangeFile {
  format: string;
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

function format(): string {
  if (!APP.exchange) throw new Error('Diese App hat keinen Austausch.');
  return APP.exchange.format;
}

async function keyFrom(password: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: rounds }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export class ExchangeError extends Error {
  constructor(readonly reason: 'format' | 'password') {
    super(reason === 'format' ? `Das ist keine Austauschdatei ${APP.exchange?.label ?? 'dieser App'}.` : 'Falsches Austausch-Passwort.');
  }
}

/** Verschlüsselt einen Inhalt als Austauschdatei (JSON-Text). */
export async function sealJSON(value: unknown, password: string, rounds = EXCHANGE_ROUNDS): Promise<string> {
  const fmt = format();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, rounds);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource, additionalData: enc.encode(fmt + '-v1') }, key, enc.encode(JSON.stringify(value))));
  const file: ExchangeFile = { format: fmt, version: 1, createdAt: new Date().toISOString().slice(0, 10), kdf: { name: 'PBKDF2-SHA256', rounds, salt: b64(salt) }, iv: b64(iv), data: b64(cipher) };
  return JSON.stringify(file);
}

/** Entschlüsselt eine Austauschdatei. Prüfen, ob der Inhalt passt, muss die App selbst. */
export async function openJSON(text: string, password: string): Promise<unknown> {
  const fmt = format();
  let file: ExchangeFile;
  try { file = JSON.parse(text); } catch { throw new ExchangeError('format'); }
  if (file?.format !== fmt || file.version !== 1 || !file.kdf?.salt) throw new ExchangeError('format');
  const rounds = Math.min(Math.max(file.kdf.rounds, 100_000), 5_000_000);
  const key = await keyFrom(password, unb64(file.kdf.salt), rounds);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.iv) as BufferSource, additionalData: enc.encode(fmt + '-v1') }, key, unb64(file.data) as BufferSource);
  } catch { throw new ExchangeError('password'); }
  try { return JSON.parse(dec.decode(plain)); } catch { throw new ExchangeError('format'); }
}
