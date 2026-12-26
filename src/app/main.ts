// Einstieg: Sperre, Einrichtung, Reiter-Navigation.
import { h, icon } from './dom';
import { message, store } from './store';
import { Page, isExternalUIOpen, revokeAllURLs, setNavigator } from './ui';
import { VaultError } from '../shared/vault';
import { checkupsPage } from './views/checkups';
import { dataPage, setOnWiped } from './views/data';
import { overviewPage, setTabSwitcher } from './views/overview';
import { recordsPage } from './views/records';
import { vaccinesPage } from './views/vaccines';
import { valuesPage } from './views/values';
import { requestPersistence } from '../shared/persist';

type Tab = 'overview' | 'vaccines' | 'values' | 'checkups' | 'records' | 'data';
const TABS: { id: Tab; label: string; icon: string; page: () => Page }[] = [
  { id: 'overview', label: 'Übersicht', icon: 'heart', page: overviewPage },
  { id: 'vaccines', label: 'Impfungen', icon: 'syringe', page: vaccinesPage },
  { id: 'values', label: 'Werte', icon: 'drop', page: valuesPage },
  { id: 'checkups', label: 'Vorsorge', icon: 'stethoscope', page: checkupsPage },
  { id: 'records', label: 'Akte', icon: 'folder', page: recordsPage },
  { id: 'data', label: 'Daten', icon: 'doc', page: dataPage },
];

const root = document.getElementById('app')!;
let screen: 'boot' | 'setup' | 'locked' | 'app' = 'boot';
let tab: Tab = 'overview';
const stacks: Record<Tab, Page[]> = { overview: [], vaccines: [], values: [], checkups: [], records: [], data: [] };
let lockMessage: string | null = null;
/** Passwortfelder bei der Einrichtung offen (bleiben es auch nach einer Meldung und dem Neuzeichnen). */
let setupPasswordOpen = false;
let busy = false;
let dirty = false;
const scrollPositions = new Map<string, number>();

// ---------- Rendering ----------

function currentPage(): Page {
  const stack = stacks[tab];
  if (!stack.length) stack.push(TABS.find((t) => t.id === tab)!.page());
  return stack[stack.length - 1];
}

function render(force = false) {
  if (screen === 'app' && !force) {
    // Nicht neu zeichnen, während jemand tippt – sonst geht der Fokus verloren
    const a = document.activeElement;
    if (a && root.contains(a) && ((a instanceof HTMLInputElement && !['range', 'checkbox', 'date', 'file'].includes(a.type)) || a instanceof HTMLTextAreaElement)) {
      dirty = true;
      return;
    }
  }
  dirty = false;
  const main = root.querySelector('main');
  if (main) scrollPositions.set(main.dataset.page ?? '', main.scrollTop);
  if (screen === 'boot') root.replaceChildren(h('div', { class: 'center-screen', role: 'main' }, h('span', { class: 'spinner' })));
  else if (screen === 'setup') root.replaceChildren(setupScreen());
  else if (screen === 'locked') root.replaceChildren(lockScreen());
  else if (!store.data) root.replaceChildren(h('div', { class: 'center-screen', role: 'main' }, h('span', { class: 'spinner' })));
  else {
    const page = currentPage();
    root.replaceChildren(appShell(page));
    const newMain = root.querySelector('main');
    if (newMain) newMain.scrollTop = scrollPositions.get(pageKey(page)) ?? 0;
  }
}

const pageKey = (p: Page) => `${tab}:${stacks[tab].length}:${p.id}`;
document.addEventListener('focusout', () => { setTimeout(() => { if (dirty) render(); }, 0); });

