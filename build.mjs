// Baut die Web-App nach dist/: node build.mjs
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('public', out, { recursive: true });

const common = { bundle: true, minify: true, target: ['safari16'], legalComments: 'none', logLevel: 'warning' };
await build({ ...common, entryPoints: ['src/app/main.ts'], outfile: join(out, 'app.js'), format: 'esm' });

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p); else files.push(relative(out, p).split('\\').join('/'));
  }
};
walk(out);
const hash = createHash('sha256');
for (const f of files.sort()) hash.update(f).update(readFileSync(join(out, f)));
const version = hash.digest('hex').slice(0, 12);
const cached = ['./', ...files.filter((f) => f !== 'index.html').map((f) => './' + f)];
await build({ ...common, entryPoints: ['src/sw.ts'], outfile: join(out, 'sw.js'), format: 'iife',
  define: { __VERSION__: JSON.stringify(version), __FILES__: JSON.stringify(cached) } });
writeFileSync(join(out, 'version.txt'), version + '\n');
console.log(`Gebaut: ${files.length + 1} Dateien, Version ${version}`);
