import test from 'node:test';
import assert from 'node:assert/strict';
import { cliArgs, plan, readReport, summarize, version, repeatPlan, compareRepeatMetadata, originalEvidenceHashes, toolPackageInventory, verifyFailedRepeat, commit } from './c5-baseline.mjs';
const origin='http://127.0.0.1:41234';
const metrics=['first-contentful-paint','largest-contentful-paint','speed-index','total-blocking-time','cumulative-layout-shift'];
function fake(job=plan()[0]){
  const d=job.device,url=origin+job.route.path;
  const apis=job.route.name==='transactions'?['/api/ff/v1/transactions?page=1&limit=50']:['/api/ff/v1/accounts/1','/api/ff/v1/accounts/1/transactions?page=1&limit=50'];
  return {lighthouseVersion:version,requestedUrl:url,finalDisplayedUrl:url,
    configSettings:{formFactor:d.name,throttlingMethod:'simulate',screenEmulation:{width:d.width,height:d.height,deviceScaleFactor:d.dpr,mobile:d.mobile,disabled:false},throttling:{cpuSlowdownMultiplier:d.slowdown,rttMs:d.rtt,throughputKbps:d.throughput},disableStorageReset:false,extraHeaders:{Cookie:'ledgerly_theme=light'}},
    categories:{performance:{score:.8+job.run/100},accessibility:{score:1}},
    audits:{...Object.fromEntries(metrics.map(k=>[k,{numericValue:k==='cumulative-layout-shift'?0:job.run*100}])), 'network-requests':{details:{items:[{url,statusCode:200,finished:true},...apis.map(p=>({url:origin+p,statusCode:200,finished:true}))]}}},
    environment:{benchmarkIndex:2000,hostUserAgent:'Synthetic same Chrome'}};
}
test('twelve distinct route-device-run files and 3 per series',()=>{const p=plan();assert.equal(p.length,12);assert.equal(new Set(p.map(x=>x.file)).size,12);for(const route of ['transactions','account-detail'])for(const d of ['mobile','desktop'])assert.equal(p.filter(x=>x.route.name===route&&x.device.name===d).length,3);});
test('desktop and mobile CLI settings differ; never audit another origin',()=>{const [d]=plan(),m=plan()[3];assert(cliArgs(origin,d,'x').includes('--preset=desktop'));assert(cliArgs(origin,m,'y').includes('--screenEmulation.mobile=true'));assert(!cliArgs(origin,m,'y').includes('--preset=desktop'));assert.throws(()=>cliArgs(origin,{...d,route:{path:'https://example.com'}},'x'));});
test('valid report retains numeric scores and metrics for both routes/devices',()=>{for(const p of plan()){const row=readReport(fake(p),origin,p);assert.equal(row.performance,80+p.run);assert.equal(row.cls,0);}});
test('runtime error, wrong version, or redirect rejected',()=>{const p=plan()[0];for(const change of [{runtimeError:{code:'ERR'}},{lighthouseVersion:'other'},{finalDisplayedUrl:origin+'/dashboard'}])assert.throws(()=>readReport({...fake(p),...change},origin,p));});
test('wrong viewport, throttle, cache or theme rejected',()=>{const p=plan()[0];for(const change of [l=>l.configSettings.screenEmulation.width=579,l=>l.configSettings.throttling.cpuSlowdownMultiplier=4,l=>l.configSettings.disableStorageReset=true,l=>l.configSettings.extraHeaders.Cookie='ledgerly_theme=dark']){const l=fake(p);change(l);assert.throws(()=>readReport(l,origin,p));}});
test('missing, failed, or external requests cannot be accepted',()=>{const p=plan()[0];for(const change of [x=>x.pop(),x=>x[1].statusCode=500,x=>x[1].finished=false,x=>x.push({url:'https://example.com/',statusCode:200})]){const l=fake(p);change(l.audits['network-requests'].details.items);assert.throws(()=>readReport(l,origin,p));}});
test('missing metrics or nonnumeric scores cannot be zero-filled',()=>{const p=plan()[0];for(const change of [l=>delete l.audits['largest-contentful-paint'],l=>l.categories.performance.score=null,l=>l.audits['total-blocking-time'].numericValue=NaN]){const l=fake(p);change(l);assert.throws(()=>readReport(l,origin,p));}});
test('median computed independently, rejects incomplete or duplicate rows and changed browser',()=>{const rows=plan().map(p=>readReport(fake(p),origin,p));const result=summarize(rows);assert.equal(result.length,4);for(const r of result){assert.equal(r.performance,82);assert.equal(r.tbtMs,200);assert.equal(r.scoreSpread,2);}assert.throws(()=>summarize(rows.slice(1)));assert.throws(()=>summarize([...rows.slice(1),rows[1]]));assert.throws(()=>summarize([{...rows[0],userAgent:'other'},...rows.slice(1)]));});

