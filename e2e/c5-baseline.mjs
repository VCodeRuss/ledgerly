// C5: immutable release audits or explicit M3.1 cumulative comparison of a private working-tree snapshot.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { access, lstat, mkdir, mkdtemp, open, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir, platform, arch, release, cpus } from 'node:os';

export const commit = '5425f55bf3f4a168e8b2a68f14393be689bfd5fa';
export const version = '13.5.0';
export const routes = [
  { name: 'transactions', path: '/transactions?period=This%20year', heading: 'Transactions' },
  { name: 'account-detail', path: '/accounts/1', heading: 'Checking' },
];
export const devices = [
  { name: 'desktop', width: 1280, height: 900, dpr: 1, mobile: false, slowdown: 1, rtt: 40, throughput: 10240 },
  { name: 'mobile', width: 412, height: 823, dpr: 1.75, mobile: true, slowdown: 4, rtt: 150, throughput: 1638.4 },
];
export const plan = () => routes.flatMap(route => devices.flatMap(device => [1,2,3].map(run => ({ route, device, run, file: `${route.name}-${device.name}-${run}.json` }))));
// The original evidence was independently reviewed before this targeted repeat.
export const originalEvidenceHashes = Object.freeze({
  "account-detail-desktop-1.json": "82fc0d70129c6bdda5a4467ce621c6ba753256fc4d2f23096b35c2aacc952ac7",
  "account-detail-desktop-2.json": "16d253965c08c29f7a9bf1d71d29a8036d99c5533c59524bc5f7897474268070",
  "account-detail-desktop-3.json": "c8f70367ac54c6293110bb8f905461d988313b3712e43e072beb4c325ed658ec",
  "account-detail-mobile-1.json": "4fc150e0b85b0e3b67cd281e56562a074227cb85013454fed8d0a5d217b7c2aa",
  "account-detail-mobile-2.json": "66480c80fb4b999bc29bcdc3e6c8d22443bafdfa7fad33ea668c734fa345d193",
  "account-detail-mobile-3.json": "c3bd93f11e1d17f95691b84d51faf91f27f0227eeae541d1f23a38d89981b887",
  "metadata.json": "b375c2e89cffaea60d10297adb27a06126cbc99c86d320208bd8d690fcc92efc",
  "summary.json": "f4e5cccfae4fb965cb2c7d0b104cea8d5937431b1fa4f9648cdc83a3db6d2cef",
  "transactions-desktop-1.json": "994910e06bbc0463bd32c38d402651b436f2394cdca73c09be6520c4dd35caa5",
  "transactions-desktop-2.json": "924f15a2e22e4bbe60278e4d2f0fc1d1b248cdd3f39dbfcb1bfb9aef670d45d4",
  "transactions-desktop-3.json": "7550b71ce496050a89d5d9550eb58db345adef65d0167db6b3cda7f89555a472",
  "transactions-mobile-1.json": "cd0c491dee9274df14061567bed1f5ca01c86700eacc8a78f1d359ccb1f12ba1",
  "transactions-mobile-2.json": "aa670879fb6c03eb217f9b6419978e0bdfc0c4efee652d70b2e74e1b0f0f0b15",
  "transactions-mobile-3.json": "795260989234c507795565093c59e097105304608e68f6a9c38cc22da6faf3ce",
  "validated-runs.json": "5dbb8afcd31801981c72e1749d71c1d4af9eb62b7b9b1a84907415392b6d9bcb"
});
export const repeatPlan = () => plan().filter(j=>j.route.name==='transactions' && j.device.name==='mobile');
export function cliArgs(origin, job, output) {
  const d = job.device;
  const url = new URL(job.route.path, origin);
  assert.equal(url.origin, origin);
  return [url.href, ...(d.mobile ? [] : ['--preset=desktop']),
    '--only-categories=performance,accessibility', '--output=json', `--output-path=${output}`,
    '--quiet', '--throttling-method=simulate', `--screenEmulation.mobile=${d.mobile}`,
    '--screenEmulation.disabled=false', `--screenEmulation.width=${d.width}`, `--screenEmulation.height=${d.height}`,
    `--screenEmulation.deviceScaleFactor=${d.dpr}`, `--throttling.cpuSlowdownMultiplier=${d.slowdown}`,
    `--throttling.rttMs=${d.rtt}`, `--throttling.throughputKbps=${d.throughput}`,
    '--extra-headers={"Cookie":"ledgerly_theme=light"}',
    `--chrome-flags=--headless=new --disable-extensions --disable-background-networking --no-first-run --window-size=${d.width},${d.height}`];
}
function numeric(value, label) {
  assert(Number.isFinite(value) && value >= 0, `Invalid ${label}`);
  return value;
}
export function readReport(lhr, origin, job) {
  const expected = new URL(job.route.path, origin).href;
  assert.equal(lhr.lighthouseVersion, version, 'Unexpected Lighthouse version');
  assert(!lhr.runtimeError, 'Lighthouse runtime error');
  assert.equal(lhr.requestedUrl, expected, 'Wrong requested route');
  assert.equal(lhr.finalDisplayedUrl, expected, 'Wrong final route or redirect');
  const c = lhr.configSettings, d = job.device;
  assert.equal(c.formFactor, d.name);
  assert.equal(c.throttlingMethod, 'simulate');
  for (const [key, value] of Object.entries({ width: d.width, height: d.height, deviceScaleFactor: d.dpr, mobile: d.mobile, disabled: false })) assert.equal(c.screenEmulation[key], value, `Wrong screen setting: ${key}`);
  for (const [key, value] of Object.entries({ cpuSlowdownMultiplier: d.slowdown, rttMs: d.rtt, throughputKbps: d.throughput })) assert.equal(c.throttling[key], value, `Wrong throttling setting: ${key}`);
  assert.equal(c.disableStorageReset, false, 'Storage reset not enabled');
  assert.equal(Object.entries(c.extraHeaders??{}).find(([k])=>k.toLowerCase()==='cookie')?.[1], 'ledgerly_theme=light', 'Missing synthetic theme preference');
  const score = name => { const v = numeric(lhr.categories?.[name]?.score, name); assert(v <= 1); return Math.round(v * 100); };
  const metric = name => { const a = lhr.audits?.[name]; assert(a && !a.errorMessage && a.scoreDisplayMode !== 'error', `Unavailable ${name}`); return numeric(a.numericValue, name); };
  const requests = lhr.audits?.['network-requests']?.details?.items;
  assert(Array.isArray(requests) && requests.length > 0, 'Missing network inventory');
  assert(requests.some(r => r.url === expected && r.statusCode === 200), 'Missing successful document request');
  assert(!requests.some(r => { try { const u = new URL(r.url); return ['http:', 'https:'].includes(u.protocol) && (u.origin !== origin || (u.pathname.startsWith('/api/') && r.statusCode >= 400)); } catch { return true; } }), 'Unexpected network origin or API failure');
  const required = job.route.name === 'transactions' ? ['/api/ff/v1/transactions'] : ['/api/ff/v1/accounts/1','/api/ff/v1/accounts/1/transactions'];
  for(const path of required)assert(requests.some(r=>new URL(r.url).pathname===path && r.statusCode===200 && r.finished===true),'Missing completed activity read: '+path);
  const scripts=requests.filter(r=>r.resourceType==='Script');
  assert(scripts.every(r=>Number.isFinite(r.transferSize)&&r.transferSize>=0),'Invalid script transfer sizes');
  const ua=lhr.environment?.hostUserAgent??lhr.userAgent;
  assert(typeof ua==='string' && ua.length>0,'Missing browser identity');
  return { file: job.file, route: job.route.name, device: d.name, run: job.run,
    performance: score('performance'), accessibility: score('accessibility'),
    fcpMs: metric('first-contentful-paint'), lcpMs: metric('largest-contentful-paint'),
    speedIndexMs: metric('speed-index'), tbtMs: metric('total-blocking-time'), cls: metric('cumulative-layout-shift'),
    scriptTransferBytes:scripts.reduce((n,r)=>n+r.transferSize,0), networkRequests:requests.length,
    benchmarkIndex: numeric(lhr.environment?.benchmarkIndex, 'benchmark index'),
    userAgent: ua, warnings: lhr.runWarnings ?? [] };
}
export const candidateMobilePlan = () => plan().filter(j=>j.device.name==='mobile');
export const m32AccountRepeatPlan = () => plan().filter(j=>j.route.name==='account-detail' && j.device.name==='mobile');
export function summarize(rows, repeat=false, candidateMobile=false, m32AccountRepeat=false) {
  const jobs=m32AccountRepeat?m32AccountRepeatPlan():candidateMobile?candidateMobilePlan():repeat?repeatPlan():plan();
  assert.equal(rows.length, jobs.length, `${jobs.length} valid runs required`);
  assert.equal(new Set(rows.map(r => r.file)).size, jobs.length, 'Duplicate reports');
  assert(jobs.every(p => rows.some(r => r.file === p.file && r.route === p.route.name && r.device === p.device.name && r.run === p.run)), 'Unexpected route/device/run');
  assert.equal(new Set(rows.map(r=>r.userAgent)).size,1,'Browser changed between runs');
  const median = values => [...values].sort((a,b) => a-b)[1];
  return routes.flatMap(route => devices.filter(device=>jobs.some(j=>j.route.name===route.name&&j.device.name===device.name)).map(device => {
    const group = rows.filter(r => r.route === route.name && r.device === device.name);
    assert.equal(group.length, 3);
    assert.equal(new Set(group.map(r => r.userAgent)).size, 1, 'Browser changed within series');
    const fields = ['performance','accessibility','fcpMs','lcpMs','speedIndexMs','tbtMs','cls','benchmarkIndex','scriptTransferBytes','networkRequests'];
    return { route: route.name, device: device.name, runs: group.map(r=>r.performance),
      ...Object.fromEntries(fields.map(k=>[k,median(group.map(r=>r[k]))])),
      scoreSpread: Math.max(...group.map(r=>r.performance))-Math.min(...group.map(r=>r.performance)),
      reviewNoise: Math.max(...group.map(r=>r.performance))-Math.min(...group.map(r=>r.performance))>5 };
  }));
}
const sha = value => createHash('sha256').update(value).digest('hex');
// Match the JSON representation used in the original evidence. Do not ignore
// package versions, integrity values, or the independent lockfile hash.
export function toolPackageInventory(packages) {
  return Object.fromEntries(Object.entries(packages).map(([k,v])=>[k,{
    ...(v.version===undefined?{}:{version:v.version}),
    ...(v.integrity===undefined?{}:{integrity:v.integrity}),
  }]));
}
export function verifyFailedRepeat(summary, files) {
  assert.equal(summary.complete,false,'Previous repeat was not an incomplete attempt');
  assert.equal(summary.commit,commit,'Previous repeat used a different release');
  assert.equal(summary.runs,0,'Previous repeat contains measured runs');
  assert.equal(summary.unexpectedUpstream,0,'Previous repeat contacted upstream');
  assert(typeof summary.error==='string' && summary.error.startsWith('Repeat differs from reviewed baseline: toolPackages'),'Unexpected previous failure; review before retry');
  assert(!files.includes('validated-runs.json') && !files.some(f=>/^(transactions|account-detail)-(desktop|mobile)-[123](\.json|-lighthouse\.log)$/.test(f)),'Prior repeat contains audit evidence; review before retry');
}
export function compareRepeatMetadata(prior,current,phase) {
  const fields={environment:['commit','packageVersion','lighthouseVersion','mode','node','os','architecture','osRelease','cpuModel','cpuCount','ownerConditions','theme','fixture','applicationLockSha256','routes','devices'],tools:['lighthouseLockSha256','toolPackages'],browser:['browserVersion','preflight']}[phase];
  assert(fields,'Unknown comparison phase');
  for(const k of fields){assert(prior[k]!==undefined && current[k]!==undefined,`Missing comparable metadata: ${k}`);assert.deepEqual(current[k],prior[k],`Repeat differs from reviewed baseline: ${k}`);}
}
export async function verifyOriginalEvidence(dir){
  for(const [name,hash] of Object.entries(originalEvidenceHashes))assert.equal(sha(await readFile(join(dir,name))),hash,`Reviewed original evidence mismatch: ${name}`);
  const metadata=await json(join(dir,'metadata.json'));
  const rows=await json(join(dir,'validated-runs.json'));
  const summary=await json(join(dir,'summary.json'));
  assert.equal(summary.complete,true);assert.equal(summary.commit,commit);assert.equal(summary.unexpectedUpstream,0);
  const medians=summarize(rows);assert.deepEqual(medians,summary.medians);
  assert.deepEqual(medians.filter(m=>m.reviewNoise).map(m=>[m.route,m.device]),[['transactions','mobile']]);
  return {metadata,rows,summary};
}