function appShell(page: Page): HTMLElement {
  const stack = stacks[tab];
  const canGoBack = stack.length > 1;
  const large = page.large && !canGoBack;
  const header = h('header', { class: `topbar ${large ? 'large' : ''}` },
    h('div', { class: 'topbar-row' },
      h('div', { class: 'tb-left' }, canGoBack ? h('button', { class: 'back-button', onclick: pop }, icon('back'), h('span', null, stack[stack.length - 2].title)) : null),
      h('div', { class: 'tb-title' }, large ? '' : page.title),
      h('div', { class: 'toolbar' }, ...(page.toolbar?.() ?? []))),
    large ? h('h1', { class: 'title-large' }, page.title) : null);
  const main = h('main', { 'data-page': pageKey(page) }, page.render());
  const nav = h('nav', { class: 'tabbar' }, ...TABS.map((t) => h('button', {
    class: t.id === tab ? 'active' : '',
    onclick: () => {
      if (t.id === tab) stacks[tab] = stacks[tab].slice(0, 1);
      tab = t.id;
      render(true);
    },
  }, icon(t.icon), h('span', null, t.label))));
  return h('div', { class: 'shell' }, header, main, nav);
}

function push(page: Page) {
  const main = root.querySelector('main');
  if (main) scrollPositions.set(main.dataset.page ?? '', main.scrollTop);
  stacks[tab].push(page);
  scrollPositions.delete(`${tab}:${stacks[tab].length}:${page.id}`);
  render(true);
}
function pop() {
  if (stacks[tab].length > 1) stacks[tab].pop();
  render(true);
}

setNavigator(push, pop, () => render(true));
setTabSwitcher((t) => { tab = t as Tab; stacks[tab] = stacks[tab].slice(0, 1); render(true); });
setOnWiped(() => { for (const t of Object.keys(stacks) as Tab[]) stacks[t] = []; tab = 'overview'; screen = 'setup'; render(true); });
store.subscribe(() => { if (screen === 'app') render(); });

// ---------- Einrichtung & Sperre ----------

function setupScreen(): HTMLElement {
  const passwordBox = h('div', { class: 'stack', hidden: !setupPasswordOpen });
  const pw1 = h('input', { type: 'password', class: 'text', placeholder: 'Passwort (mind. 8 Zeichen)', autocomplete: 'new-password' }) as HTMLInputElement;
  const pw2 = h('input', { type: 'password', class: 'text', placeholder: 'Passwort wiederholen', autocomplete: 'new-password' }) as HTMLInputElement;
  // Eingabefehler direkt bei den Feldern melden, ohne neu zu zeichnen – sonst wäre das Eingetippte weg.
  const pwError = h('p', { class: 'error center', role: 'alert', hidden: true });
  const reject = (text: string, field: HTMLInputElement) => { pwError.textContent = text; pwError.hidden = false; field.focus(); };
  passwordBox.append(pw1, pw2, pwError, h('button', { class: 'primary', onclick: async () => {
    if (pw1.value.length < 8) { reject('Das Passwort muss mindestens 8 Zeichen haben.', pw1); return; }
    if (pw1.value !== pw2.value) { reject('Die Passwörter stimmen nicht überein.', pw2); return; }
    pwError.hidden = true;
    await withBusy(async () => { await store.vault.setUpWithPassword(pw1.value); await enterApp(); });
  } }, 'Mit Passwort schützen'));
  return h('div', { class: 'lock-screen', role: 'main' },
    h('div', { class: 'lock-hero' }, icon('heart', 'icon hero')),
    h('h1', null, 'Gesundheit'),
    h('p', { class: 'sub center' }, 'Impfungen, Blutwerte und Vorsorge – einmal einrichten: Die Daten werden auf diesem iPhone verschlüsselt gespeichert und nur mit Face ID (oder einem Passwort) geöffnet.'),
    securityList(),
    lockMessage ? h('p', { class: 'error center' }, lockMessage) : null,
    h('div', { class: 'grow' }),
    h('button', { class: 'primary', disabled: busy, onclick: () => withBusy(async () => {
      try {
        await store.vault.setUpWithPasskey();
        await enterApp();
      } catch (e) {
        if (e instanceof VaultError && e.reason === 'prf-unsupported') {
          lockMessage = 'Dieses Gerät kann Face ID nicht zum Verschlüsseln nutzen (ab iOS 18 möglich). Bitte stattdessen ein Passwort festlegen.';
          setupPasswordOpen = true;
          render();
        } else throw e;
      }
    }) }, icon('face'), ' Mit Face ID schützen'),
    setupPasswordOpen ? null : h('button', { class: 'text-button', onclick: (e: Event) => {
      setupPasswordOpen = true;
      passwordBox.hidden = false;
      (e.currentTarget as HTMLElement).remove();
      pw1.focus();
    } }, 'Stattdessen ein Passwort verwenden'),
    passwordBox);
}