test('targeted repeat contains only the three mobile transaction runs',()=>{
  const jobs=repeatPlan();assert.deepEqual(jobs.map(j=>j.file),[1,2,3].map(n=>`transactions-mobile-${n}.json`));
  assert(jobs.every(j=>j.device.name==='mobile'&&j.route.name==='transactions'));
  const rows=jobs.map(j=>readReport(fake(j),origin,j));const [m]=summarize(rows,true);
  assert.equal(m.performance,82);assert.equal(m.reviewNoise,false);assert.equal(summarize(rows,true).length,1);
  assert.throws(()=>summarize(rows));assert.throws(()=>summarize(rows.slice(1),true));
  assert.throws(()=>summarize([rows[0],rows[0],rows[2]],true));
  assert.throws(()=>summarize([rows[0],rows[1],readReport(fake(plan()[0]),origin,plan()[0])],true));
});
test('repeat flags noisy results without discarding a measured run',()=>{
  const rows=repeatPlan().map(j=>readReport(fake(j),origin,j));rows[0].performance=70;rows[2].performance=90;
  const [m]=summarize(rows,true);assert.deepEqual(m.runs,[70,82,90]);assert.equal(m.performance,82);assert.equal(m.scoreSpread,20);assert.equal(m.reviewNoise,true);
});
test('repeat metadata requires matching fixture, environment, tools and browser',()=>{
  const metadata={commit:'release',packageVersion:'1.2.0',lighthouseVersion:version,mode:'headless',node:'node',os:'win32',architecture:'x64',osRelease:'os',cpuModel:'cpu',cpuCount:8,ownerConditions:'AC power',theme:'light',fixture:{groups:30},applicationLockSha256:'app-lock',routes:[],devices:[],lighthouseLockSha256:'tool-lock',toolPackages:{a:{version:'1'}},browserVersion:'browser',preflight:[{entries:'30 entries loaded'}]};
  for(const phase of ['environment','tools','browser'])compareRepeatMetadata(metadata,structuredClone(metadata),phase);
  for(const [phase,key,value] of [['environment','fixture',{groups:29}],['environment','ownerConditions','battery'],['environment','node','other'],['tools','toolPackages',{a:{version:'2'}}],['tools','lighthouseLockSha256','different'],['browser','browserVersion','different'],['browser','preflight',[]]])assert.throws(()=>compareRepeatMetadata(metadata,{...metadata,[key]:value},phase),/Repeat differs/);
  assert.throws(()=>compareRepeatMetadata(metadata,{},'environment'),/Missing comparable metadata/);
});
test('original evidence manifest covers all 12 reports and the three metadata files',()=>{
  assert.equal(Object.keys(originalEvidenceHashes).length,15);
  for(const f of [...plan().map(j=>j.file),'metadata.json','summary.json','validated-runs.json'])assert.match(originalEvidenceHashes[f],/^[0-9a-f]{64}$/);
});