// Reviewed corrected repeat is retained too; it never replaces the original medians.
export const correctedEvidenceHashes = Object.freeze({
  "metadata.json": "f3542cc458e857309cb24c66ad6dd285cb3d752991fdcf11deff2cf5a4298162",
  "summary.json": "f8d7f3abe422b8538b6d46cc94bce0e54466a11b6a05993c8fb96f5d6d43a3f6",
  "transactions-mobile-1.json": "ad9fb6ccaa3b637e91518cef6c6b0f7526dd55d5e2960db91c6e483b01c49cfb",
  "transactions-mobile-2.json": "92a32b89c875c8bea71911a32f89c4da39244158de36d5d86e59a584bd1e5473",
  "transactions-mobile-3.json": "4726eb0a799b8c86369b1b88608fad224b3f0fe83ec053ba977864332794aa6d",
  "validated-runs.json": "4cadca02cb314513bc968e86891f084df51f8b959411634143540ba70730a3e4"
});
export const expectedCandidateFiles = Object.freeze({
  "lib/firefly/reconciliation-model.ts": "bab74597956b5fdceb9bbcbe2d9f49f662543336a3a20bb3b4ba6e3f8b1dea78",
  "lib/firefly/reconciliation-api.ts": "92d2f8b674d1dfb1b6fdd2b15cd155967d9f71805cd6afd63a874b26aa084585",
  "lib/firefly/proxy-input.ts": "23492acc8063fcfdf3c6bb256e348afcd7b561e297ff5d2c334eef318e388508",
  "app/(workspace)/accounts/[id]/page.tsx": "9c47f9aeff6737ff6720c2a68f3186d590102364cebed5a8d201f4d96cf0756f",
  "components/features/accounts/account-detail.tsx": "60cdd1b91939572163e2cad48fd7ab55cc4e86e32174d6b9f7545ba11cfa68a6",
  "components/features/accounts/reconciliation-preview.tsx": "b79dd24c22e8fa8aba7bcfb067e1412c23a212eee3b521eccf74b776c076993b",
  "lib/firefly/reconciliation-view.ts": "f9443b6b2d71d02f423f1c9943c3c5659078193131d039399b136cce00072a34"
});
export const sourceInputs = ['app','components','lib','mocks','tests','scripts/check-user-copy.mjs','package.json','package-lock.json','next.config.ts','tsconfig.json','postcss.config.mjs','proxy.ts','eslint.config.mjs','vitest.config.mts'];
const textBytes = value => Buffer.from(value.toString('utf8').replace(/\r\n/g,'\n'));
export function verifyCandidateSource(files) {
  for(const [name,hash] of Object.entries(expectedCandidateFiles)) {
    assert.equal(files[name],hash,`Missing or different M3.1 source: ${name}`);
  }
}
export async function captureSource(root, dest, inputs=sourceInputs) {
  const manifest={}; const normalized={};
  async function visit(name){
    const src=join(root,name), stat=await lstat(src);
    assert(!stat.isSymbolicLink(),`Symbolic link in source: ${name}`);
    const leaf=basename(name);
    assert(!leaf.startsWith('.') || leaf==='.gitkeep',`Unexpected hidden source entry: ${name}`);
    if(stat.isDirectory()){
      assert(!/^(?:node_modules|db_data|uploads|backups|next_cache|local-volumes)$/i.test(leaf),`Unexpected generated/private directory: ${name}`);
      await mkdir(join(dest,name),{recursive:true});
      for(const child of (await readdir(src)).sort())await visit(`${name}/${child}`);
    }else{
      assert(stat.isFile() && (leaf==='.gitkeep'||/\.(?:tsx?|mts|mjs|css|json|yaml|md)$/i.test(leaf)),`Unexpected non-source file: ${name}`);
      const data=await readFile(src);
      await mkdir(dirname(join(dest,name)),{recursive:true});
      await writeFile(join(dest,name),data,{flag:'wx'});
      manifest[name]=sha(data);normalized[name]=sha(textBytes(data));
    }
  }
  for(const input of inputs)await visit(input);
  return {manifest,normalized};
}
// Preserve exact release bytes for unchanged demo inputs and app dependencies. A real change is a blocker.
export async function retainComparableInputs(releaseSource,candidateSource,candidateManifest){
  const releaseMocks=await readdir(join(releaseSource,'mocks'));
  assert.deepEqual((await readdir(join(candidateSource,'mocks'))).sort(),releaseMocks.sort(),'Demo fixture inventory changed');
  for(const name of [...releaseMocks.map(f=>`mocks/${f}`),'package.json','package-lock.json']){
    const original=await readFile(join(releaseSource,name)),current=await readFile(join(candidateSource,name));
    assert(textBytes(original).equals(textBytes(current)),`Noncomparable fixture/dependency input: ${name}`);
    await writeFile(join(candidateSource,name),original);
    candidateManifest[name]=sha(original);
  }
}
export async function verifyCorrectedEvidence(dir,prior){
  for(const [name,hash] of Object.entries(correctedEvidenceHashes))assert.equal(sha(await readFile(join(dir,name))),hash,`Reviewed repeat evidence mismatch: ${name}`);
  const metadata=await json(join(dir,'metadata.json')),rows=await json(join(dir,'validated-runs.json')),summary=await json(join(dir,'summary.json'));
  assert.equal(summary.complete,true);assert.equal(summary.commit,commit);assert.equal(summary.unexpectedUpstream,0);
  assert.deepEqual(metadata.repeatOf,originalEvidenceHashes);
  for(const phase of ['environment','tools','browser'])compareRepeatMetadata(prior.metadata,metadata,phase);
  assert.deepEqual(summarize(rows,true),summary.medians);
  assert.deepEqual(repeatPlan().map(j=>j.file),rows.map(r=>r.file));
  for(const job of repeatPlan())assert.deepEqual(readReport(await json(join(dir,job.file)),metadata.origin,job),rows.find(r=>r.file===job.file));
  assert.deepEqual(summary.originalMobile,prior.summary.medians.find(m=>m.route==='transactions'&&m.device==='mobile'));
  return summary.medians[0];
}
export function compareCandidateMetadata(prior,current,phase,measurement='M3.1e.3 working-tree snapshot'){
  assert.equal(current.referenceCommit,commit,'Wrong C5 reference');
  assert.equal(current.measurement,measurement);
  assert.match(current.commit,/^[0-9a-f]{40}$/,'Missing current HEAD');
  assert.match(current.snapshotSha256,/^[0-9a-f]{64}$/,'Missing candidate snapshot');
  compareRepeatMetadata({...prior,commit:current.commit},current,phase);
}
export function compareMedians(original,current){
  assert.equal(original.length,4);assert.equal(current.length,4);
  const fields=['performance','accessibility','fcpMs','lcpMs','tbtMs','cls','scriptTransferBytes','networkRequests','benchmarkIndex'];
  return routes.flatMap(route=>devices.map(device=>{
    const select=series=>{const rows=series.filter(r=>r.route===route.name&&r.device===device.name);assert.equal(rows.length,1);return rows[0];};
    const before=select(original),after=select(current);
    const delta=Object.fromEntries(fields.map(k=>[k,numeric(after[k],k)-numeric(before[k],k)]));
    const review=[];
    if(delta.performance < -5)review.push('performance-drop-over-five');
    if(after.reviewNoise)review.push('repeat-noisy-current-series');
    if(after.accessibility<95||delta.accessibility<0)review.push('accessibility-review');
    if(after.cls>0.1)review.push('cls-over-budget');
    if(delta.scriptTransferBytes>10240)review.push('script-transfer-growth-review-not-gzip-measurement');
    return {route:route.name,device:device.name,baseline:before.performance,current:after.performance,delta,review,baselineNoise:before.reviewNoise,belowPerformanceGoal:after.performance<90};
  }));
}

