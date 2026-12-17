// Austauschdatei zwischen zwei iPhones (z. B. per AirDrop): alle Datensätze, verschlüsselt mit dem
// Austausch-Passwort. Dokumente (Fotos, PDFs) reisen im selben verschlüsselten Inhalt mit („files“: ID → Base64).
// Die Verschlüsselung steckt im gemeinsamen Baustein src/shared/sealed.ts.
import { ExchangeError, EXCHANGE_ROUNDS, b64, openJSON, sealJSON, unb64 } from '../shared/sealed';
import { HealthData, isHealthData, normalizeData } from './model';

export { ExchangeError, b64, unb64 };

export type FileMap = Record<string, Uint8Array>;
interface Payload extends HealthData { files?: Record<string, string> }

export function encryptExchange(data: HealthData, password: string, rounds = EXCHANGE_ROUNDS, files: FileMap = {}): Promise<string> {
  const payload: Payload = { ...data, files: Object.fromEntries(Object.entries(files).map(([id, bytes]) => [id, b64(bytes)])) };
  return sealJSON(payload, password, rounds);
}

export async function decryptExchange(text: string, password: string): Promise<HealthData> {
  return (await decryptExchangeWithFiles(text, password)).data;
}

export async function decryptExchangeWithFiles(text: string, password: string): Promise<{ data: HealthData; files: FileMap }> {
  const payload = await openJSON(text, password) as Payload;
  if (!isHealthData(payload)) throw new ExchangeError('format');
  const files: FileMap = {};
  for (const [id, s] of Object.entries(payload.files ?? {})) if (typeof s === 'string') files[id] = unb64(s);
  delete payload.files;
  return { data: normalizeData(payload), files };
}