test('tool inventory matches persisted JSON with omitted integrity, preserves actual values',()=>{
  const packages={'':{version:'1.0.0'},'node_modules/pkg':{version:'2.3.6',integrity:'sha512-real'}};
  const saved=JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(packages).map(([k,v])=>[k,{version:v.version,integrity:v.integrity}]))));
  const prior={lighthouseLockSha256:'same',toolPackages:saved};
  const current={lighthouseLockSha256:'same',toolPackages:toolPackageInventory(packages)};
  compareRepeatMetadata(prior,current,'tools');
  assert.deepEqual(current.toolPackages[''],{version:'1.0.0'});
  for(const [key,value] of [['version','2.3.7'],['integrity','sha512-changed'],['integrity',undefined],['integrity',null]]){
    const changed=structuredClone(packages);changed['node_modules/pkg'][key]=value;
    assert.throws(()=>compareRepeatMetadata(prior,{...current,toolPackages:toolPackageInventory(changed)},'tools'),/Repeat differs/);
  }
  assert.throws(()=>compareRepeatMetadata(prior,{...current,lighthouseLockSha256:'changed'},'tools'),/Repeat differs/);
});
test('corrected repeat permits only the observed zero-run metadata failure',()=>{
  const summary={complete:false,commit,runs:0,unexpectedUpstream:0,error:'Repeat differs from reviewed baseline: toolPackages\n+ actual - expected'};
  verifyFailedRepeat(summary,['summary.json','metadata.json','lighthouse-install.log']);
  for(const change of [{complete:true},{commit:'other'},{runs:1},{unexpectedUpstream:1},{error:'other'}])assert.throws(()=>verifyFailedRepeat({...summary,...change},[]));
  for(const f of ['validated-runs.json','transactions-mobile-1.json','transactions-mobile-1-lighthouse.log'])assert.throws(()=>verifyFailedRepeat(summary,[f]));
});

// Cumulative comparison: preserve the baseline and audit the actual working source.
import { captureSource, verifyCandidateSource, retainComparableInputs, compareCandidateMetadata, compareMedians, expectedCandidateFiles, correctedEvidenceHashes } from './c5-baseline.mjs';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
test('candidate must include the exact seven delivered reconciliation files',()=>{
  assert.equal(Object.keys(expectedCandidateFiles).length,7);
  verifyCandidateSource({...expectedCandidateFiles});
  for(const name of Object.keys(expectedCandidateFiles)){
    const missing={...expectedCandidateFiles};delete missing[name];assert.throws(()=>verifyCandidateSource(missing),/Missing or different M3.1 source/);
    assert.throws(()=>verifyCandidateSource({...expectedCandidateFiles,[name]:'changed'}),/Missing or different M3.1 source/);
  }
});
test('private snapshot copies real working-tree bytes and records both byte and normalized hashes',async()=>{
  const stage=await mkdtemp(join(tmpdir(),'c5-snapshot-test-'));
  try{
    const root=join(stage,'root'),dest=join(stage,'copy');await mkdir(join(root,'app'),{recursive:true});await mkdir(dest);
    await writeFile(join(root,'app','new.ts'),'export const a=1;\r\n');
    const hashes=await captureSource(root,dest,['app']);
    assert.equal(await readFile(join(dest,'app','new.ts'),'utf8'),'export const a=1;\r\n');
    assert.equal(hashes.manifest['app/new.ts'],digest('export const a=1;\r\n'));
    assert.equal(hashes.normalized['app/new.ts'],digest('export const a=1;\n'));
    await writeFile(join(root,'app','new.ts'),'changed');assert.equal(await readFile(join(dest,'app','new.ts'),'utf8'),'export const a=1;\r\n');
  }finally{await rm(stage,{recursive:true,force:true});}
});
test('source snapshot refuses hidden credential files, generated directories and archives',async()=>{
  const stage=await mkdtemp(join(tmpdir(),'c5-private-test-'));
  try{
    const root=join(stage,'root');await mkdir(join(root,'app'),{recursive:true});
    for(const [i,name] of ['.env.local','dump.zip','backup.key','node_modules'].entries()){
      const path=join(root,'app',name);if(name==='node_modules')await mkdir(path);else await writeFile(path,'not copied');
      const dest=join(stage,`dest-${i}`);await mkdir(dest);
      await assert.rejects(captureSource(root,dest,['app']),/Unexpected/);await rm(path,{recursive:true,force:true});
    }
  }finally{await rm(stage,{recursive:true,force:true});}
});
test('unchanged fixture and dependency bytes can be restored across CRLF; changed inputs fail closed',async()=>{
  const stage=await mkdtemp(join(tmpdir(),'c5-comparable-test-'));
  try{
    const release=join(stage,'release'),candidate=join(stage,'candidate');
    for(const root of [release,candidate])await mkdir(join(root,'mocks'),{recursive:true});
    const files=['mocks/fixture.json','package.json','package-lock.json'];
    for(const name of files){await writeFile(join(release,name),'{}\r\n');await writeFile(join(candidate,name),'{}\n');}
    const manifest={};await retainComparableInputs(release,candidate,manifest);
    for(const name of files){assert.equal(await readFile(join(candidate,name),'utf8'),'{}\r\n');assert.equal(manifest[name],digest('{}\r\n'));}
    await writeFile(join(candidate,'mocks','fixture.json'),'{"changed":true}');await assert.rejects(retainComparableInputs(release,candidate,manifest),/Noncomparable/);
  }finally{await rm(stage,{recursive:true,force:true});}
});
test('candidate metadata allows a new HEAD but does not relax toolchain or fixture comparison',()=>{
  const prior={commit,packageVersion:'1.2.0',lighthouseVersion:version,mode:'headless',node:'node',os:'win32',architecture:'x64',osRelease:'os',cpuModel:'cpu',cpuCount:8,ownerConditions:'AC power',theme:'light',fixture:{groups:30},applicationLockSha256:'app-lock',routes:[],devices:[],lighthouseLockSha256:'tool-lock',toolPackages:{a:{version:'1'}},browserVersion:'browser',preflight:[{entries:'30 entries loaded'}]};
  const candidate={...prior,commit:'a'.repeat(40),referenceCommit:commit,measurement:'M3.1e.3 working-tree snapshot',snapshotSha256:'b'.repeat(64)};
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior,candidate,phase);
  for(const [phase,key,value] of [['environment','fixture',{groups:31}],['environment','applicationLockSha256','different'],['environment','ownerConditions','battery'],['tools','lighthouseLockSha256','different'],['browser','browserVersion','different'],['environment','referenceCommit','bad'],['environment','snapshotSha256','bad']])assert.throws(()=>compareCandidateMetadata(prior,{...candidate,[key]:value},phase));
});
test('comparison uses original medians, flags drops above five, noise, accessibility and CLS without auto-accepting',()=>{
  const before=summarize(plan().map(p=>readReport(fake(p),origin,p)));
  const after=structuredClone(before);
  after[0].performance=77;after[1].performance=76;after[1].reviewNoise=true;after[2].accessibility=94;after[2].cls=.11;after[3].scriptTransferBytes=10241;
  const result=compareMedians(before,after);
  assert.equal(result[0].delta.performance,-5);assert(!result[0].review.includes('performance-drop-over-five'));
  assert.deepEqual(result[1].review,['performance-drop-over-five','repeat-noisy-current-series']);
  assert.deepEqual(result[2].review,['accessibility-review','cls-over-budget']);assert(result[3].review.includes('script-transfer-growth-review-not-gzip-measurement'));
  assert(result.every(r=>r.belowPerformanceGoal));assert.throws(()=>compareMedians(before,after.slice(1)));assert.throws(()=>compareMedians(before,[after[0],after[0],after[2],after[3]]));
  assert.equal(Object.keys(correctedEvidenceHashes).length,6);
});