// Immutable first current-build comparison, reviewed from the uploaded raw evidence.
export const candidateComparisonHashes = Object.freeze({
  "account-detail-desktop-1.json": "e42f5cb181f1f784a3a12dac25315872542be39b4fe5b81a0ae85ee4216f74e7",
  "account-detail-desktop-2.json": "61ae08cfda2f7915cb06aadf72dc8daaa0af880e12847ff38d14ab7124f237bb",
  "account-detail-desktop-3.json": "92c99f151a566e2d16340c05273ce9c61958334dd6404613b7b7ae60a0c604b7",
  "account-detail-mobile-1.json": "55ea48cc2e9e98be06be15393532ca475139df550fbeb1432422dfdebee4fb5d",
  "account-detail-mobile-2.json": "547b4300ba0638724354a6d7160f6318cc76ec0cf2b12c4fb0e34517b0d5885e",
  "account-detail-mobile-3.json": "9c75c42ae3c4f1c8cd5a8a7646f4eb10e3fd2f7a0702f9ca6a428fdb8a40297c",
  "metadata.json": "4e3cd296291d456f9374a0c96842c3abd01d019436ef3f7493eac304f63b8631",
  "summary.json": "e78505c34e74d78d0f1b58ff42e3b6a840cbee02a8f9c7154a4592ddcfed5dd1",
  "transactions-desktop-1.json": "0487a09628d71e2237a2e67b1e8883ec3b90202d1622533a23820ad7621dc705",
  "transactions-desktop-2.json": "366ea33b098caddb9e8a9253fdb9fd9ee2348672eef2ce618a0ed224a9e84a65",
  "transactions-desktop-3.json": "30d8c59cec90e98a7b7cc7803937c46d38f4853a65bdabb915214fb1501e5abb",
  "transactions-mobile-1.json": "1e4a854c895215147b14c4642fde72fbac9bccb54ae4d5fad43692c88827ea6f",
  "transactions-mobile-2.json": "a0339402fa5b355904d56fa79db240d3021b9e9f5bd72a5c16aa897177d9dd14",
  "transactions-mobile-3.json": "00f86fed309edeec42aa6aa361a2d11a4c041f95231338b41866a90582ae6047",
  "validated-runs.json": "5bcc794a3128bda8de7ab0db10d71b5e7d557eaa8f50d269357613397f8625b9"
});
export function verifySameCandidate(prior,current) {
  for(const k of ['commit','referenceCommit','measurement','snapshotSha256','snapshotFiles','originalEvidence','correctedEvidence']){
    assert(prior[k]!==undefined && current[k]!==undefined,`Missing candidate repeat identity: ${k}`);
    assert.deepEqual(current[k],prior[k],`Candidate repeat source differs: ${k}`);
  }
  assert.equal(sha(JSON.stringify(current.snapshotFiles)),current.snapshotSha256,'Candidate snapshot digest mismatch');
}
export async function verifyCandidateComparison(dir,prior,correctedMedian){
  for(const [name,hash] of Object.entries(candidateComparisonHashes))assert.equal(sha(await readFile(join(dir,name))),hash,`Reviewed comparison evidence mismatch: ${name}`);
  const metadata=await json(join(dir,'metadata.json')),rows=await json(join(dir,'validated-runs.json')),summary=await json(join(dir,'summary.json'));
  assert.equal(summary.complete,true);assert.equal(summary.runs,12);assert.equal(summary.unexpectedUpstream,0);
  verifySameCandidate(metadata,metadata);
  assert.equal(summary.commit,metadata.commit);assert.equal(summary.snapshotSha256,metadata.snapshotSha256);
  assert.deepEqual(metadata.originalEvidence,originalEvidenceHashes);assert.deepEqual(metadata.correctedEvidence,correctedEvidenceHashes);
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior.metadata,metadata,phase);
  assert.deepEqual(plan().map(j=>j.file),rows.map(r=>r.file));
  for(const job of plan())assert.deepEqual(readReport(await json(join(dir,job.file)),metadata.origin,job),rows.find(r=>r.file===job.file));
  assert.deepEqual(summarize(rows),summary.medians);
  assert.deepEqual(compareMedians(prior.summary.medians,summary.medians),summary.comparison);
  assert.deepEqual(summary.correctedMobileReference,correctedMedian);
  assert.deepEqual(summary.medians.filter(m=>m.reviewNoise).map(m=>[m.route,m.device]),[['transactions','mobile'],['account-detail','mobile']]);
  return {metadata,rows,summary};
}
export function compareMobileRepeat(original,first,rows){
  const medians=summarize(rows,false,true);
  // Desktop values retained from first candidate; mobile values only from this repeat.
  // Keep both series and their review triggers visible, not a best-of selection.
  assert.equal(first.length,4);
  const combined=first.map(m=>m.device==='mobile'?medians.find(r=>r.route===m.route):m);
  return {medians,combined,comparison:compareMedians(original,combined),firstComparison:compareMedians(original,first)};
}
// M3.2f: pinned delivered source, immutable M3.1 context, separate cumulative evidence.
export const m32Measurement = 'M3.2f working-tree snapshot';
export const m32ExpectedFiles = Object.freeze({
  "lib/firefly/reconciliation-flag-plan.ts": "5349a64628aea9ec37c71bc07851750f7d06f73c9732af616cdb3b2060aac273",
  "lib/firefly/reconciliation-api.ts": "00623900b90355d3eebcbb72625d97d3d063b2714bf2b4bb84da9fd2d11c107d",
  "lib/firefly/reconciliation-preflight.ts": "7b5045151de93cc806cd126c8c4034398a9f5c9a5ecbeace15d32d2377a1221d",
  "lib/firefly/reconciliation-preflight-api.ts": "b5cb9eb3d4eb07b8e0191b0bd280716fff956d0265f267271860d724a04ef560",
  "tests/reconciliation-preflight-api.test.ts": "f1c210e7cf32658e2d209816efc724d38089a42ca673e3abcb12ae2e527aec58",
  "tests/fixtures/reconciliation-flag-group.json": "500717230dc1d9834762b33063e9165fbf984e26c98c9a69e511c409cfaa6a07",
  "lib/firefly/reconciliation-execution.ts": "cb9ead8426ab52c2bc1166072d6d481fdd1d296f419db8618c69cb616812a51b",
  "lib/firefly/reconciliation-test-gate.ts": "a8cf351d1f4d85fbca53af41d7f19f16d8841f8f13110e0095ffbe44d16f7e2d",
  "lib/firefly/reconciliation-journal.ts": "7f8ae81d8e283330f4684cd67c0460cdd01dd7173c3fda10df69bfa0eb02efa0",
  "app/api/reconciliation/flag/route.ts": "ef2ed7b583a68853670608d96442cf7ea536bf8001d296d02bf3886793547660",
  "app/(workspace)/accounts/[id]/page.tsx": "d32253ef14c135bbebba39196312a48275254e958130a879c9fd6e26157a826c",
  "components/features/accounts/account-detail.tsx": "acda1dfe2adc3ce47612e9ed10122911e53a95e710644a242631a9423b980164",
  "components/features/accounts/reconciliation-preview.tsx": "0c3a23dda56bf45f1833453af74b283b5f9450a0ed13a79058ee82f5c25257a0",
  "components/features/accounts/reconciliation-apply.tsx": "777036ba038267e6e3d3a37488ca78de071dd7fcc06a64b30e954dff5e58d987",
  "tests/reconciliation-flag-route.test.ts": "270ba981d43cfaaba5a382dcb2ef16ce34ccdd52a7859c2ed4bf0a58c8f0fd4e"
});
export const m31MobileHashes = Object.freeze({
  "account-detail-mobile-1.json": "3ef200c0b7495d545d66355c3c76f7ab4058d4a48534c67b41dc37508523d270",
  "account-detail-mobile-2.json": "19e8a1a5d903b9339751cc6d1255d059534a9496897e9c6856d88c93bb5390c5",
  "account-detail-mobile-3.json": "d40e0761b278f284db7397512d6c0cbdefdc9be6aa8acbb7e252518212ab0fa4",
  "metadata.json": "141a7deb59251414fc18075a029288e55e6b48b8f771635b99fa49a592b6261c",
  "summary.json": "333991d75cd2a8bd1cf7ff91641f2752ccb0191d3f3f750b1bd3801486600191",
  "transactions-mobile-1.json": "4438283355c59df2921e51194713db40ea6758e8934ecbe544158d05d2474953",
  "transactions-mobile-2.json": "af8b3dfa74d5039dee30d4b5216ff56ce6a9ab6476c3cf3c049ed37ec5cbbd17",
  "transactions-mobile-3.json": "603cab7dd516ee024e8d7fabf4537f33db8c957cfe6465b414b7f182a72198e4",
  "validated-runs.json": "deaec31d3d528146d302c93af2c43aa59ae0ea49c669a665585a4d09c15e0821"
});
export const m32LiveHash = 'd1f0ad9a51c24e422207dda251429841d15abf167a018713bb0baa2c54db79d5';
export function verifyM32Source(files) {
  for (const [name, hash] of Object.entries({...expectedCandidateFiles,...m32ExpectedFiles})) {
    assert.equal(files[name], hash, `Missing or different M3.2 source: ${name}`);
  }
}
// An unchanged input may differ only in CRLF/LF. Reject unexplained source changes,
// missing inputs and additions outside the delivered M3.2 patches.
export async function verifyM32Delta(prior, files, source) {
  for (const name of Object.keys(prior)) assert(Object.hasOwn(files,name), `Missing prior C5 source: ${name}`);
  for (const [name, hash] of Object.entries(files)) {
    if (Object.hasOwn(m32ExpectedFiles,name)) continue;
    assert(Object.hasOwn(prior,name), `Unexpected new C5 source: ${name}`);
    if (prior[name] !== hash) {
      const bytes = textBytes(await readFile(join(source,name)));
      assert([sha(bytes),sha(Buffer.from(bytes.toString('utf8').replace(/\n/g,'\r\n')))].includes(prior[name]), `Unreviewed C5 source change: ${name}`);
    }
  }
}
export async function verifyM32LiveEvidence(path) {
  const bytes = await readFile(path); assert.equal(sha(bytes),m32LiveHash,'Reviewed M3.2e evidence mismatch');
  const report=JSON.parse(bytes); assert.equal(report.checkpoint,'passed');
  for(const field of ['passed','browserPassed','reservationVerified','originalFixturePreserved','evidencePreserved'])assert.equal(report[field],true,field);
  assert.equal(report.readOnlyProof.writes,0);assert.equal(report.readOnlyProof.probe.revalidation.status,'candidate');
  return m32LiveHash;
}
export async function verifyM31Mobile(dir,prior,first,correctedMedian) {
  for(const [name,hash] of Object.entries(m31MobileHashes))assert.equal(sha(await readFile(join(dir,name))),hash,`Reviewed M3.1 mobile evidence mismatch: ${name}`);
  const metadata=await json(join(dir,'metadata.json')),rows=await json(join(dir,'validated-runs.json')),summary=await json(join(dir,'summary.json'));
  assert.equal(summary.complete,true);assert.equal(summary.runs,6);assert.equal(summary.unexpectedUpstream,0);
  verifySameCandidate(first.metadata,metadata);
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior.metadata,metadata,phase);
  assert.deepEqual(metadata.repeatsComparison,candidateComparisonHashes);
  assert.equal(summary.snapshotSha256,metadata.snapshotSha256);assert.equal(summary.commit,metadata.commit);
  for(const job of candidateMobilePlan())assert.deepEqual(readReport(await json(join(dir,job.file)),metadata.origin,job),rows.find(r=>r.file===job.file));
  const expected=compareMobileRepeat(prior.summary.medians,first.summary.medians,rows);
  for(const [k,v] of Object.entries(expected))assert.deepEqual(summary[k],v,k);
  assert.deepEqual(summary.correctedMobileReference,correctedMedian);
  assert.deepEqual(summary.firstCandidateMedians,first.summary.medians);
  return {metadata,rows,summary};
}
export function compareM31Context(first,repeat,current) {
  assert.equal(first.length,12);assert.equal(repeat.length,6);assert.equal(current.length,4);
  return routes.flatMap(route=>devices.map(device=>{
    const select=rows=>rows.filter(r=>r.route===route.name&&r.device===device.name).map(r=>r.performance);
    const firstRuns=select(first),repeatRuns=select(repeat),all=[...firstRuns,...repeatRuns].sort((a,b)=>a-b);
    assert.equal(firstRuns.length,3);assert.equal(repeatRuns.length,device.mobile?3:0);
    const previous=(all[Math.floor((all.length-1)/2)]+all[Math.floor(all.length/2)])/2;
    const now=current.find(m=>m.route===route.name&&m.device===device.name);assert(now);
    return {route:route.name,device:device.name,firstRuns,repeatRuns,previous,current:now.performance,delta:now.performance-previous,reviewPriorDrop:now.performance-previous < -5};
  }));
}

// First M3.2f measurement remains immutable. Only the noisy account mobile series is repeated.
export const m32ComparisonHashes = Object.freeze({
  "account-detail-desktop-1.json": "cbd4433e78ba0329984297ec36e4a4cad1397f3f778179c45fa1ebecc66db8c6",
  "account-detail-desktop-2.json": "e0d40093b534a79bce512c34e89fa8ae3877e1a2d936a0c838fbe72b74c69b83",
  "account-detail-desktop-3.json": "82ca29ff1e368eda1e3004e6ee7fa9724a0947a1ab40e336ebc78d6bc1594fab",
  "account-detail-mobile-1.json": "19ce267c27b8abfe5b8543502b080ede6540037494135d32b50d08f115f1ae73",
  "account-detail-mobile-2.json": "2e41f23f62fb8c5dd89f3d88db0cf468f22e677e6514a5d73a56f57d81036947",
  "account-detail-mobile-3.json": "3340264ac0039f8665af0500e3fa40d14e14dc056ae8215902e4211ea822b6ec",
  "metadata.json": "8de60c73da5be2c4f92334cf9ad0a8023f102a4728bde2f971f1da5112022326",
  "summary.json": "49244d81a580676a37baf230972b7759453449fd4f9e06daca3d5a8913c9aae3",
  "transactions-desktop-1.json": "8f37cd5b1abf32121b3fe135e4b3fec82225aaa3350eb9bfba5c5155fe5f2010",
  "transactions-desktop-2.json": "bf77b48a0f2504c75c07ca05d0be767fd66dc1fc077f8dd64aaf47122a4de767",
  "transactions-desktop-3.json": "bdc58ebd4a5aaf3f83f6176e38de64896c654bef8a8dd0f0751ddde9e83eeaa0",
  "transactions-mobile-1.json": "06a483e8bdde1b717d73af03ca39d97a054df5b89db263b1dcd07e2c4ecefec2",
  "transactions-mobile-2.json": "392130f230154ef6c52743f17234b7fa0ac251589301617cfac7cc90ffff37d8",
  "transactions-mobile-3.json": "9828ae769568b03f6982b2b088c79f2044a7ae0518d87d495008d63ee3a23f51",
  "validated-runs.json": "8da6ceff1e4748ee502c53fb4ec42a56628ccc0c67feab1c1df9530946015b23"
});
export async function verifyM32Comparison(dir,prior,firstComparison,m31Repeat,correctedMedian) {
  for(const [name,hash] of Object.entries(m32ComparisonHashes))assert.equal(sha(await readFile(join(dir,name))),hash,`Reviewed M3.2 comparison evidence mismatch: ${name}`);
  const metadata=await json(join(dir,'metadata.json')),rows=await json(join(dir,'validated-runs.json')),summary=await json(join(dir,'summary.json'));
  assert.equal(summary.complete,true);assert.equal(summary.runs,12);assert.equal(summary.unexpectedUpstream,0);
  verifySameCandidate(metadata,metadata);
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior.metadata,metadata,phase,m32Measurement);
  assert.equal(summary.commit,metadata.commit);assert.equal(summary.snapshotSha256,metadata.snapshotSha256);
  assert.deepEqual(metadata.originalEvidence,originalEvidenceHashes);assert.deepEqual(metadata.correctedEvidence,correctedEvidenceHashes);
  assert.equal(metadata.m31Snapshot,firstComparison.metadata.snapshotSha256);
  assert.deepEqual(metadata.m31FirstEvidence,candidateComparisonHashes);assert.deepEqual(metadata.m31RepeatEvidence,m31MobileHashes);
  assert.equal(metadata.m32LiveEvidence,m32LiveHash);assert.equal(summary.m32LiveEvidence,m32LiveHash);
  assert.equal(metadata.writeGate,'disabled; DEMO=1; isolated upstream blocker');
  assert.deepEqual(plan().map(j=>j.file),rows.map(r=>r.file));
  for(const job of plan())assert.deepEqual(readReport(await json(join(dir,job.file)),metadata.origin,job),rows.find(r=>r.file===job.file));
  assert.deepEqual(summarize(rows),summary.medians);
  assert.deepEqual(compareMedians(prior.summary.medians,summary.medians),summary.comparison);
  assert.deepEqual(summary.correctedMobileReference,correctedMedian);
  assert.deepEqual(summary.m31Context,compareM31Context(firstComparison.rows,m31Repeat.rows,summary.medians));
  assert.deepEqual(summary.medians.filter(m=>m.reviewNoise).map(m=>[m.route,m.device]),[['account-detail','mobile']]);
  return {metadata,rows,summary};
}
export function verifyM32RepeatIdentity(prior,current) {
  verifySameCandidate(prior,current);
  for(const k of ['m31Snapshot','m31FirstEvidence','m31RepeatEvidence','m32LiveEvidence','writeGate']) {
    assert(prior[k]!==undefined,`Missing M3.2 identity: ${k}`);assert.deepEqual(current[k],prior[k],`M3.2 repeat identity differs: ${k}`);
  }
}
export function compareM32AccountRepeat(original,firstRows,rows) {
  const first=summarize(firstRows),medians=summarize(rows,false,false,true);
  assert.equal(rows[0].userAgent,firstRows[0].userAgent,'Repeat browser changed');
  const initial=firstRows.filter(r=>r.route==='account-detail'&&r.device==='mobile');
  const all=[...initial,...rows],median=values=>{const a=[...values].sort((a,b)=>a-b);return (a[2]+a[3])/2;};
  const fields=['performance','accessibility','fcpMs','lcpMs','speedIndexMs','tbtMs','cls','benchmarkIndex','scriptTransferBytes','networkRequests'];
  const runs=all.map(r=>r.performance),scoreSpread=Math.max(...runs)-Math.min(...runs);
  const pooled={route:'account-detail',device:'mobile',runs,...Object.fromEntries(fields.map(k=>[k,median(all.map(r=>r[k]))])),scoreSpread,reviewNoise:scoreSpread>5};
  const combined=first.map(m=>m.route==='account-detail'&&m.device==='mobile'?pooled:m);
  const repeatOnly=first.map(m=>m.route==='account-detail'&&m.device==='mobile'?medians[0]:m);
  return {medians,firstCandidateMedians:first,combined,comparison:compareMedians(original,combined),firstComparison:compareMedians(original,first),repeatComparison:compareMedians(original,repeatOnly),firstCandidateRetained:true};
}


