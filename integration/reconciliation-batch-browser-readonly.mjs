// M3.5d.4c.1: real browser, original financial state, copied authenticated records only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstat,readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {scope} from './reconciliation-batch-apply-undo.mjs';
import {priorHashes,verifyFixture,exclusive,pinned} from './reconciliation-batch-fixture.mjs';
import {inventory,liveEmail} from './reconciliation-apply-real.mjs';
import {check} from './seed.mjs';
import {snapshotHash} from './reconciliation-preview-real.mjs';

export const browserReadOnlyName='M3.5d-browser-readonly';
export const oldApply='19737459-fb17-42cd-a067-06da5f721ba3';
export const oldUndo='7a2a5158-55af-4715-9956-e98ad9d8b580';
export const acceptedReports=Object.freeze({
  'M3.5d-fixture.json':'e0322060dd92424e2c814be7948457d88d42c3d4ef3ea56027f0ba38b322a37d',
  'M3.5d-apply-undo.json':'9452701c5e3ca00cb51eb13d01090db64801a9ee42ae09f9f0eea3c5298e57aa',
  'M3.5d-compatibility.json':'c23c622c0aabb3378de2761f078b7b596f6716da6d5f4122fb1c3d068e466b7f',
  'M3.5d-compatibility-apply-undo.json':'063c82b02d1e076da40f2679e2aff9c455e0cd3a459d34bef33b01bc9264c1a9',
  'M3.5d-compatibility-failure-diagnostic.json':'c53e2b3ed241d8706382ff189963fbf4525794a5a46562878c965cf1b651bda1',
  'M3.5d-compatibility-remaining.json':'c7614de1c68ec996f10794f5d6e002459a61a04af51a9d1189fb9a3b2b4b3126',
  'M3.5d-compatibility-mixed-usd.json':'c0031786e2bf8498433546ac46bfdb19b82e52420a9e7c389608b68e49e4a55e',
  'M3.5d-compatibility-mixed-php-fixture.json':'870a5971041381904d935677ecd3f0afc3b685e71e00c4bd8f4ee260c67e5d3d',
  'M3.5d-compatibility-mixed-php-fixture-apply-undo.json':'6156ad0b09805f527a253f382135b3e94e97c5a7558a1df1668a9ff193c00f19',
});
const sha=b=>createHash('sha256').update(b).digest('hex');
const digest=v=>sha(JSON.stringify(v));
const storeName='M3.5d-batch-store-3829f800278c';
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
async function bytes(path){const s=await lstat(path);assert.ok(s.isFile()&&!s.isSymbolicLink()&&s.size>0&&s.size<=8*1024*1024,'Invalid retained evidence file');const b=await readFile(path);assert.equal(b.length,s.size,'Evidence size changed');return b;}
export async function tree(directory,include=()=>true){const result={};async function walk(relative){const p=join(directory,relative),s=await lstat(p);assert.ok(!s.isSymbolicLink(),'Evidence link refused');if(s.isDirectory()){for(const n of (await readdir(p)).sort())await walk(`${relative}/${n}`);}else{assert.ok(s.isFile(),'Unexpected evidence entry');result[relative]=sha(await readFile(p));}}for(const n of (await readdir(directory)).filter(include).sort())await walk(n);return result;}
export function verifyReports(hashes){for(const [name,hash] of Object.entries(acceptedReports))assert.ok(hashes[name]===hash,`Accepted report mismatch: ${name}`);}
const storeFiles=['operations-a.jsonl','operations-b.jsonl',...[oldApply,oldUndo].flatMap(op=>[`batch-${op}-plan.json`,...['before','after'].flatMap(kind=>[0,1].map(i=>`batch-${op}-${kind}-${i}.json`))])].sort();
export async function copyRecordedStore(source,destination){
  const d=await lstat(source);assert.ok(d.isDirectory()&&!d.isSymbolicLink(),'Original store directory invalid');
  const names=(await readdir(source)).sort();assert.deepEqual(names,[...storeFiles,'inventory-before.json','private-config.json'].sort(),'Unexpected retained store inventory');
  const saved=JSON.parse(await bytes(join(source,'private-config.json')));
  assert.ok(saved.config?.directory===source&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(saved.config.storeId)&&hex(saved.config.secret)&&hex(saved.readerSecret)&&hex(saved.owner)&&saved.config.secret!==saved.readerSecret,'Invalid retained store binding');
  await mkdir(destination,{mode:0o700});
  for(const name of storeFiles)await writeFile(join(destination,name),await bytes(join(source,name)),{flag:'wx',mode:0o600});
  const expected=Object.fromEntries(await Promise.all(storeFiles.map(async n=>[n,sha(await bytes(join(source,n)))])));
  assert.ok(digest(await tree(destination))===digest(expected),'Store copy mismatch');
  return {settings:{FIREFLY_URL:'http://localhost:18080',FIREFLY_PUBLIC_URL:'http://localhost:18080',LEDGERLY_BATCH_DISPOSABLE:'1',LEDGERLY_BATCH_ACCOUNT:scope.account,LEDGERLY_BATCH_USER:scope.user,LEDGERLY_BATCH_ADMIN:scope.admin,LEDGERLY_BATCH_PREFIX:scope.prefix,LEDGERLY_BATCH_GROUPS:'315,316',LEDGERLY_BATCH_ENDPOINTS:'415,416',LEDGERLY_BATCH_START:scope.range.start,LEDGERLY_BATCH_END:scope.range.end,LEDGERLY_BATCH_DIRECTORY:destination,LEDGERLY_BATCH_STORE_ID:saved.config.storeId,LEDGERLY_BATCH_STORE_SECRET:saved.config.secret,LEDGERLY_SESSION_SECRET:saved.readerSecret},verify:async()=>assert.ok(digest(await tree(destination))===digest(expected),'Temporary operation store changed')};
}
async function financial(api){await check(api);await verifyFixture(api,scope);const groups=[];for(let id=315;id<=329;id++){const row=(await api(`transactions/${id}`)).data;assert.equal(row.id,String(id));const flags=row.attributes.transactions.map(j=>j.reconciled);assert.deepEqual(flags,Array.from({length:flags.length},(_,i)=>[318,324,329].includes(id)&&i===1),'Original fixture flags changed');groups.push(row.attributes);}return snapshotHash({inventory:await inventory(api),groups,pinned:await pinned(api)});}
export async function beginBatchBrowserReadOnly({api,guard,email,directory,stage,run}){
  assert.equal(email,liveEmail,'Original disposable user required');assert.match(run,/^[a-f0-9]{12}$/);await guard();
  const retained=async()=>({...await priorHashes(directory),...await tree(directory,n=>n.startsWith('M3.5d-')&&!n.startsWith(browserReadOnlyName))});
  const hashes=await retained();verifyReports(hashes);const before=await financial(api);
  const report={kind:'M3.5d live browser read-only batch boundary',version:'6.7.8',run,accountId:'416',groups:['315','316'],checkpoint:'prepared',browserPassed:false,originalEvidencePreserved:false,copiedStorePreserved:false,financialStatePreserved:false,passed:false};
  const path=join(directory,`${browserReadOnlyName}.json`);await exclusive(path,report);
  let copy;try{copy=await copyRecordedStore(join(directory,storeName),join(stage,'batch-readonly-store'));}catch{report.checkpoint='blocked-copy';await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});throw Error('Retained store copy blocked; preserve the report');}
  return {settings:copy.settings,async finish(browserPassed){report.browserPassed=browserPassed;report.checkpoint='post-browser';try{await guard();report.financialStatePreserved=before===await financial(api);}catch{report.financialStatePreserved=false;}try{report.originalEvidencePreserved=digest(hashes)===digest(await retained());}catch{report.originalEvidencePreserved=false;}try{await copy.verify();report.copiedStorePreserved=true;}catch{report.copiedStorePreserved=false;}report.passed=report.browserPassed&&report.financialStatePreserved&&report.originalEvidencePreserved&&report.copiedStorePreserved;report.checkpoint=report.passed?'complete':'blocked';await writeFile(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});console.log(`Sanitized evidence: ${path}`);assert.ok(report.passed,'Batch browser read-only verification incomplete');}};
}