import {candidateMobilePlan, candidateComparisonHashes, verifySameCandidate, compareMobileRepeat} from './c5-baseline.mjs';
test('candidate repeat measures exactly both mobile routes, three each, no desktop',()=>{
  const jobs=candidateMobilePlan();assert.equal(jobs.length,6);assert(jobs.every(j=>j.device.name==='mobile'));
  const rows=jobs.map(j=>readReport(fake(j),origin,j));assert.equal(summarize(rows,false,true).length,2);
  assert.throws(()=>summarize(rows));assert.throws(()=>summarize(rows.slice(1),false,true));
  assert.throws(()=>summarize([...rows.slice(0,5),rows[0]],false,true));
  assert.throws(()=>summarize([...rows.slice(0,5),readReport(fake(plan()[0]),origin,plan()[0])],false,true));
});
test('first comparison manifest includes all twelve reports and metadata',()=>{
  assert.equal(Object.keys(candidateComparisonHashes).length,15);
  for(const f of [...plan().map(j=>j.file),'metadata.json','summary.json','validated-runs.json'])assert.match(candidateComparisonHashes[f],/^[0-9a-f]{64}$/);
});
test('candidate repeat refuses changed source bytes, file inventory, commit or reference',()=>{
  const snapshotFiles={'app/page.tsx':digest('source')};
  const original={commit,referenceCommit:commit,measurement:'M3.1e.3 working-tree snapshot',snapshotFiles,snapshotSha256:digest(JSON.stringify(snapshotFiles)),originalEvidence:originalEvidenceHashes,correctedEvidence:correctedEvidenceHashes};
  verifySameCandidate(original,structuredClone(original));
  for(const changed of [{commit:'other'},{snapshotSha256:'other'},{snapshotFiles:{...snapshotFiles,'app/extra.ts':'x'}},{snapshotFiles:{'app/page.tsx':digest('changed')}},{referenceCommit:'other'},{measurement:'other'},{correctedEvidence:{}}])assert.throws(()=>verifySameCandidate(original,{...original,...changed}));
  const bad={...original,snapshotSha256:'bad'};assert.throws(()=>verifySameCandidate(bad,bad),/digest mismatch/);
});
test('repeat comparison retains first candidate desktops and both mobile series without choosing better runs',()=>{
  const first=summarize(plan().map(j=>readReport(fake(j),origin,j)));
  const original=structuredClone(first);first[1].performance=95;first[3].performance=96;
  const rows=candidateMobilePlan().map(j=>readReport(fake(j),origin,j));
  rows.filter(r=>r.route==='account-detail').forEach((r,i)=>{r.performance=[70,60,80][i]});
  const result=compareMobileRepeat(original,first,rows);
  assert.deepEqual(result.medians.map(m=>m.performance),[82,70]);assert.equal(result.combined[0],first[0]);assert.equal(result.combined[2],first[2]);
  assert.equal(result.combined[3].performance,70);assert.equal(result.firstComparison[3].current,96);assert.deepEqual(result.comparison[3].review,['performance-drop-over-five','repeat-noisy-current-series']);
});