// M3.3: exact source reconstructed from owner-supplied M3.2 snapshot and delivered patches.
export const m33Measurement = 'M3.3 working-tree snapshot';
export const m33LiveHash = '4cb197e0b094b38819016549f17e459223fa94ff866413552c81943950299b67';
export const m33ExpectedSource = Object.freeze({
  "app/(workspace)/[section]/page.tsx": "c224afa7e4fb4a845f5580aac135e55e14d26bd2582acfcf654c7a3ff2fc5715",
  "app/(workspace)/accounts/[id]/page.tsx": "d53d51067ca522f69267dcd96f5c29a2c259526905dbac9afd098693eb1d94a3",
  "app/(workspace)/accounts/page.tsx": "a6a07bf47d144fdf8c1f0f1ea2e6e5e116dd6fab949cd601df49f86dbcf75d4a",
  "app/(workspace)/budgets/page.tsx": "2b7fac88be7f081842245a350db8d42baeee201b8c48d69d5fdf74df4dca5acf",
  "app/(workspace)/categories/page.tsx": "0a14b456e938dcfe7fd85cc25f131f74ed1b1407f701e703e28534a6bd71d815",
  "app/(workspace)/dashboard/page.tsx": "853d3be0eea71ea61b2d5855e0a8c68b0a6d31af0e3a44f83fa4486eb2279587",
  "app/(workspace)/error.tsx": "483f7ba5cf53ffc8d8c50dfec58e772fa42fc64577a55c7f0cd23c6eae7f6e2a",
  "app/(workspace)/goals/page.tsx": "ce2b0cc762b452a6c628e26dc9a5325b4623f52f2e0a555bff608ae742ebaaa8",
  "app/(workspace)/layout.tsx": "ee94cc21daf518f35840985ecc461e6b8bc2df3d1b10b67e4f34c062d99a9264",
  "app/(workspace)/loading.tsx": "b5f8964d2092fe29b8f4e6904825261a5a8a94081906436869391e31bf441956",
  "app/(workspace)/recurring/page.tsx": "5d59fcc586825f52c147dc724540cd8e7377f096d132713858d50fc104a9688f",
  "app/(workspace)/reports/page.tsx": "78db674ca8394e3b1e1c54c20c07b62d52a82c59f5cba134f2020505410058e7",
  "app/(workspace)/rules/page.tsx": "26c3430b0ac353672a2c9e15dec619bb5b0d7848e8102d264e73320601a90e16",
  "app/(workspace)/settings/page.tsx": "ba2d6d03c4be99986729600246fff7258b302a295ac27157df8572e406864d93",
  "app/(workspace)/subscriptions/page.tsx": "ca3076658b2f609b3beed84cba5bd6c648bfc585037700f110c9f6bfe1bbde6f",
  "app/(workspace)/transactions/page.tsx": "d2cdce765195315843ce85a273ee7cf6014ce964d30278204d359aa5df578b77",
  "app/api/ff/[...path]/route.ts": "e40052d41479f2fe9b32e8918a342cd2838ff48f5216c48cf0b6b07a8636f6e2",
  "app/api/reconciliation/flag/route.ts": "af001a4f4f8dbde4752520057d47bdcc13ad5926f6eb5bf9e8fac7c83e281a94",
  "app/api/session/connect/route.ts": "19cc426767979256781edf2c980edc1a571b9241b6620fd89ab99b14c2ab97b2",
  "app/api/session/disconnect/route.ts": "ca17f323672155189e8fa6be38bba8e2847bec02e60ae7649d1bb2bab741dbcc",
  "app/design/page.tsx": "a9409c6afe7417c853bf96c6196245128bfb6c846d872b7ea5bb500716e9d5be",
  "app/design/showcase.tsx": "d9b7623af7d95f0a58689ba121ff07657db52a5c036d286e06cf112f3722ef3e",
  "app/globals.css": "b3d04883b26d4afbee344b6755afa22f9827251bc387d88bc8f5f433d9747d07",
  "app/layout.tsx": "ac4f6e55591762eb06a2e747f04e47ef4ef1d5b5d86d4ba9165d0abcf0e31531",
  "app/page.tsx": "99b52faf5b8cd2d98cddb66cba414041561737c21efae80556a0825eaf524f3c",
  "components/features/.gitkeep": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "components/features/accounts/account-detail.tsx": "49227ae6a3540e343ebab5f2bb8decabd8a49cc3921386893fef7d2fec12a984",
  "components/features/accounts/account-form.tsx": "15bdbf9b8e298c4dcb2cf3c5504b6781fe40f80487a4049ccff7122efee5e5dc",
  "components/features/accounts/account-order.tsx": "c917936b7908a6f7c8286c2fc3d8fbf65bb0b53954ac59e452624e140662e95d",
  "components/features/accounts/accounts-view.tsx": "ea932f70f782c82b71aa5fb3a74bb648fe3c5a06f664b3c23c55c9424f56584c",
  "components/features/accounts/liability-movement.tsx": "d6819be2c325a14cea48aa2d7321c34e5a5ed6fd7c268a57352037bc6da2756e",
  "components/features/accounts/query-provider.tsx": "8e6b8bd9052fcf92b9e705992c9677caac25121a74201ac7fc1b3f63a2850de8",
  "components/features/accounts/reconciliation-apply.tsx": "777036ba038267e6e3d3a37488ca78de071dd7fcc06a64b30e954dff5e58d987",
  "components/features/accounts/reconciliation-history.tsx": "873e4d2ef3bb0786612f4639b133b3b84b42ead5d9168f21f2d82855347fab25",
  "components/features/accounts/reconciliation-preview.tsx": "93bd4711896aadf18d147b9ecc2c4e6c303fe6e3998724f614fd18f3b95145ad",
  "components/features/accounts/reconciliation-undo.tsx": "57b80e047892f92515a36edfb7270b6235482abcf7d3efd6cf473e0b90238ced",
  "components/features/accounts/shared.tsx": "81b14fecb4aec7fe0f587fcf7f879ca49bcdf61833ab4ca821f1e203784486ff",
  "components/features/accounts/windowed-list.tsx": "0cdf7748bdcd398977ceeb346b6addf8bd3019fc2fa7a45e06c8e4ce149945bc",
  "components/features/budgets/budgets-view.tsx": "0725154c92de71d116b16b6e0589ee11e869dfadd539cbddc772f259bd72de5a",
  "components/features/classification/appearance.tsx": "2fa35f3886dfccc7286d59107f72f830965d989db75a5b0deea3f8edf2eae38f",
  "components/features/classification/classification-view.tsx": "bec7756244be0558a5f3a20ae9a9504b16343a92756c248169080799ba3c39f0",
  "components/features/dashboard/dashboard-view.tsx": "0193c5fddfacb89733f9572cb2c7fc6b34dabdea3f173213fc72183070d21b82",
  "components/features/dashboard/net-worth-sparkline.tsx": "49271f305f4fcb9971563c19fe3d77851a121106cbb449306a670b9f7d77525f",
  "components/features/everyday-delete-dialog.tsx": "8a17d4dc28bba070534975b97da18cc8437e064b768096411101e0d7ce907d5e",
  "components/features/goals/goals-view.tsx": "68b920598c82a84c86e89191a6d42a04b5a64d370ea7300035cb1f5d65300e9e",
  "components/features/recurring/recurrences-view.tsx": "11dd0b54efdebe99494de7595d5c9a43b652471814592c7b2eee70bc81db9a00",
  "components/features/reports/reports-view.tsx": "595bacb633d6c3f1892922ec1d66959c89fbdbeb52789f9ca3c92e1450737240",
  "components/features/rules/rules-view.tsx": "6818d55c49ba4b502f0430e329bf493143ff9e94e804ba55ffe84137f6981613",
  "components/features/settings/currency-settings.tsx": "b92c4cb1bef7f1b0bc6633c9ba1fdee8b92e18cf2f81a2a3372f5d7bef57dd9a",
  "components/features/settings/settings-view.tsx": "165deef96ad4a6ae329649e40d9eb8013609eef97ed2fa8bd62843fedede475b",
  "components/features/shell/app-shell.tsx": "d2b367ddffb0e9fe1cf3c2627d934fd6b8c729abc8627675c86e7e477a14f26b",
  "components/features/subscriptions/subscriptions-view.tsx": "b4d34c3246c816245f20765f28523d829ffaa1db3a876f73e716571844e5dfc7",
  "components/features/transactions/saved-filters.tsx": "b93de62940a7bd9a9b52a56f96859b798be6cacd1f569e420f932feffc1029ed",
  "components/features/transactions/transaction-editor-dialog.tsx": "c04ad3d83d33956a02d23bbae8ea526c51d4dc3b93144e5e2c1898997ab1bfb6",
  "components/features/transactions/transaction-editor.tsx": "9806180dc6acc5d872291a6e1679e1880dbfc16024f6c690a318c70b71d7156a",
  "components/features/transactions/transaction-links-dialog.tsx": "866970b52a20451780ec28a66592243308b2494174eea932548e29ae4955f32a",
  "components/features/transactions/transactions-view.tsx": "db05b6864476c5680efe18eb3bf6caf969aa599f83b2b6c937cd5492e006552f",
  "components/features/transactions/transfer-amounts.tsx": "5c711ca0b215f56229f15b02ad81c9e4392356cc9d5af831f7a5fe5b8e128af4",
  "components/ui/.gitkeep": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "components/ui/badge.tsx": "9cf605781a49649dc875db89053c9e1353108909c84b0b8479ff2f55769131b7",
  "components/ui/button.tsx": "8c45ec83489827c82b9eaab842f9ca99459e97beb6c29ffb6c463886105c2c0c",
  "components/ui/calendar-date-input.tsx": "0ebe65e39f36e4767b4670dd6f77de17b5eebaf807bcfe0716c60314c85d73b6",
  "components/ui/card.tsx": "dcbbe19ffebfb1f4e8e8457980de844ee5ba4e3161fd0f04b980660d32cffb13",
  "components/ui/dialog.tsx": "77b218510f7924fea748a1a99a43d90607b2ce2bfb61bcf3d349d3148202f2db",
  "components/ui/empty-state.tsx": "24699ab11dbb1d7103eba143e93a7a18cd70b6653712bf5c386844f3b4a6337e",
  "components/ui/form-disclosure.tsx": "9e925f825f4c4a8f5b9c385be25887d8571228b753a537972f88a290dde33e71",
  "components/ui/icon-chip.tsx": "8a2c621edee2497199f0f07e8e145f3f2c60184a0869158732f0f5a5a152ba1f",
  "components/ui/input.tsx": "727bee426cb63c6d3fc5fa853155966e2183d787d3ee31af0ee939380e34824b",
  "components/ui/money-text.tsx": "1ee9b0a76533a331ca8b7c34842bf2f8750448d9912eaf32045518bd1499c2ea",
  "components/ui/select.tsx": "17702c46f13ac9a4efb1c3cf3b8e1764d450dd2491c4d1972c7c3347599b34d3",
  "components/ui/sheet.tsx": "40302bd2a3986aa4053cd12256e11c61aa7180a1cc81136c99b36a20de66bddb",
  "components/ui/skeleton.tsx": "dcec2b8464680189564456dd7e52ff2494ef01e240222e2caf9134d321b2159d",
  "components/ui/toast.tsx": "a79bd6e89d3f314e079c09692169193ee4a308c18226c37abce43f955824de08",
  "eslint.config.mjs": "9438b613ca3369d7e027ef286d722f8f82a87d606082b1bdde37cda02bd31cc4",
  "lib/firefly/.gitkeep": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "lib/firefly/account-order-api.ts": "7b3bcd16d305219c8de5a624bf95db05f7769ee70959b6b42182ddadd5b94d0b",
  "lib/firefly/accounts-api.ts": "9db7f033b763834412802d99e12ad5c7957237660400413d8e21914f43295dc3",
  "lib/firefly/accounts-model.ts": "0732f787a09dc2aaddc93a13f38667c791abf3b2ffeec6ef959881b89d50f187",
  "lib/firefly/balance-scope.ts": "db40b7f25b44b3e94f2a0c8bb8afea2cc85245ed03e94cab4bac6db97a180a43",
  "lib/firefly/budgets-api.ts": "c427592a5522d649596b98682268b16768c8dc002de9efd3347b17d69be3caab",
  "lib/firefly/budgets-model.ts": "6e67fdfcebb25c81f539bcd69df2078c27bc5a6467f05de5e4b799489ec36188",
  "lib/firefly/bulk-transaction-model.ts": "738be1684fef540ba4e37e405fd6b131bf085ef96f6014aac2bf1a30d80b4aa4",
  "lib/firefly/calendar-date.ts": "f49af73cce3a3b782cc0b7d143b28cc30b574500a8916bdf68f7d235746a605e",
  "lib/firefly/classification-api.ts": "62024bfa7316162843ee1a94ad1edd942fa14845688571b4ad50476ca6b63ed7",
  "lib/firefly/classification-model.ts": "e431c320751041f9baea9b153a717233c389961c64400923c46af6b5c0d21aa4",
  "lib/firefly/client.ts": "b1e288148844e1a318c72b9d143258e0d27c4dc0fc976f22ba7bf5a572d25d79",
  "lib/firefly/combined-net-worth-api.ts": "e23b23d3be37faf463ae508e67374e8b6277ce3dba55fbc2771f1c3938d19623",
  "lib/firefly/combined-net-worth-model.ts": "e8fa53345a4c3f72e39add19ce646d078c4ab96e026d13d1803031fc926a4bab",
  "lib/firefly/config.ts": "69ca8aae04d1d004815acb9ba9c5a00941acb64405ed7152749c72d7b76f1643",
  "lib/firefly/connection.ts": "ae62c3ec7c848dd47716c39758b7e77b09bdb2b95ab3c91e0330949f4c684af8",
  "lib/firefly/currency-management-api.ts": "d6b0a5c0d9d5f2cce3f945a7d8643c245300b545449052761f8ee1396e80f84e",
  "lib/firefly/currency-management-model.ts": "ebdde446778155816dbe1f76940cbba8d4d16bf59f399d92af8e8d4df4a40fb6",
  "lib/firefly/dashboard-api.ts": "9fb58a91725e7a419133217364bcb3d958a7160ec8e107e2b5e18014eab1c9f0",
  "lib/firefly/dashboard-model.ts": "3f1c40c797507c3b79df89e55be1c2bcc2f46005619c58c63c91f4a7f9490124",
  "lib/firefly/edit-preservation.ts": "93215143aaf38b13209689403b09a5b89ad536b637fad51780ce02e4ccdd8de7",
  "lib/firefly/everyday-delete-api.ts": "65886393e7484071bc2e841b503fcd7cb104000174bbaef20692788fc1778267",
  "lib/firefly/everyday-delete-model.ts": "a2303d5ac224aacf2770c3ffb024f2eff7a01a84b93f7b060913fc2527ea3d71",
  "lib/firefly/foreign-amount-model.ts": "c0722843633ae894c70603abd5d988be887c5e790d35de3812cc39b92137bef1",
  "lib/firefly/generated/UPSTREAM.md": "6413bfeb802802e26152e8cdc0f8b9ca459c27597aa038414cd41e0b4ef2c1b4",
  "lib/firefly/generated/firefly-v6.7.8.yaml": "23f36fee176859dfff5c99483d2c913798fdabd44a5b8babdaf48df85e6e9d42",
  "lib/firefly/generated/operations.json": "7cf63a35a402ecf85252d2b1d0c0df1318552dd94ac728b1f6d0dcd007b22ccb",
  "lib/firefly/generated/schema.d.ts": "5619cf365bad151c0fe8df4a75eaef67ea5c81225b3bde9818a9e408a577367f",
  "lib/firefly/goal-transfer-api.ts": "d471611ae1be5055d1ab7809686e786efd3d8d318018655a365a486c2be98b81",
  "lib/firefly/goal-transfer-model.ts": "20ee959d44e4ee2f8f312c26ef96a9bfc4ad66c36c268ba9cda3b67d418f4fa0",
  "lib/firefly/goals-api.ts": "abd8344964445e0ee3ec31ac05bfe4965ef6f209a35ee61edf22d86b0fb7d162",
  "lib/firefly/goals-model.ts": "2de59e92f83dc8ac9ce64fed91812da5c45cf169556f9ec8f05c1433beb8a182",
  "lib/firefly/liability-api.ts": "0410d8c4c069cccd7da1d7aec39b02cf9594c27a1ba50e71a7b15b7112d4847e",
  "lib/firefly/liability-movement.ts": "073a074d3face5e437e55675ebe5e8aba1cc8576ebd5f8a424d45589f7cd84a5",
  "lib/firefly/mappers/dashboard.ts": "633ab2a4ec7ef544dd1032fd7f7f914a77545fc6aebfcf06dab509015d51b71c",
  "lib/firefly/mappers/index.ts": "d5b9f0dadd03d8c8ac0ad629c8c254d58bea79557e89f0c9d9c9bdf8bb819e1d",
  "lib/firefly/mappers/read.ts": "9419ce9af925e68d5427230b465facc6710cd7aa949209f6658e1a05d08bde37",
  "lib/firefly/mappers/recurrences.ts": "be281890746e8bb1768bfe0986b5b70125fbca42b33370286a1bb1f471800458",
  "lib/firefly/mappers/subscriptions.ts": "c8a5aaefeae0627c7c549cb332cff23516070c94ba3417ec381a1b897c403eed",
  "lib/firefly/pagination.ts": "4d82b4a9e011c8ee5abc5cfaa413d39bf5a79476c7410f46884ab8d862a3815f",
  "lib/firefly/proxy-input.ts": "23492acc8063fcfdf3c6bb256e348afcd7b561e297ff5d2c334eef318e388508",
  "lib/firefly/proxy.ts": "0a133a6274d72aace0e932d9a841948592314483ca600a029940d87b0686f468",
  "lib/firefly/reconciliation-api.ts": "00623900b90355d3eebcbb72625d97d3d063b2714bf2b4bb84da9fd2d11c107d",
  "lib/firefly/reconciliation-execution.ts": "cb9ead8426ab52c2bc1166072d6d481fdd1d296f419db8618c69cb616812a51b",
  "lib/firefly/reconciliation-flag-plan.ts": "5349a64628aea9ec37c71bc07851750f7d06f73c9732af616cdb3b2060aac273",
  "lib/firefly/reconciliation-history.ts": "ffd97d2d7e294e72a5307924e623b088ec62c014fb9542a6a33ab337c035a10f",
  "lib/firefly/reconciliation-journal.ts": "b5f7b68a95178ccc3231d1082d26267e18c62d001c886cc9e73a3c1df95946d4",
  "lib/firefly/reconciliation-model.ts": "bab74597956b5fdceb9bbcbe2d9f49f662543336a3a20bb3b4ba6e3f8b1dea78",
  "lib/firefly/reconciliation-preflight-api.ts": "b5cb9eb3d4eb07b8e0191b0bd280716fff956d0265f267271860d724a04ef560",
  "lib/firefly/reconciliation-preflight.ts": "7b5045151de93cc806cd126c8c4034398a9f5c9a5ecbeace15d32d2377a1221d",
  "lib/firefly/reconciliation-test-gate.ts": "f94bb291ec3cfc5fffc68e3982f0129eb17dd0bd26e529b75abaa1cf82942dce",
  "lib/firefly/reconciliation-undo-execution.ts": "b0c880df7051296d272862ce7ecb49785c55b197e7e965f78c0c8a1e995b7021",
  "lib/firefly/reconciliation-undo-plan.ts": "2903d44cbfa5b4254a4cb449ccab3a594d3f2a6cb4fe475555449f8f7dd61e5b",
  "lib/firefly/reconciliation-view.ts": "f9443b6b2d71d02f423f1c9943c3c5659078193131d039399b136cce00072a34",
  "lib/firefly/recurrences-api.ts": "017f08108826c263dfde2a23a958773fd7b8478b54380d28a874924c1ce02249",
  "lib/firefly/recurrences-model.ts": "6de26743b7fd012e3995389b231ecca0d8dd7a9833b43179e96400e473bdf974",
  "lib/firefly/reports-api.ts": "406c4dec51db07f574da2c5f4a1b2095c17796787a14b78aae6671d4174f1163",
  "lib/firefly/reports-model.ts": "ba9d6c00b936cd441d99e121f5b9abe8afad3a50f4ec964b41d3b5c7c873e35a",
  "lib/firefly/rules-api.ts": "0115a01bc61c37904387ef253446314d3021f8546d662b95549510a80d54babe",
  "lib/firefly/rules-model.ts": "47e12ea38c50d8f793b7889682e3770fbfecaaa2feafe6cfffa729aa26b9a81c",
  "lib/firefly/saved-transaction-filters.ts": "b84690656bb991464766a2ca5ac9a2ca5411e141605c95defb38e731f0cf075e",
  "lib/firefly/session-crypto.ts": "79bcba392cebcecb355813f137389d0921c8b152b49ffe0da44add27a21e577c",
  "lib/firefly/session.ts": "0ed085ab17e616ed4469dc62978c06c84008d95f62a4b623b1791357c6ba1474",
  "lib/firefly/subscription-link-model.ts": "ae9a621cc41fde4b1d3dc71158a19e30f61abcbd03d4dcbfcddf29832f0742dc",
  "lib/firefly/subscriptions-api.ts": "a9c235c2fe7571c6480a4a913965835ba416c061e70e4dd8d3acb394ab289a76",
  "lib/firefly/subscriptions-model.ts": "4fe808cb655f44c703123e9d9f31bb1f71da5a7870b6aad5294063e9e056f0c7",
  "lib/firefly/transaction-editor-api.ts": "5e1adac63871193cdb6856289bbf21ed3637e0e1de34b570bad914cc7095c78a",
  "lib/firefly/transaction-editor-model.ts": "6db0a844efbedb72c8a628d35e9d6ec18c225a0620c258e8c7f18804a11d23e0",
  "lib/firefly/transaction-links-api.ts": "cc607be773ac0908e80fd69ce7265488a52174df63c4e1df95488632069bca24",
  "lib/firefly/transaction-links-model.ts": "e1deb7a0ce7ee6dc5841763a487f1c5b284e4469678e73889929f4b56ff39c22",
  "lib/firefly/transaction-references.ts": "ed67dd4d19712dad6d0aed4688588c291265dc9c57c953a12a0f77823ac3c100",
  "lib/firefly/transaction-status.ts": "34a5b6f4f18d81a74756d0cd20fe113697f526a9498dedd4916aa3e4c66e2d83",
  "lib/firefly/transactions-api.ts": "d59609afd9b2895db08fc51b3663f64e127b0242c02d835655cd1a959ecc506f",
  "lib/firefly/transactions-model.ts": "cb972d6fac98eda06daf5f6b4cf4cd3e42aea9a68e8ed218e6f7959d2f497ad0",
  "lib/firefly/transfer-model.ts": "871f7471eb512b4c9da71e2a0b2c1d2fccb95ce3deb46308dc14e52650f1abdb",
  "lib/firefly/version.ts": "057c897f1ee5580ab3367e4a7e408a084164e5768dc469983971acc5883527ad",
  "lib/money/.gitkeep": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "lib/money/decimal.ts": "728e693902fbbc1e1725e49fd44cefa460571f19260fd7b7752e5686757c84b6",
  "lib/money/format.ts": "4a6fee964de9ba9950a09e728e73c7dcd220e1f86dec7d283b4dda093bbcd64a",
  "lib/money/value.ts": "f128f989f84238cf4cd8de3ba56146feeb83092fd4ba33fc81b7a025b084ae98",
  "lib/shell/display-context.tsx": "d592ad7b2d0d7bb39f79cd10441a74d67788104c4cadd65c475691913ceaacf9",
  "lib/shell/display-preferences.ts": "028c107cef36723484d697132d7638f4fc70f862d6be8953d13f4f5625bdc15e",
  "lib/shell/navigation.ts": "02cd89f3f1e52a7d2c84349ae86db62b99c5b417decc2dbe3521000aba9a4fe2",
  "lib/shell/period-context.tsx": "0ba39cc81bdd567faa52c4424fcd59ab1127fe50062a1a0531f560178b5a4a05",
  "lib/shell/preferences.ts": "575a5db653a9ee7f55880f55c8f057a42eb0ba3351011ec762a39fcc4fc8f3cc",
  "lib/shell/sparkline.ts": "53958a037b3945f692749355f00835b987c79a6b5129037e61978fa4c274fdc6",
  "lib/ui/error-messages.ts": "3952e7af53c83cd0fa29eac46f2b98aa32de0f49623b6c2f1950d6fac99e9928",
  "lib/utils.ts": "d1f1e0d62cb8d8d1e04c26e14de842d8a151f75812d81b046c65b5d1fe8e4b27",
  "mocks/account-history.json": "1997e2597d4b3a371f18056063198a8b4d62641f62b241cd153abec88609a8d2",
  "mocks/dashboard-fixtures.ts": "0611f92e9b15fec324bd17610666c2df91578214c1efb0dbe6c6ed0aabd46ada",
  "mocks/fixtures.json": "9a30179412e94a9582a8d60788e502c025722f2314cda1474ffe34682bec8151",
  "mocks/handlers.ts": "64dc0aad85f64f752767c2b0e55c7b56611798d2b499d12ba2719a8a91fb992f",
  "mocks/recurrence-fixtures.ts": "68803ec53ac5607be3b3e349490abc1ef15a25cb8861fb82596bb4aac7175fe4",
  "mocks/report-fixtures.ts": "a6900ba99abb155a68f42d9fc569e3136c39dcc485962f8598ae5e7e91a95d3f",
  "mocks/server.ts": "83a51eb356c17ca185e7259ad42122fb6da4af234b226a7d0d7fb5f73e14a093",
  "next.config.ts": "7f7317e97635515d49330690c8e83e9cc847ad89f03fd8fec75951ab7078b283",
  "package-lock.json": "51c66bbe3d7e322e09cf95bc8ee4525dba5106a4ceacffea2ba3ec3e02b2bb46",
  "package.json": "a88d66c161338150693b893d374495f074285bc22419ed6f5384e05b99414d52",
  "postcss.config.mjs": "1ad53e761f36d622a5d6941e2047f0db773ee69ad56d709f0ae47d4e261a6609",
  "proxy.ts": "77bc3cc76d199dd2990442d52cf428800911706b574842b423c695e7776f01b7",
  "scripts/check-user-copy.mjs": "98abe143d865a81e4d4cca776a2bc08dadf72980c38653685d893aa174a71e18",
  "tests/accounts.test.ts": "7a4304058d89aa4280268f1a1bca294e5145b07be564254b9243e3b0a16cfffa",
  "tests/api-layer.test.ts": "0f64654d07d23d0ef354e38334fc718dd946e3459309bef029847dbcdbcd5f28",
  "tests/budgets.test.ts": "cb7f05a51a86e7762674643671dfd8a56ea57fb3cbb65a2f6db1c1123a05a4b0",
  "tests/classification.test.ts": "64f8ad453e56489312f6a627d2e519cdf563e1fe72adc1d72470070d976f77a8",
  "tests/combined-net-worth.test.ts": "4b246127770f54917f6445b8dd4e4d876715ff2983bcc53609d4c16414038464",
  "tests/cross-currency-transfers.test.ts": "9dcd80b117f8a59f6ef969b87f0be6126e35aa43adf7aa1d86914b84d23f63e1",
  "tests/currency-management.test.ts": "f9ab81f57858294a2a054f15a4692a6b75707db38f1c747565276396726db744",
  "tests/dashboard-rendering.test.ts": "3081326db9db5ee359323dbfd08b1a2f44e34ac7de42a5786c2a273ff2ca061a",
  "tests/dashboard-startup.test.ts": "3b8fd507d36a6746626c8ecd1d4300ab23cb17dbe2b3e5486d63b34f4a1e9ac8",
  "tests/dashboard.test.ts": "9e865ae0cc01142a0e2c3f8e89bb6744264062e23ffa89b2682d4f1145472281",
  "tests/data-importer.test.ts": "27a9dceaef7c0b377e672403718674ceaf77036da0ed479fc5c52f26fd89d8e3",
  "tests/delete-proxy.test.ts": "b490f36a178f4ae7b7322ea5eb351aab35365fe92f62723985ecde0d2e226156",
  "tests/demo.test.ts": "53810a2128a5145dfd48a83d6713a18108743134f56e8efc3e4a34e8dade9850",
  "tests/design.test.ts": "084281754392c7eb747cb0fed2cd321386bc2090a0611a34d8a25490c5ccb4eb",
  "tests/edit-preservation.test.ts": "e2ce3eafbd14bf3651e022b287ce3b2fca93b1dc8475eb95873017becd07387d",
  "tests/everyday-delete.test.ts": "335c37fef1865d157f059e9a4eb3e4f70ef5190ebb9c9c01a71cacc88a1181c1",
  "tests/fixtures/reconciliation-flag-group.json": "500717230dc1d9834762b33063e9165fbf984e26c98c9a69e511c409cfaa6a07",
  "tests/foreign-amounts.test.ts": "5c0403f6313828a82555d29469d822b1da6e6d9e752a1f23e8fb126b0f5806b0",
  "tests/goal-transfer.test.ts": "492a6bf62c755c2c42d6f537fe5bc0b2f1064c02da94a56574928e33a6b28a00",
  "tests/goals.test.ts": "1fe5e8752ec73e07d307d03dda0f58d14313557178ad15785798d5747fa937e6",
  "tests/liability-accounts.test.ts": "20b4767b74b9107461d25bada0d86cee55c9ffb91ca2680b0129828f4cb57ba7",
  "tests/mappers.test.ts": "9b074d4d18e722c597e71aa163b8ce694a8d87a11d5cb25881170e156597048e",
  "tests/money.test.ts": "c7f05df1d7d3abf19d24b94d4fdf03ddcf9e6d0fd15b179c7c9fe2034f40b126",
  "tests/no-float-money.test.ts": "a480283553dfa24f08998c1813c26b8c09594868d598cb01d0c7a5b803c183b3",
  "tests/polish.test.ts": "358fd9d02901a25d5fc8c13cd96c1f0a0f3ed1525fc1a5dc580433543e695bbc",
  "tests/proxy-allowlist.test.ts": "74ce81a1203fa2c92ef4e7585299ff32208b6ccdcc8e124a2d539a09e08246c2",
  "tests/reconciliation-api.test.ts": "20d63c15cf2c9bc790ff74264bb7e0241e5701c991487cceb26520cb4100f1f5",
  "tests/reconciliation-flag-route.test.ts": "8a9369daca41c4febaf77da5fa6cd9b5c2572a3bbe5c6a7f882964daec96990a",
  "tests/reconciliation-history.test.ts": "b760bdea1047cac0df59d2452d84dbbf9ae8feb0a6f23bc56c972e85ae1cb77a",
  "tests/reconciliation-model.test.ts": "023b105c7805582fc712a6d7bb3e34217a5b70f92009e2a0cd14bb2847a44081",
  "tests/reconciliation-preflight-api.test.ts": "f1c210e7cf32658e2d209816efc724d38089a42ca673e3abcb12ae2e527aec58",
  "tests/reconciliation-undo-execution.test.ts": "05cbe237741699c61674837aa4468cb87a823332fd70c48bb1c1570a414dcf1a",
  "tests/reconciliation-undo-plan.test.ts": "bceac6a1c6253935941d02d85c877731b3a71f650c0704a1fefcc9351df3d086",
  "tests/recurrences.test.ts": "d365eb0736e30483f8a3473263bc91465e2052edd9ad2df882b5f124b0c0e5f1",
  "tests/reports.test.ts": "df1ecefba584969999003d4949c1023118534eb5c9c435bb490c2448a0e40df8",
  "tests/rule-trigger-proxy.test.ts": "15422c589a71173ea8e5a6ce8641ad0d854593b0bf3dad04a9a2ec89cfc174a8",
  "tests/rules.test.ts": "cf734643a02d1a830e6644a2204e3ca4a3756b50483a44c8cb156d5a878b976b",
  "tests/savings-goal-resource.test.ts": "15470cc63de10a7332f9b1d38ac6959ebe1dc3815b65b6f07ea6cbf29900884f",
  "tests/scaffold.test.ts": "90657029bdc2cbc79295a3ba09c530150a5cbffd2e064b967555ea438042e3ae",
  "tests/settings.test.ts": "201cbfa8ad6e76a57c34f66059b2d61d0bca908b427d7572f0377da5ff06e0fd",
  "tests/setup.ts": "576141a68554ab2a076b647003b204e756c10384609395446b146c7fafef5061",
  "tests/shell.test.ts": "9ce1faec55a7fc3bd550048881bbb0d03d5b7fcf949ef142eab2a1291998889a",
  "tests/subscription-linking.test.ts": "0b01b7025f7356e338d85c7962b85d1026d23aef53e6641a275386fdded86434",
  "tests/subscriptions.test.ts": "24e72e0e19293410ff643200020f5fb1afbc4379d5330f3c93f8fcd82f06988b",
  "tests/transaction-amount-display.test.ts": "feb51a856b71da6269c7df6955667c49295de1ecc840da93bf0264dfa5d8d103",
  "tests/transaction-editor.test.ts": "3a066020f865544856a22c1433d436fca5a0aa307f8495e5fb3ab21d1f95c768",
  "tests/transaction-references.test.ts": "aa81adbad13ef5c76369f3e0e05370e2f728f6fba252708e56328142df58ff05",
  "tests/transaction-search-clone.test.ts": "1bc5706479ba43da3162399cc3167641867c13fd8e40058b8ec925270955b1df",
  "tests/transaction-status.test.ts": "ce28133aaaf77f881ffab65c6256ffb6c45a8b75528fcbf55fe7060d8021b509",
  "tests/transactions.test.ts": "4957ae1b07b6a7b3c9384e22674c50892f1c5dd56c14ecb649fae246c3124798",
  "tests/user-error-messages.test.ts": "91f89a228923354489ecfd10778172fdaa95dd561e89fb215a9d795c46fb55c5",
  "tsconfig.json": "8f76f2d578498a4a266cf97762800ee447e3832c7736a17689373a958eb788f4",
  "vitest.config.mts": "4581fbc10853310080b42eed85c6d2749e38a2e02b96bd97a31b3f0f7340e33d"
});
export function verifyM33Source(files) {
  assert.deepEqual(Object.keys(files).sort(),Object.keys(m33ExpectedSource).sort(),'M3.3 source inventory differs');
  for(const [name,hash] of Object.entries(m33ExpectedSource)) assert.equal(files[name],hash,`M3.3 source differs: ${name}`);
}
export async function verifyM33LiveEvidence(path) {
  const bytes=await readFile(path);assert.equal(sha(bytes),m33LiveHash,'Reviewed M3.3b evidence mismatch');
  const report=JSON.parse(bytes);
  assert.equal(report.run,'a2294abd0fe6');assert.equal(report.version,'6.7.8');assert.equal(report.passed,true);
  for(const k of ['applyBrowserPassed','undoBrowserPassed','applyRecordVerified','undoRecordVerified','originalFixturePreserved','priorEvidencePreserved'])assert.equal(report[k],true);
  return m33LiveHash;
}
// The repeat ZIP is documented but its individual file digests were not pinned in M3.2.
// Revalidate raw reports, exact source identity and accepted scores; retain current local digests.
export async function verifyM32AcceptedRepeat(dir,prior,first) {
  const hashes={};
  for(const name of [...m32AccountRepeatPlan().map(j=>j.file),'metadata.json','summary.json','validated-runs.json']) hashes[name]=sha(await readFile(join(dir,name)));
  const metadata=await json(join(dir,'metadata.json')),rows=await json(join(dir,'validated-runs.json')),summary=await json(join(dir,'summary.json'));
  verifyM32RepeatIdentity(first.metadata,metadata);
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior.metadata,metadata,phase,m32Measurement);
  assert.deepEqual(metadata.repeatsM32Comparison,m32ComparisonHashes);
  assert.equal(summary.complete,true);assert.equal(summary.unexpectedUpstream,0);assert.equal(summary.runs,3);
  assert.equal(summary.snapshotSha256,metadata.snapshotSha256);assert.equal(summary.commit,metadata.commit);
  assert.deepEqual(rows.map(r=>r.file),m32AccountRepeatPlan().map(j=>j.file));
  for(const job of m32AccountRepeatPlan()) assert.deepEqual(readReport(await json(join(dir,job.file)),metadata.origin,job),rows.find(r=>r.file===job.file));
  const result=compareM32AccountRepeat(prior.summary.medians,first.rows,rows);
  for(const [k,v] of Object.entries(result))assert.deepEqual(summary[k],v,`M3.2 repeat summary differs: ${k}`);
  assert.deepEqual(rows.map(r=>r.performance),[73,65,65]);assert.deepEqual(result.combined.map(r=>r.performance),[100,82,99,69]);
  return {hashes,combined:result.combined};
}

