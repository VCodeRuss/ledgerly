// Metadata-only release preparation. No npm install, tag, commit or network action.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const file = name => fileURLToPath(new URL(`../${name}`, import.meta.url));
const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const manifest = read('package.json');
const lock = read('package-lock.json');
const target = '1.2.0';
assert.equal(manifest.name, 'ledgerly');
assert.equal(lock.name, 'ledgerly');
assert.ok(lock.packages?.['']);
assert.ok(['1.1.0', target].includes(manifest.version), 'Unexpected starting app version');
assert.equal(lock.version, manifest.version, 'Root lockfile version differs');
assert.equal(lock.packages[''].version, manifest.version, 'Lockfile root package version differs');
for (const key of ['dependencies','devDependencies','optionalDependencies']) {
  assert.deepEqual(lock.packages[''][key] ?? {}, manifest[key] ?? {}, `Manifest/lockfile ${key} differ`);
}
const dependencySnapshot = JSON.stringify(Object.entries(lock.packages).filter(([key])=>key!==''));
manifest.version = target;
lock.version = target;
lock.packages[''].version = target;
assert.equal(JSON.stringify(Object.entries(lock.packages).filter(([key])=>key!=='')), dependencySnapshot);
const csv = value => { const text = String(value ?? ''); return /[",\r\n]/.test(text) ? `"${text.replaceAll('"','""')}"` : text; };
const rows = Object.entries(lock.packages).filter(([key])=>key.startsWith('node_modules/')).sort(([a],[b])=>a<b?-1:a>b?1:0);
const inventory = ['lockfile_path,version,declared_license,dev_only_flag,optional_flag', ...rows.map(([key, meta])=>[key,meta.version,meta.license ?? '',Boolean(meta.dev),Boolean(meta.optional)].map(csv).join(','))].join('\n')+'\n';
for (const [name, value] of [['package.json',manifest],['package-lock.json',lock]]) {
  const raw = readFileSync(file(name),'utf8');
  const eol = raw.includes('\r\n')?'\r\n':'\n';
  writeFileSync(file(name), (JSON.stringify(value,null,2)+'\n').replaceAll('\n',eol));
}
writeFileSync(file('docs/dependency-license-inventory.csv'), inventory);
console.log(`Ledgerly ${target}: package and lockfile version metadata synchronized; ${rows.length} dependency entries inventoried. No dependency resolutions changed. No tag created.`);