function securityList(): HTMLElement {
  return h('div', { class: 'card stack small' },
    h('div', { class: 'row plain' }, icon('phone', 'icon accent'), 'Daten bleiben nur auf diesem iPhone'),
    h('div', { class: 'row plain' }, icon('lock', 'icon accent'), 'Verschlüsselt mit AES-256, Schlüssel nur per Face ID bzw. Passwort'),
    h('div', { class: 'row plain' }, icon('wifioff', 'icon accent'), 'Kein Upload, kein Server, keine Analyse-Tools'),
    h('div', { class: 'row plain' }, icon('sync', 'icon accent'), 'Austausch mit dem anderen iPhone nur verschlüsselt per AirDrop'));
}

function lockScreen(): HTMLElement {
  const pw = h('input', { type: 'password', class: 'text', placeholder: 'Passwort', autocomplete: 'current-password',
    onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') unlockPassword(); } }) as HTMLInputElement;
  const unlockPassword = () => withBusy(async () => { await store.vault.unlockWithPassword(pw.value); await enterApp(); });
  const view = h('div', { class: 'lock-screen', role: 'main' },
    h('div', { class: 'lock-hero' }, icon('heart', 'icon hero')),
    h('h1', null, 'Gesundheit'),
    h('p', { class: 'sub center' }, 'Eure Daten liegen verschlüsselt nur auf diesem iPhone.'),
    lockMessage ? h('p', { class: 'error center' }, lockMessage) : null,
    h('div', { class: 'grow' }));
  void store.vault.methods().then((m) => {
    if (m.passkey) view.append(h('button', { class: 'primary', disabled: busy, onclick: unlockPasskey }, icon('face'), ' Mit Face ID entsperren'));
    if (m.password) view.append(pw, h('button', { class: m.passkey ? 'secondary' : 'primary', disabled: busy, onclick: unlockPassword }, 'Mit Passwort entsperren'));
  });
  return view;
}

const unlockPasskey = () => withBusy(async () => { await store.vault.unlockWithPasskey(); await enterApp(); });

async function withBusy(fn: () => Promise<void>) {
  if (busy) return;
  busy = true;
  lockMessage = null;
  try {
    await fn();
  } catch (e) {
    if (e instanceof VaultError) {
      lockMessage = e.reason === 'wrong-password' ? 'Falsches Passwort.' : e.reason === 'cancelled' ? 'Entsperren abgebrochen.' : 'Entsperren fehlgeschlagen.';
    } else lockMessage = message(e);
  } finally {
    busy = false;
  }
  render(true);
}

async function enterApp() {
  screen = 'app';
  lockMessage = null;
  void requestPersistence();
  await store.load();
  render(true);
}

function lock() {
  if (screen !== 'app') return;
  store.vault.lock();
  store.unload();
  revokeAllURLs();
  for (const t of Object.keys(stacks) as Tab[]) stacks[t] = [];
  document.querySelectorAll('.modal-backdrop, .toast').forEach((e) => e.remove());
  screen = 'locked';
  render(true);
}

// Beim Verlassen der App sofort sperren; Sichtschutz für den App-Umschalter.
// Ausnahme: Dateiauswahl und Teilen-Menü (AirDrop) gelten nicht als Verlassen.
// Der Sichtschutz wird bei jedem Zeichen von Sichtbarkeit wieder entfernt – iOS meldet beim Öffnen eines Links
// aus einer anderen App nicht immer zuverlässig „sichtbar“, sonst bliebe die Seite leer.
const unshield = () => { if (document.visibilityState !== 'hidden') document.body.classList.remove('shielded'); };
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    document.body.classList.add('shielded');
    if (!isExternalUIOpen()) lock();
  } else unshield();
});
window.addEventListener('pagehide', () => { document.body.classList.add('shielded'); lock(); });
window.addEventListener('pageshow', unshield);
window.addEventListener('focus', unshield);
document.addEventListener('pointerdown', unshield, true);
setInterval(unshield, 1000);