// Release candidate: preserve the original route/device references and the reviewed M3.3 series.
export const releaseMeasurement = 'M3 final-tree working-tree snapshot';
export const releaseSourceCount = 255;
export const releaseSourceDigest = 'cebccd8671a856a6a6b3497be674141891058238b864f10197314b15ce17142b';
export const m33ReviewedHashes = Object.freeze({
  "account-detail-desktop-1.json": "517b389cb160941f8baa8d611176b8952b8727ca24bb085503ed7e77f936cdea",
  "account-detail-desktop-2.json": "8215096605fd7ee578b7fa4445adc99401f3fd30473e6e5e8b1c59310a86664e",
  "account-detail-desktop-3.json": "792148b65e6aea0bb15cbe4b23c29194b2a55127cdc01c916996bc5510084130",
  "account-detail-mobile-1.json": "0c59cc95e33f5dbcc79888637ca8b8c5451b39337c930e00a18294217df9ea0b",
  "account-detail-mobile-2.json": "5ba6a675463ddca7d4556227bcbac0358723105878fcfc1f909db6cdf97178a7",
  "account-detail-mobile-3.json": "e31de8f244725dace01fd6a7f54f16ea6ae4d99c42ad4a5330621bdc03f47111",
  "metadata.json": "c0bed84a92b283fbfb7cb68d3c3443e77a4e414b9a120825249095a020ababd1",
  "summary.json": "0f63bdc3eeeb71284e3a370b44dd1277f2f3480646845ab718b4e713fef8bd09",
  "transactions-desktop-1.json": "125af9c7ee6536090433ccd424e783d0e82e3bd3d6adc5b1147e8580bca793e5",
  "transactions-desktop-2.json": "1f4309b68fa05b7cb0defe8e3313cba277f190ebfae319a17d4f26a8adca5c55",
  "transactions-desktop-3.json": "aa964a77c3857449b80f3acf873a2b70ba94562e9a2d73fac854584ad873e90a",
  "transactions-mobile-1.json": "b98e862a02d654d34508cfe9cd20b1e2016acbef99c48af8b94d6aada1c2c811",
  "transactions-mobile-2.json": "76120bdd477f23936e5e0d9f2c9252cf5ff2fcb643fa7a7387491003b1c6d093",
  "transactions-mobile-3.json": "92a84d6d637126fce4b2445a21682bfcca9606af532898fed0ca307c1b524d86",
  "validated-runs.json": "b4aa355a2f076d1dff280f91220bc88dd1fd0ee33f1ae0d80d63dc4e51b3b590"
});
export const finalSafetyHash = '9f4cf66ad5c6a7139e08ddef208459d80fc072ba0163d0deaec2f37845895b7c';
export function verifyReleaseSource(files) {
  const entries=Object.keys(files).sort().map(name=>[name,files[name]]);
  assert.equal(entries.length,releaseSourceCount,'Release candidate source inventory differs');
  assert.equal(sha(JSON.stringify(entries)),releaseSourceDigest,'Release candidate source differs');
}
export function releaseBenchmarkEnv(env) {
  const clean={...env};
  for(const key of Object.keys(clean))if(/^(?:LEDGERLY_RECONCILIATION_|LEDGERLY_BATCH_|LEDGERLY_M3)/i.test(key))delete clean[key];
  return clean;
}
export async function verifyM33Reviewed(dir,prior) {
  for(const [name,hash] of Object.entries(m33ReviewedHashes))assert.equal(sha(await readFile(join(dir,name))),hash,`Reviewed M3.3 evidence mismatch: ${name}`);
  const metadata=await json(join(dir,'metadata.json')),rows=await json(join(dir,'validated-runs.json')),summary=await json(join(dir,'summary.json'));
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior.metadata,metadata,phase,m33Measurement);
  assert.equal(summary.complete,true);assert.equal(summary.unexpectedUpstream,0);assert.equal(summary.runs,12);
  assert.equal(summary.snapshotSha256,metadata.snapshotSha256);
  assert.deepEqual(summarize(rows),summary.medians);
  assert.deepEqual(summary.medians.map(row=>row.performance),[100,80,99,62]);
  for(const job of plan())assert.deepEqual(readReport(await json(join(dir,job.file)),metadata.origin,job),rows.find(row=>row.file===job.file));
  return summary.medians;
}
export async function verifyFinalSafety(path) {
  const bytes=await readFile(path);assert.equal(sha(bytes),finalSafetyHash,'Final safety evidence mismatch');
  const report=JSON.parse(bytes);assert.equal(report.passed,true);assert.equal(report.checkpoint,'complete');
  assert.equal(report.contentionRejected,true);assert.equal(report.reservationVerified,true);assert.equal(report.workerRestarted,true);assert.equal(report.priorPreserved,true);
  assert.deepEqual(report.writes,[{group:'330',direction:'apply',status:200,responseDiscarded:true}]);
  return finalSafetyHash;
}