import {m32Measurement,m32ExpectedFiles,m31MobileHashes,m32LiveHash,verifyM32Source,verifyM32Delta,compareM31Context,verifyM32LiveEvidence} from './c5-baseline.mjs';
test('M3.2 source guard requires delivered corrected files and unchanged M3.1 prerequisites',()=>{
  const expected={...expectedCandidateFiles,...m32ExpectedFiles};verifyM32Source(expected);
  for(const name of Object.keys(expected)){const altered={...expected,[name]:'0'.repeat(64)};assert.throws(()=>verifyM32Source(altered),/Missing or different M3.2 source/);}
  assert.match(m32ExpectedFiles['lib/firefly/reconciliation-execution.ts'],/^[a-f0-9]{64}$/);
  assert.match(m32ExpectedFiles['app/api/reconciliation/flag/route.ts'],/^[a-f0-9]{64}$/);
  assert.equal(Object.keys(m31MobileHashes).length,9);
});
test('M3.2 delta allows only delivered changes and line-ending differences in other files',async()=>{
  const d=await mkdtemp(join(tmpdir(),'c5-m32-delta-'));
  try{
    const f='app/stable.ts',added='lib/firefly/reconciliation-execution.ts';await mkdir(join(d,'app'));await writeFile(join(d,f),'stable\n');
    const prior={[f]:digest('stable\r\n')};const current={[f]:digest('stable\n'),[added]:m32ExpectedFiles[added]};
    await verifyM32Delta(prior,current,d);
    await assert.rejects(verifyM32Delta(prior,{...current,'app/extra.ts':'x'},d),/Unexpected new/);
    await assert.rejects(verifyM32Delta(prior,{[added]:m32ExpectedFiles[added]},d),/Missing prior/);
    await writeFile(join(d,f),'changed\n');await assert.rejects(verifyM32Delta(prior,{...current,[f]:digest('changed\n')},d),/Unreviewed C5 source change/);
  }finally{await rm(d,{recursive:true,force:true});}
});
test('M3.2 metadata has its own explicit measurement identity but identical comparison settings',()=>{
  const prior={commit,packageVersion:'1.2.0',lighthouseVersion:version,mode:'headless',node:'node',os:'win32',architecture:'x64',osRelease:'os',cpuModel:'cpu',cpuCount:8,ownerConditions:'AC power',theme:'light',fixture:{groups:30},applicationLockSha256:'app-lock',routes:[],devices:[],lighthouseLockSha256:'tool-lock',toolPackages:{},browserVersion:'browser',preflight:[]};
  const current={...prior,referenceCommit:commit,measurement:m32Measurement,snapshotSha256:'b'.repeat(64)};
  for(const phase of ['environment','tools','browser'])compareCandidateMetadata(prior,current,phase,m32Measurement);
  assert.throws(()=>compareCandidateMetadata(prior,current,'environment'));
  assert.throws(()=>compareCandidateMetadata(prior,{...current,ownerConditions:'battery'},'environment',m32Measurement));
});
test('M3.1 context uses all six mobile scores and never replaces the immutable baseline',()=>{
  const first=plan().map(p=>readReport(fake(p),origin,p)),repeat=candidateMobilePlan().map(p=>readReport(fake(p),origin,p));
  first.filter(r=>r.device==='mobile').forEach((r,i)=>{r.performance=[84,82,74,64,62,70][i]});
  repeat.forEach((r,i)=>{r.performance=[80,79,86,60,70,66][i]});
  const now=summarize(plan().map(p=>readReport(fake(p),origin,p)));now[3].performance=59;
  const c=compareM31Context(first,repeat,now);assert.deepEqual(c.map(r=>r.previous),[82,81,82,65]);assert.equal(c[3].reviewPriorDrop,true);
  assert.equal(c[3].delta,-6);assert.throws(()=>compareM31Context(first,repeat.slice(1),now));
});
test('M3.2 live evidence guard rejects substitutes, including fabricated PASS reports',async()=>{
  const d=await mkdtemp(join(tmpdir(),'c5-m32-report-'));
  try{const f=join(d,'report.json');await writeFile(f,JSON.stringify({checkpoint:'passed',passed:true}));await assert.rejects(verifyM32LiveEvidence(f),/Reviewed M3.2e evidence mismatch/);assert.match(m32LiveHash,/^[a-f0-9]{64}$/);}finally{await rm(d,{recursive:true,force:true});}
});

