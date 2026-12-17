// Kennungen dieser App für die gemeinsamen Bausteine (src/shared/). Nie ändern: Daten, Schlüssel
// und ältere Austauschdateien hängen daran.
import type { AppConfig } from '../shared/app';

export const APP: AppConfig = {
  db: 'gesundheit',
  name: 'Gesundheit',
  passkeyInfo: 'gesundheit-passkey',
  exchange: { format: 'gesundheit-austausch', label: 'der Gesundheits-App' },
};
