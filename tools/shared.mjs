// Gemeinsame Bausteine (src/shared/) – in allen fünf Apps identisch.
//
//   node tools/shared.mjs check            prüft, dass src/shared/ zur Prüfsummen-Liste passt (läuft bei npm test)
//   node tools/shared.mjs stamp            Prüfsummen-Liste nach einer gewollten Änderung neu schreiben
//   node tools/shared.mjs sync <App> …     src/shared/, die Liste und dieses Skript in andere Apps kopieren
//                                          (<App> = Ordner mit package.json, z. B. ../notfall oder ../RetirementApp/web)
//
// Ablauf bei einer Änderung: in einer App ändern → stamp → sync in die anderen vier → dort jeweils testen.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'src/shared');
const listFile = join(dir, 'SHARED.sha256');

const files = (d) => readdirSync(d).filter((f) => f.endsWith('.ts')).sort();
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const current = (d) => files(d).map((f) => `${hash(join(d, f))}  ${f}`).join('\n') + '\n';

const [cmd, ...targets] = process.argv.slice(2);
if (cmd === 'check') {
  const want = existsSync(listFile) ? readFileSync(listFile, 'utf8') : '';
  const have = current(dir);
  if (want !== have) {
    console.error('src/shared/ weicht von SHARED.sha256 ab. Gewollt? Dann „node tools/shared.mjs stamp“ und in die anderen Apps „sync“.');
    const w = new Map(want.trim().split('\n').map((l) => l.split('  ').reverse()));
    for (const l of have.trim().split('\n')) { const [h, f] = l.split('  '); if (w.get(f) !== h) console.error('  geändert/neu: ' + f); w.delete(f); }
    for (const f of w.keys()) if (f) console.error('  fehlt: ' + f);
    process.exit(1);
  }
  console.log(`Gemeinsame Bausteine unverändert (${files(dir).length} Dateien).`);
} else if (cmd === 'stamp') {
  writeFileSync(listFile, current(dir));
  console.log('SHARED.sha256 neu geschrieben.');
} else if (cmd === 'sync' && targets.length) {
  for (const t of targets) {
    const app = resolve(t);
    if (!existsSync(join(app, 'package.json')) || !existsSync(join(app, 'src/app/config.ts'))) {
      console.error(`${t}: kein App-Ordner (package.json und src/app/config.ts fehlen).`);
      process.exitCode = 1;
      continue;
    }
    mkdirSync(join(app, 'src/shared'), { recursive: true });
    mkdirSync(join(app, 'tools'), { recursive: true });
    for (const f of [...files(dir), 'SHARED.sha256']) copyFileSync(join(dir, f), join(app, 'src/shared', f));
    copyFileSync(fileURLToPath(import.meta.url), join(app, 'tools/shared.mjs'));
    console.log(`${t}: aktualisiert.`);
  }
} else {
  console.error('Aufruf: node tools/shared.mjs check | stamp | sync <App-Ordner> …');
  process.exit(2);
}