import {m32AccountRepeatPlan,m32ComparisonHashes,compareM32AccountRepeat,verifyM32RepeatIdentity} from './c5-baseline.mjs';
test('M3.2 repeat audits only account mobile; exact plan and duplicate guard',()=>{
  const jobs=m32AccountRepeatPlan();assert.equal(jobs.length,3);assert(jobs.every(j=>j.route.name==='account-detail'&&j.device.mobile));
  const rows=jobs.map(j=>readReport(fake(j),origin,j));assert.equal(summarize(rows,false,false,true).length,1);
  assert.throws(()=>summarize(rows.slice(1),false,false,true));assert.throws(()=>summarize([rows[0],rows[0],rows[2]],false,false,true));
  assert.throws(()=>summarize([rows[0],rows[1],readReport(fake(plan()[0]),origin,plan()[0])],false,false,true));
});
test('M3.2 first comparison pins every report',()=>{
  assert.equal(Object.keys(m32ComparisonHashes).length,15);for(const f of [...plan().map(j=>j.file),'metadata.json','summary.json','validated-runs.json'])assert.match(m32ComparisonHashes[f],/^[a-f0-9]{64}$/);
});
test('M3.2 repeat requires exactly the prior snapshot and gate identity',()=>{
  const snapshotFiles={'app/page.tsx':digest('source')};const identity={commit,referenceCommit:commit,measurement:m32Measurement,snapshotFiles,snapshotSha256:digest(JSON.stringify(snapshotFiles)),originalEvidence:originalEvidenceHashes,correctedEvidence:correctedEvidenceHashes,m31Snapshot:'prior',m31FirstEvidence:candidateComparisonHashes,m31RepeatEvidence:m31MobileHashes,m32LiveEvidence:m32LiveHash,writeGate:'disabled; DEMO=1; isolated upstream blocker'};
  verifyM32RepeatIdentity(identity,structuredClone(identity));
  for(const change of [{snapshotFiles:{}},{commit:'changed'},{m32LiveEvidence:'changed'},{writeGate:'enabled'},{m31RepeatEvidence:{}},{measurement:'changed'}])assert.throws(()=>verifyM32RepeatIdentity(identity,{...identity,...change}));
});
test('M3.2 repeat preserves all six scores, retains other nine runs, never picks best series',()=>{
  const first=plan().map(j=>readReport(fake(j),origin,j));const baseline=summarize(first);first.filter(r=>r.route==='account-detail'&&r.device==='mobile').forEach((r,i)=>{r.performance=[77,76,65][i]});
  const rows=m32AccountRepeatPlan().map(j=>readReport(fake(j),origin,j));rows.forEach((r,i)=>{r.performance=[60,61,62][i]});
  const result=compareM32AccountRepeat(baseline,first,rows);assert.deepEqual(result.combined[3].runs,[77,76,65,60,61,62]);assert.equal(result.combined[3].performance,63.5);assert.equal(result.medians[0].performance,61);assert.equal(result.combined[3].scoreSpread,17);assert.equal(result.combined[3].reviewNoise,true);assert.deepEqual(result.combined.slice(0,3),summarize(first).slice(0,3));assert.equal(result.firstComparison[3].current,76);assert.equal(result.repeatComparison[3].current,61);assert.throws(()=>compareM32AccountRepeat(baseline,first,rows.map(r=>({...r,userAgent:'different'}))));
});