// ---------- Start ----------

function withTimeout<T>(p: Promise<T>, ms: number, text: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(text)), ms))]);
}

function startError(e: unknown) {
  (window as unknown as { __appStarted?: boolean }).__appStarted = true;
  root.replaceChildren(h('div', { class: 'lock-screen', role: 'main' },
    h('div', { class: 'lock-hero' }, icon('alert', 'icon hero')),
    h('h1', null, 'Start fehlgeschlagen'),
    h('p', { class: 'sub center' }, message(e)),
    h('p', { class: 'caption center' }, navigator.userAgent),
    h('div', { class: 'grow' }),
    h('button', { class: 'primary', onclick: () => location.reload() }, 'Neu laden'),
    h('button', { class: 'secondary', onclick: resetProgramFiles }, 'Programmdateien neu laden'),
    h('p', { class: 'caption center' }, '„Programmdateien neu laden“ löscht nur den Offline-Zwischenspeicher der App, nicht eure Gesundheitsdaten.')));
}

async function resetProgramFiles() {
  try {
    for (const r of await navigator.serviceWorker?.getRegistrations?.() ?? []) if (new URL(r.scope).pathname === new URL('./', location.href).pathname) await r.unregister();
    for (const k of await caches.keys()) if (k.startsWith('gesundheit-')) await caches.delete(k);
  } finally { location.reload(); }
}

// ---------- Neue Version ----------

/**
 * Offline-Zwischenspeicher einrichten und neue Versionen sofort holen: Die App prüft beim Start und jedes Mal, wenn sie
 * wieder in den Vordergrund kommt, ob es eine neue Version gibt. Ist sie geladen, wird die Seite neu geladen – im
 * gesperrten Zustand sofort, im entsperrten Zustand erst nach einem Tipp auf „Neu laden“ (damit nichts verloren geht).
 */
function watchForUpdates() {
  const sw = navigator.serviceWorker;
  // Beim allerersten Start übernimmt der Service Worker die Seite – das ist keine neue Version
  let firstInstall = !sw.controller;
  let reloading = false;
  sw.register('./sw.js', { scope: './', updateViaCache: 'none' }).then((reg) => {
    const check = () => { if (document.visibilityState === 'visible') reg.update().catch(() => { /* offline */ }); };
    document.addEventListener('visibilitychange', check);
  }).catch(() => { /* ohne Offline-Cache weiter */ });
  sw.addEventListener('controllerchange', () => {
    if (firstInstall) { firstInstall = false; return; }
    if (reloading) return;
    if (screen !== 'app') { reloading = true; location.reload(); return; }
    if (document.querySelector('.update-toast')) return;
    document.body.append(h('div', { class: 'toast update-toast', role: 'status' }, 'Neue Version verfügbar',
      h('button', { onclick: () => { reloading = true; location.reload(); } }, 'Neu laden')));
  });
}

async function boot() {
  unshield();
  render();
  // Offline-Zwischenspeicher im Hintergrund einrichten – der Start wartet nicht darauf
  if ('serviceWorker' in navigator) watchForUpdates();
  try {
    const setUp = await withTimeout(store.vault.isSetUp(), 8000, 'Der Gerätespeicher (IndexedDB) antwortet nicht. Bitte die App schließen und neu öffnen; im privaten Surfen ist die App nicht nutzbar.');
    screen = setUp ? 'locked' : 'setup';
    (window as unknown as { __appStarted?: boolean }).__appStarted = true;
    render(true);
  } catch (e) {
    startError(e);
  }
}

void boot();