const json = async path => JSON.parse(await readFile(path,'utf8'));
const writeJson = (path, value) => writeFile(path, JSON.stringify(value,null,2)+'\n');
const sleep = ms => new Promise(r => setTimeout(r,ms));
async function port() {
  const s=createServer();
  await new Promise((ok,bad)=>{s.once('error',bad);s.listen(0,'127.0.0.1',ok);});
  const p=s.address().port;
  await new Promise(ok=>s.close(ok));
  return p;
}
async function main() {
  const here=dirname(fileURLToPath(import.meta.url)), root=dirname(here);
  const npm=process.env.npm_execpath;
  assert(npm, 'Run npm run --prefix e2e c5:baseline');
  const args=process.argv.slice(2);
  assert(args.length===0 || (args.length===1 && ['--repeat-mobile','--repeat-mobile-corrected','--compare-m31','--compare-m31-repeat-mobile','--compare-m32','--compare-m32-repeat-account-mobile','--compare-m33','--compare-release'].includes(args[0])), 'Unknown C5 argument');
  const corrected=args[0]==='--repeat-mobile-corrected';
  const candidateRepeat=args[0]==='--compare-m31-repeat-mobile';
  const m32Repeat=args[0]==='--compare-m32-repeat-account-mobile';
  const m33=args[0]==='--compare-m33';
  const finalTree=args[0]==='--compare-release';
  const m32=args[0]==='--compare-m32'||m32Repeat||m33;
  const measurement=finalTree?releaseMeasurement:m33?m33Measurement:m32?m32Measurement:'M3.1e.3 working-tree snapshot';
  const candidate=args[0]==='--compare-m31'||candidateRepeat||m32||finalTree;
  const repeat=args.length===1&&!candidate, jobs=m32Repeat?m32AccountRepeatPlan():candidateRepeat?candidateMobilePlan():repeat?repeatPlan():plan();
  const originalDir=join(root,'integration','.local','c5-v1.2.0-headless');
  const prior=(repeat||candidate)?await verifyOriginalEvidence(originalDir):null;
  if(repeat||candidate)assert.equal(process.env.LEDGERLY_C5_CONTEXT,prior.metadata.ownerConditions,'Record matching actual power/load conditions before repeating');
  const failedDir=join(dirname(originalDir),'c5-v1.2.0-headless-mobile-repeat');
  let failedSummaryHash;
  if(corrected){
    const failedSummary=await readFile(join(failedDir,'summary.json'));
    verifyFailedRepeat(JSON.parse(failedSummary),await readdir(failedDir));
    failedSummaryHash=sha(failedSummary);
  }
  const correctedMedian=candidate?await verifyCorrectedEvidence(`${failedDir}-corrected`,prior):null;
  const comparisonDir=join(dirname(originalDir),'c5-M3.1e-comparison');
  const firstComparison=(candidateRepeat||m32)?await verifyCandidateComparison(comparisonDir,prior,correctedMedian):null;
  const m31Repeat=m32?await verifyM31Mobile(`${comparisonDir}-mobile-repeat`,prior,firstComparison,correctedMedian):null;
  const livePath=join(dirname(originalDir),'M3.2-real-apply-corrected-b00d461d3b82.json');
  if(m32)await verifyM32LiveEvidence(livePath);
  const m32Dir=join(dirname(originalDir),'c5-M3.2f-comparison');
  const m32First=(m32Repeat||m33)?await verifyM32Comparison(m32Dir,prior,firstComparison,m31Repeat,correctedMedian):null;
  const m33LivePath=join(dirname(originalDir),'M3.3b-real-undo.json');
  const m32Accepted=m33?await verifyM32AcceptedRepeat(`${m32Dir}-account-mobile-repeat`,prior,m32First):null;
  if(m33)await verifyM33LiveEvidence(m33LivePath);
  const m33Dir=join(dirname(originalDir),'c5-M3.3-comparison');
  const finalSafetyPath=join(dirname(originalDir),'M3.5d-final-safety-live.json');
  const reviewedM33=finalTree?await verifyM33Reviewed(m33Dir,prior):null;
  if(finalTree)await verifyFinalSafety(finalSafetyPath);
  const dir=finalTree?join(dirname(originalDir),'c5-M3-release-comparison'):m33?join(dirname(originalDir),'c5-M3.3-comparison'):m32Repeat?`${m32Dir}-account-mobile-repeat`:m32?m32Dir:candidateRepeat?`${comparisonDir}-mobile-repeat`:candidate?comparisonDir:corrected?`${failedDir}-corrected`:repeat?failedDir:originalDir;
  await mkdir(dirname(dir),{recursive:true});
  await mkdir(dir); // Exclusive; preserve incomplete and completed evidence.
  console.log(`C5 evidence: ${dir}`);
  let stage, blocker, app, browser, appLog, interrupted=false;
  const active=new Set();
  let unexpectedUpstream=0;
  const rows=[];
  const env={...(finalTree?releaseBenchmarkEnv(process.env):process.env),NEXT_TELEMETRY_DISABLED:'1',DEMO:'1',FIREFLY_TOKEN:'',DATA_IMPORTER_URL:'',LEDGERLY_STANDALONE:'0',DEMO_TRANSACTION_STRESS:'0',LEDGERLY_SESSION_SECRET:randomBytes(32).toString('hex')};
  delete env.NODE_ENV;
  if(m32){for(const key of Object.keys(env))if(/^(?:LEDGERLY_RECONCILIATION_|LEDGERLY_M32_|LEDGERLY_M33_)/i.test(key))delete env[key];}
  // Keep inherited npm access settings local; never print environment values or credentials.
  const run=async (exe,args,cwd,label,settings=env)=>{
    assert(!interrupted,'Interrupted; no further steps submitted');
    const f=await open(join(dir,`${label}.log`),'wx');
    try {
      const child=spawn(exe,args,{cwd,env:settings,stdio:['ignore',f.fd,f.fd],windowsHide:true});
      active.add(child);
      const code=await new Promise((ok,bad)=>{child.once('error',bad);child.once('close',(n)=>ok(n));}).finally(()=>active.delete(child));
      assert(!interrupted,'Interrupted; no further steps submitted');
      assert.equal(code,0,`${label} failed; inspect ${label}.log`);
    } finally { await f.close(); }
  };
  const closeChild=async child=>{
    if(!child || !child.pid || child.exitCode!==null || child.signalCode!==null)return;
    await new Promise(ok=>{child.once('close',ok);child.once('error',ok);child.kill();});
  };
  const onSignal=()=>{interrupted=true;for(const child of active) child.kill();if(app)app.kill();process.exitCode=130;};
  process.once('SIGINT',onSignal);process.once('SIGTERM',onSignal);
  try {
    console.log('[1/5] Verify immutable release and installed browser');
    await run('git',['rev-parse','--verify','refs/tags/v1.2.0^{commit}'],root,'release-commit');
    assert.equal((await readFile(join(dir,'release-commit.log'),'utf8')).trim(),commit,'Release tag mismatch. No reset or fetch performed.');
    const { chromium }=await import('@playwright/test');
    const chrome=chromium.executablePath();
    await access(chrome);
    stage=await mkdtemp(join(tmpdir(),'ledgerly-c5-'));
    const releaseSource=join(stage,'source'), tools=join(stage,'tools'), archive=join(stage,'release.tar');
    await mkdir(releaseSource);await mkdir(tools);
    const inputs=sourceInputs;
    await run('git',['archive','--format=tar',`--output=${archive}`,commit,...inputs],root,'release-archive');
    await run('tar',['-xf',archive,'-C',releaseSource],root,'release-extract');
    let source=releaseSource, candidateIdentity;
    if(candidate){
      await run('git',['rev-parse','--verify','HEAD'],root,'candidate-head');
      const head=(await readFile(join(dir,'candidate-head.log'),'utf8')).trim();
      assert.match(head,/^[0-9a-f]{40}$/);
      source=join(stage,'candidate');await mkdir(source);
      const {manifest,normalized}=await captureSource(root,source);
      if(finalTree)verifyReleaseSource(normalized);
      else if(m33)verifyM33Source(normalized);
      else if(m32){verifyM32Source(normalized);await verifyM32Delta(firstComparison.metadata.snapshotFiles,manifest,source);}
      else verifyCandidateSource(normalized);
      await retainComparableInputs(releaseSource,source,manifest);
      candidateIdentity={commit:head,referenceCommit:commit,measurement,snapshotSha256:sha(JSON.stringify(manifest)),snapshotFiles:manifest,originalEvidence:originalEvidenceHashes,correctedEvidence:correctedEvidenceHashes};
      if(candidateRepeat)verifySameCandidate(firstComparison.metadata,candidateIdentity);
      if(m32)Object.assign(candidateIdentity,{m31Snapshot:firstComparison.metadata.snapshotSha256,m31FirstEvidence:candidateComparisonHashes,m31RepeatEvidence:m31MobileHashes,m32LiveEvidence:m32LiveHash,writeGate:'disabled; DEMO=1; isolated upstream blocker'});
      if(m33)Object.assign(candidateIdentity,{m33LiveEvidence:m33LiveHash,m32FirstEvidence:m32ComparisonHashes,m32RepeatEvidence:m32Accepted.hashes});
      if(finalTree)Object.assign(candidateIdentity,{m33ReviewedEvidence:m33ReviewedHashes,finalSafetyEvidence:finalSafetyHash,normalizedSourceDigest:releaseSourceDigest,writeGate:'disabled; DEMO=1; isolated upstream blocker'});
      if(m32Repeat)verifyM32RepeatIdentity(m32First.metadata,candidateIdentity);
    }
    const fixture=await json(join(source,'mocks','fixtures.json'));
    assert.equal(fixture.accounts.find(a=>a.id==='1')?.attributes?.name,'Checking');
    assert.equal((await json(join(source,'package.json'))).version,'1.2.0');
    assert(fixture.transactions.every(g=>g.attributes.transactions.every(t=>t.date.startsWith(String(new Date().getFullYear())+'-'))),'Demo fixtures are outside the selected calendar year; do not benchmark an empty list.');
    // Fail closed if the app tries to access an upstream. DEMO normally handles all reads in-process.
    blocker=createHttpServer((req,res)=>{unexpectedUpstream++;req.resume();res.writeHead(503);res.end();});
    await new Promise((ok,bad)=>{blocker.once('error',bad);blocker.listen(0,'127.0.0.1',ok);});
    const p=await port(), origin=`http://127.0.0.1:${p}`;
    const upstream=`http://127.0.0.1:${blocker.address().port}`;
    Object.assign(env,{FIREFLY_URL:upstream,FIREFLY_PUBLIC_URL:upstream,LEDGERLY_ORIGIN:origin,CHROME_PATH:chrome});
    const metadata={commit,packageVersion:'1.2.0',lighthouseVersion:version,mode:'headless CLI; separate from historical Chrome DevTools dashboard',
      node:process.version,os:platform(),architecture:arch(),osRelease:release(),cpuModel:cpus()[0]?.model??null,cpuCount:cpus().length,
      ownerConditions:process.env.LEDGERLY_C5_CONTEXT||'Not supplied; power/display/background load unconfirmed',
      startedAt:new Date().toISOString(),localDate:new Date().toString(),origin,theme:'light via synthetic preference header; fresh Chrome per audit',
      fixture:{groups:fixture.transactions.length,journals:fixture.transactions.reduce((n,g)=>n+g.attributes.transactions.length,0),accounts:fixture.accounts.length,
        files:Object.fromEntries(await Promise.all(['fixtures.json','account-history.json','dashboard-fixtures.ts','handlers.ts'].map(async f=>[f,sha(await readFile(join(source,'mocks',f)))])))},
      applicationLockSha256:sha(await readFile(join(source,'package-lock.json'))),routes,devices};
    if(candidate){Object.assign(metadata,candidateIdentity);compareCandidateMetadata(prior.metadata,metadata,'environment',measurement);}
    else if(prior){compareRepeatMetadata(prior.metadata,metadata,'environment');metadata.repeatOf=originalEvidenceHashes;}
    if(candidateRepeat)metadata.repeatsComparison=candidateComparisonHashes;
    if(m32Repeat)metadata.repeatsM32Comparison=m32ComparisonHashes;
    if(corrected)metadata.correctsFailedRepeat={directory: "c5-v1.2.0-headless-mobile-repeat",summarySha256:failedSummaryHash};
    await writeJson(join(dir,'metadata.json'),metadata);
    console.log('[2/5] Install locked release dependencies and isolated Lighthouse');
    await run(process.execPath,[npm,'ci','--no-audit','--no-fund'],source,'app-install');
    await writeJson(join(tools,'package.json'),{name:'ledgerly-c5-local',private:true,version:'1.0.0'});
    await run(process.execPath,[npm,'install','--save-exact','--no-audit','--no-fund',`lighthouse@${version}`],tools,'lighthouse-install');
    const pkg=await json(join(tools,'node_modules','lighthouse','package.json'));
    assert.equal(pkg.version,version);const bin=resolve(tools,'node_modules','lighthouse',typeof pkg.bin==='string'?pkg.bin:pkg.bin.lighthouse);
    await access(bin);
    const toolLock=await readFile(join(tools,'package-lock.json'));
    metadata.lighthouseLockSha256=sha(toolLock);
    // Only retain public package/version/integrity fields, not arbitrary registry URLs.
    metadata.toolPackages=toolPackageInventory(JSON.parse(toolLock).packages);
    if(candidate)compareCandidateMetadata(prior.metadata,metadata,'tools',measurement);
    else if(prior)compareRepeatMetadata(prior.metadata,metadata,'tools');
    await writeJson(join(dir,'metadata.json'),metadata);
    console.log('[3/5] Build and start isolated production demo');
    await run(process.execPath,[npm,'run','build'],source,'production-build');
    appLog=await open(join(dir,'production-server.log'),'wx');
    app=spawn(process.execPath,[join(source,'node_modules','next','dist','bin','next'),'start','--hostname','127.0.0.1','--port',String(p)],{cwd:source,env,stdio:['ignore',appLog.fd,appLog.fd],windowsHide:true});
    let appError;app.once('error',err=>{appError=err;});
    let ready=false;
    for(let i=0;i<120;i++){
      if(interrupted||appError||app.exitCode!==null||app.signalCode!==null)break;
      try {const r=await fetch(origin+'/',{redirect:'manual',signal:AbortSignal.timeout(1500)});if(r.status===307 && new URL(r.headers.get('location'),origin).href===origin+'/dashboard'){ready=true;break;}}catch{}
      await sleep(500);
    }
    assert(ready,'Owned production demo did not become ready');
    // Preflight loaded content independently; not counted as a measured run.
    browser=await chromium.launch({headless:true,executablePath:chrome});
    metadata.browserVersion=browser.version();
    metadata.preflight=[];
    for(const route of routes) for(const d of devices){
      const ctx=await browser.newContext({viewport:{width:d.width,height:d.height},deviceScaleFactor:d.dpr,isMobile:d.mobile,hasTouch:d.mobile,colorScheme:'light',serviceWorkers:'block'});
      try {
        await ctx.addCookies([{name:'ledgerly_theme',value:'light',url:origin}]);
        await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
        const page=await ctx.newPage();const failures=[];const pageErrors=[];page.on('pageerror',()=>pageErrors.push('pageerror'));
        page.on('response',r=>{if(new URL(r.url()).pathname.startsWith('/api/')&&r.status()>=400)failures.push(r.status());});
        const response=await page.goto(origin+route.path,{waitUntil:'networkidle',timeout:30000});
        assert.equal(response?.status(),200);assert.equal(page.url(),origin+route.path);
        await page.getByRole('heading',{name:route.heading,exact:true}).waitFor({timeout:15000});
        if(route.name==='transactions')await page.getByText(`${metadata.fixture.journals} entries loaded`,{exact:true}).waitFor({timeout:15000});
        else {await page.getByRole('heading',{name:'Balance history',exact:true}).waitFor();await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();await page.getByText(fixture.transactions.flatMap(g=>g.attributes.transactions).find(t=>t.source_id==='1'||t.destination_id==='1').description,{exact:true}).first().waitFor({timeout:15000});}
        await page.waitForLoadState('networkidle');
        assert(!interrupted,'Interrupted; no further steps submitted');
        assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
        assert.equal(failures.length,0,'Preflight API failure');
        if(candidate){assert.equal(pageErrors.length,0,'Preflight runtime error');if(route.name==='account-detail')assert.equal(await page.getByRole('button',{name:'Reconcile',exact:true}).getAttribute('aria-expanded'),'false','Expected closed reconciliation preview');}
        assert.equal(await page.getByText('No transactions yet',{exact:true}).count(),0,'Empty account activity');
        metadata.preflight.push({route:route.name,device:d.name,heading:route.heading,theme:'light',entries:route.name==='transactions'?await page.getByText(`${metadata.fixture.journals} entries loaded`,{exact:true}).textContent():null});
      }finally{await ctx.close();}
    }
    await browser.close();browser=null;
    await writeJson(join(dir,'metadata.json'),metadata);
    if(candidate)compareCandidateMetadata(prior.metadata,metadata,'browser',measurement);
    else if(prior)compareRepeatMetadata(prior.metadata,metadata,'browser');
    console.log(`[4/5] Measure ${jobs.length} sequential fresh-browser audits`);
    for(const job of jobs){
      console.log(`Audit ${rows.length+1}/${jobs.length}: ${job.file}`);
      await run(process.execPath,[bin,...cliArgs(origin,job,join(dir,job.file))],tools,job.file.replace('.json','-lighthouse'));
      const row=readReport(await json(join(dir,job.file)),origin,job);
      if(prior)assert.equal(row.userAgent,prior.rows[0].userAgent,'Repeat browser user agent changed');
      rows.push(row);
      await writeJson(join(dir,'validated-runs.json'),rows);
      console.log(`Performance ${row.performance}; accessibility ${row.accessibility}`);
    }
    assert(!interrupted,'Interrupted; no further steps submitted');
    assert.equal(unexpectedUpstream,0,'Unexpected upstream request');
    const medians=summarize(rows,repeat,candidateRepeat,m32Repeat);
    if(prior)await verifyOriginalEvidence(originalDir);
    if(candidate)await verifyCorrectedEvidence(`${failedDir}-corrected`,prior);
    if(candidateRepeat||m32)await verifyCandidateComparison(comparisonDir,prior,correctedMedian);
    if(m32){await verifyM31Mobile(`${comparisonDir}-mobile-repeat`,prior,firstComparison,correctedMedian);await verifyM32LiveEvidence(livePath);}
    if(m32Repeat||m33)await verifyM32Comparison(m32Dir,prior,firstComparison,m31Repeat,correctedMedian);
    if(m33){await verifyM33LiveEvidence(m33LivePath);assert.deepEqual(await verifyM32AcceptedRepeat(`${m32Dir}-account-mobile-repeat`,prior,m32First),m32Accepted,'M3.2 repeat evidence changed during run');}
    if(finalTree){await verifyFinalSafety(finalSafetyPath);assert.deepEqual(await verifyM33Reviewed(m33Dir,prior),reviewedM33,'M3.3 evidence changed during run');}
    const m32RepeatResult=m32Repeat?compareM32AccountRepeat(prior.summary.medians,m32First.rows,rows):null;
    console.log('[5/5] Save evidence; close isolated processes');
    await writeJson(join(dir,'summary.json'),{complete:true,commit:candidate?candidateIdentity.commit:commit,medians,runs:rows.length,unexpectedUpstream,reviewRequired:true,...(candidate?{referenceCommit:commit,measurement:candidateIdentity.measurement,snapshotSha256:candidateIdentity.snapshotSha256,...(m32Repeat?{m32AccountMobileRepeat:true,...m32RepeatResult}:candidateRepeat?{candidateMobileRepeat:true,firstCandidateRetained:true,firstCandidateMedians:firstComparison.summary.medians,...compareMobileRepeat(prior.summary.medians,firstComparison.summary.medians,rows)}:{comparison:compareMedians(prior.summary.medians,medians)}),correctedMobileReference:correctedMedian,...(finalTree?{m33ReviewedEvidence:m33ReviewedHashes,finalSafetyEvidence:finalSafetyHash,normalizedSourceDigest:releaseSourceDigest,m33Context:compareMedians(reviewedM33,medians)}:{}),...(m33?{m33LiveEvidence:m33LiveHash,m32Context:compareMedians(m32Accepted.combined,medians)}:{}),...(m32?{m31Context:compareM31Context(firstComparison.rows,m31Repeat.rows,m32Repeat?m32RepeatResult.combined:medians),m32LiveEvidence:m32LiveHash}: {})}:{}),...(repeat?{repeat:true,originalRetained:true,originalMobile:prior.summary.medians.find(m=>m.route==='transactions'&&m.device==='mobile')}: {})});
    console.table(medians.map(({route,device,performance,accessibility,lcpMs,tbtMs,cls,scoreSpread})=>({route,device,performance,accessibility,lcpMs,tbtMs,cls,scoreSpread})));
  }catch(error){
    await writeJson(join(dir,'summary.json'),{complete:false,referenceCommit:commit,measurement:candidate?measurement:undefined,commit:candidate?null:commit,runs:rows.length,unexpectedUpstream,error:error instanceof Error?error.message:'Unknown failure'});
    throw error;
  }finally{
    process.removeListener('SIGINT',onSignal);process.removeListener('SIGTERM',onSignal);
    if(browser)await browser.close();
    await Promise.allSettled([...active].map(closeChild));
    await closeChild(app);if(appLog)await appLog.close();
    if(blocker)await new Promise(ok=>blocker.close(ok));
    if(stage)await rm(stage,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
  console.log('C5 raw reports complete; review required before acceptance.');
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error(error instanceof Error?error.message:'C5 benchmark failed');process.exitCode=1;});