import {m33ExpectedSource,verifyM33Source,verifyM33LiveEvidence} from './c5-baseline.mjs';
test('M3.3 exact source inventory and hashes reject unexpected, missing or changed files',()=>{
  verifyM33Source({...m33ExpectedSource});const name=Object.keys(m33ExpectedSource)[0];
  assert.throws(()=>verifyM33Source({...m33ExpectedSource,[name]:'bad'}));
  const missing={...m33ExpectedSource};delete missing[name];assert.throws(()=>verifyM33Source(missing));
  assert.throws(()=>verifyM33Source({...m33ExpectedSource,'app/extra.ts':'bad'}));
});
test('M3.3 live evidence refuses synthetic pass substitutes',async()=>{
  const d=await mkdtemp(join(tmpdir(),'c5-m33-report-'));
  try{const f=join(d,'report.json');await writeFile(f,JSON.stringify({passed:true}));await assert.rejects(verifyM33LiveEvidence(f),/evidence mismatch/);}finally{await rm(d,{recursive:true,force:true});}
});

import {releaseMeasurement,releaseSourceCount,releaseSourceDigest,verifyReleaseSource,releaseBenchmarkEnv,m33ReviewedHashes,verifyM33Reviewed,verifyFinalSafety} from './c5-baseline.mjs';
test('release comparison requires the exact candidate source digest and inventory',()=>{
  assert.equal(releaseMeasurement,'M3 final-tree working-tree snapshot');assert.match(releaseSourceDigest,/^[a-f0-9]{64}$/);
  assert.throws(()=>verifyReleaseSource({}),/inventory differs/);
  const fake=Object.fromEntries(Array.from({length:releaseSourceCount},(_,i)=>[`file-${i}`,digest('fake')]));
  assert.throws(()=>verifyReleaseSource(fake),/source differs/);
});
test('release benchmark strips batch, reconciliation and M3 activation settings without mutating parent environment',()=>{
  const env={LEDGERLY_BATCH_PRODUCTION:'1',LEDGERLY_BATCH_STORE_SECRET:'private',LEDGERLY_RECONCILIATION_DISPOSABLE:'1',LEDGERLY_M35_FINAL_LIVE_APPROVAL:'private',LEDGERLY_C5_CONTEXT:'same conditions',PATH:'path'};
  assert.deepEqual(releaseBenchmarkEnv(env),{LEDGERLY_C5_CONTEXT:'same conditions',PATH:'path'});assert.equal(env.LEDGERLY_BATCH_PRODUCTION,'1');
});
test('release comparison pins all reviewed M3.3 raw reports and rejects fabricated evidence',async()=>{
  assert.equal(Object.keys(m33ReviewedHashes).length,15);
  for(const name of [...plan().map(j=>j.file),'metadata.json','summary.json','validated-runs.json'])assert.match(m33ReviewedHashes[name],/^[a-f0-9]{64}$/);
  const d=await mkdtemp(join(tmpdir(),'c5-release-evidence-'));
  try{await writeFile(join(d,Object.keys(m33ReviewedHashes)[0]),'{}');await assert.rejects(verifyM33Reviewed(d,{}),/Reviewed M3.3 evidence mismatch/);const f=join(d,'safety.json');await writeFile(f,'{"passed":true}');await assert.rejects(verifyFinalSafety(f),/Final safety evidence mismatch/);}finally{await rm(d,{recursive:true,force:true});}
});
