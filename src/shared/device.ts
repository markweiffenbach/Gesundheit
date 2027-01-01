// GEMEINSAMER BAUSTEIN – identisch in allen Apps (siehe tools/shared.mjs). Nur zusammen ändern.
//
// Wie das Gerät heißt, auf dem die App gerade läuft, und wie dort entsperrt wird: iPhone → Face ID, Mac → Touch ID.
// Nur für Texte. Erkannt wird das Gerät am User-Agent; es wird nichts gespeichert oder übertragen.
import { VaultError } from './vault';

export type DeviceKind = 'iphone' | 'ipad' | 'mac' | 'other';

export interface DeviceText {
  kind: DeviceKind;
  /** „auf diesem iPhone“, „von diesem Mac“ … */
  diesem: string;
  /** Name der Entsperrung. */
  bio: string;
  /** Symbol dazu (src/app/dom.ts). */
  icon: 'face' | 'touch';
  /** Ab wann das Gerät damit verschlüsseln kann. */
  since: string;
}

/** iPads melden sich als Mac, haben aber einen Touchscreen. */
export function deviceKind(userAgent: string, touchPoints: number): DeviceKind {
  if (/iPhone|iPod/.test(userAgent)) return 'iphone';
  if (/iPad/.test(userAgent)) return 'ipad';
  if (/Macintosh/.test(userAgent)) return touchPoints > 1 ? 'ipad' : 'mac';
  return 'other';
}

const TEXT: Record<DeviceKind, Omit<DeviceText, 'kind'>> = {
  iphone: { diesem: 'diesem iPhone', bio: 'Face ID', icon: 'face', since: 'ab iOS 18 möglich' },
  ipad: { diesem: 'diesem iPad', bio: 'Face ID/Touch ID', icon: 'face', since: 'ab iPadOS 18 möglich' },
  mac: { diesem: 'diesem Mac', bio: 'Touch ID', icon: 'touch', since: 'ab macOS 15 mit aktuellem Browser möglich' },
  other: { diesem: 'diesem Gerät', bio: 'Fingerabdruck/Gesicht', icon: 'touch', since: 'nicht jeder Browser unterstützt das' },
};

export const deviceText = (kind: DeviceKind): DeviceText => ({ kind, ...TEXT[kind] });

export const device: DeviceText = deviceText(typeof navigator === 'undefined' ? 'iphone'
  : deviceKind(navigator.userAgent ?? '', navigator.maxTouchPoints ?? 0));

/** So melden Browser, dass die Abfrage nicht möglich war (Speicherfehler gehören nicht dazu). */
const AUTH_ERRORS = ['NotAllowedError', 'AbortError', 'NotSupportedError', 'InvalidStateError', 'SecurityError', 'ConstraintError'];

/**
 * Einrichtung mit Passkey gescheitert: was los ist und wie es weitergeht. null = anderer Fehler.
 * `later`: nachträglich unter „Daten“ eingerichtet – dann gibt es schon ein Passwort.
 */
export function setupProblem(e: unknown, later = false, d: DeviceText = device): string | null {
  const reason = e instanceof VaultError ? e.reason : e instanceof DOMException && AUTH_ERRORS.includes(e.name) ? 'cancelled' : null;
  const button = later ? `${d.bio} einrichten` : `Mit ${d.bio} schützen`;
  if (reason === 'confirm') return `Fast fertig: Es fehlt noch eine Bestätigung. Bitte noch einmal auf „${button}“ tippen${later ? '' : ' – oder unten ein Passwort festlegen'}.`;
  if (reason === 'prf-unsupported') return `Dieses Gerät kann ${d.bio} nicht zum Verschlüsseln nutzen (${d.since}).${later ? '' : ' Bitte stattdessen ein Passwort festlegen.'}`;
  if (reason !== 'cancelled') return null;
  if (d.kind === 'mac') {
    return 'Touch ID hat nicht geklappt. Entweder wurde die Abfrage geschlossen, der Mac hat kein Touch ID (oder ist zugeklappt), '
      + `oder der iCloud-Schlüsselbund ist aus.${later ? '' : ' Am einfachsten hier ein Passwort festlegen.'}`;
  }
  return `${d.bio} wurde abgebrochen. Bitte noch einmal versuchen${later ? '' : ' – oder unten ein Passwort festlegen'}.`;
}

/** Entsperren gescheitert. */
export function unlockProblem(e: VaultError, hasPassword: boolean, d: DeviceText = device): string {
  if (e.reason === 'wrong-password') return 'Falsches Passwort.';
  const other = hasPassword ? ' – oder das Passwort eingeben' : '';
  return e.reason === 'cancelled' ? `${d.bio} wurde abgebrochen. Bitte noch einmal versuchen${other}.` : `Entsperren fehlgeschlagen. Bitte noch einmal versuchen${other}.`;
}
