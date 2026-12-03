// GET-only diagnosis of the recorded failed M3.2e run. No resume or mutation.
import assert from 'node:assert/strict';
import {readFile, readdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {check, money} from './seed.mjs';
import {applySnapshot, inventory, liveEmail} from './reconciliation-apply-real.mjs';
import {snapshotHash} from './reconciliation-preview-real.mjs';
export const scope=Object.freeze({run:'b00d461d3b82',prefix:'Parity M32 b00d461d3b82 ',user:'1',source:'411',account:'412',group:'313',journal:'332',sibling:'333'});
const originalHash='21bc09c0cbbd5f597a319c9107f41a3c6229654ca92a746115113d232735428d';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const priorName=`M3.2-real-apply-${scope.run}.json`;
const markerName='M3.2-live-attempt.json';
const dirName=`M3.2-operation-${scope.run}`;
export const diagnosticName=`M3.2-apply-diagnostic-${scope.run}.json`;
export function validatePrior(report,marker,entries){
  assert.equal(report.kind,'M3.2e disposable guarded browser apply');assert.equal(report.run,scope.run);assert.equal(report.version,'6.7.8');assert.equal(report.originalHash,originalHash);assert.deepEqual(report.scope,scope);
  assert.deepEqual(report.setup,[{path:'accounts',status:200},{path:'accounts',status:200},{path:'transactions',status:200}]);
  assert.equal(report.checkpoint,'before-snapshot');assert.equal(report.before,null);assert.equal(report.after,null);assert.equal(report.browserPassed,false);assert.equal(report.reservationVerified,false);assert.equal(report.passed,false);assert.equal(marker.run,scope.run);assert.equal(marker.kind,'M3.2 disposable apply; never retry automatically');assert.deepEqual(entries,[],'Operation directory not empty; stop for separate recovery');
}
// Never persist an exception message, raw response or token; record source frames and
// allowlisted assertion labels only. Numeric/boolean/null values are safe diagnostics.
const labels=new Set(['Read identity mismatch','Incomplete live verification list','Target missing from complete statement','Ordinary transfer unexpectedly in special list','Ordinary transfer unexpectedly in global special list','Duplicate fixture group in surface','Unexpected journal type in fixture projection','Prior inventory mismatch','Operation directory not empty','Retained evidence digest mismatch','Unexpected state change beyond selected flag','Unexpected fixture account activity','Dated balance','Projected group ID mismatch','Projected group title mismatch','Empty group projection','Duplicate projected journal','Projected journal differs from detail','Required journal missing from projection','Split transfer requires shared distinct source/destination','Money must be a decimal string','Invalid decimal string','Unexpected sub-cent precision','Duplicate journal across transaction pages or groups','Conflicting transaction group metadata','Fragment group detail unavailable','Fragment group detail membership differs','Fragment group detail title differs','Fragment group detail fields differ']);
const safeScalar=v=>v===null||typeof v==='boolean'||typeof v==='number'||typeof v==='bigint'||(typeof v==='string'&&/^-?\d{1,30}(?:\.\d{1,30})?$/.test(v))?typeof v==='bigint'?String(v):v:undefined;
export function safeFailure(e){
 const frames=Array.from(String(e?.stack??'').matchAll(/\b(reconciliation-apply-real|reconciliation-apply-diagnostic|reconciliation-apply-resume|reconciliation-native-split|reconciliation-contract|transaction-links-contract|edit-preservation-contract|seed)\.mjs:(\d+):(\d+)/g),m=>`${m[1]}.mjs:${m[2]}:${m[3]}`).slice(0,8);
 const message=String(e?.message??'');const label=[...labels].find(x=>message===x||message.startsWith(x+'\n'))??null;
 const status=/^GET [a-z][a-z0-9/?=&_%-]*: HTTP (\d{3});/i.exec(message)?.[1];
 return {kind:e?.code==='ERR_ASSERTION'?'assertion':'read-or-runtime',label,frames,...(status?{httpStatus:Number(status)}:{}),actual:safeScalar(e?.actual),expected:safeScalar(e?.expected)};
}
const numeric=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v)?v:null;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:T[0-9:+.-]+Z?)?$/.test(v)?v:null;
export function readSummary(path,data){
 const rows=Array.isArray(data?.data)?data.data:null,p=data?.meta?.pagination;
 if(rows)return {rows:rows.length,total:Number.isInteger(p?.total)?p.total:null,pages:Number.isInteger(p?.total_pages)?p.total_pages:null,page:Number.isInteger(p?.current_page)?p.current_page:null,targetJournals:rows.filter(r=>r.id===scope.group&&Array.isArray(r.attributes?.transactions)).flatMap(r=>r.attributes.transactions.map(j=>numeric(j.transaction_journal_id)))};
 const row=data?.data,a=row?.attributes;
 if(path.startsWith('accounts/')&&[scope.source,scope.account].includes(row?.id))return {id:row.id,amount:safeScalar(a?.current_balance),balanceDate:date(a?.current_balance_date),php:a?.currency_code==='PHP',active:a?.active===true};
 if(row?.id===scope.group&&Array.isArray(a?.transactions))return {id:row.id,journals:a.transactions.map(j=>({id:numeric(j.transaction_journal_id),amount:safeScalar(j.amount),reconciled:typeof j.reconciled==='boolean'?j.reconciled:null,order:safeScalar(j.order),source:numeric(j.source_id),destination:numeric(j.destination_id)}))};
 return {id:numeric(row?.id)};
}
export function trackedGet(api,reads){return async(path,method='GET',body)=>{
 assert.equal(method,'GET','Diagnostic write refused');assert.equal(body,undefined,'Diagnostic body refused');assert.match(path,/^[a-z][a-z0-9/?=&_%-]*$/i);
 const entry={path};reads.push(entry);
 try{const data=await api(path,'GET');entry.ok=true;entry.summary=readSummary(path,data);return data;}catch(e){entry.ok=false;entry.error=safeFailure(e);throw e;}
};}
export async function verifyTarget(get){
 assert.equal((await get('about/user')).data.id,scope.user);
 for(const [key,suffix] of [[scope.source,'source'],[scope.account,'statement']]){const r=(await get(`accounts/${key}`)).data,a=r.attributes;assert.equal(r.id,key);assert.equal(a.name,scope.prefix+suffix);assert.equal(a.type,'asset');assert.equal(a.active,true);assert.equal(a.currency_code,'PHP');assert.equal(a.include_net_worth,false);money(a.virtual_balance,'0','virtual balance');}
 const r=(await get(`transactions/${scope.group}`)).data;assert.equal(r.id,scope.group);assert.equal(r.attributes.group_title,scope.prefix+'split');assert.equal(r.attributes.user,scope.user);
 const rows=r.attributes.transactions;assert.equal(rows.length,2);
 for(const [i,j] of rows.entries()){assert.equal(j.transaction_journal_id,[scope.journal,scope.sibling][i]);assert.equal(j.type,'transfer');assert.equal(j.source_id,scope.source);assert.equal(j.destination_id,scope.account);assert.equal(j.reconciled,false);assert.equal(j.currency_code,'PHP');assert.equal(j.date,'2025-06-15T12:00:00+08:00');assert.equal(j.order,i);assert.equal(j.description,scope.prefix+`split journal ${i+1}`);assert.equal(j.notes,scope.prefix+`split notes ${i+1}`);money(j.amount,['60','40'][i],'Fixture amount');}
 return rows.map(j=>({id:j.transaction_journal_id,reconciled:j.reconciled,amount:j.amount}));
}
export function priorInventoryMatches(global){
 assert.equal(global.accounts.filter(a=>[scope.source,scope.account].includes(a.id)).length,2);assert.equal(global.groups.filter(g=>g.id===scope.group).length,1);
 return snapshotHash({accounts:global.accounts.filter(a=>![scope.source,scope.account].includes(a.id)),groups:global.groups.filter(g=>g.id!==scope.group)})===originalHash;
}
export async function diagnoseApply({api,guard,email,directory}){
 assert.equal(email,liveEmail);await guard();
 const priorPath=join(directory,priorName),markerPath=join(directory,markerName),operationPath=join(directory,dirName);
 const prior=await readFile(priorPath),marker=await readFile(markerPath);validatePrior(JSON.parse(prior),JSON.parse(marker),await readdir(operationPath));
 const report={kind:'M3.2e GET-only failed attempt diagnosis',run:scope.run,scope,priorHash:hash(prior),markerHash:hash(marker),reads:[],checkpoint:'target-identity',target:null,originalInventoryMatches:null,snapshotComplete:false,snapshotHash:null,failure:null,originalFixturePreserved:false,evidencePreserved:false,operationDirectoryEmpty:false,writes:0};
 const get=trackedGet(api,report.reads);
 try{report.target=await verifyTarget(get);report.checkpoint='original-inventory';report.originalInventoryMatches=priorInventoryMatches(await inventory(get));report.checkpoint='original-snapshot-assertions';const snapshot=await applySnapshot(get,scope);report.snapshotComplete=true;report.snapshotHash=snapshotHash(snapshot);report.checkpoint='snapshot-complete';}
 catch(e){report.failure=safeFailure(e);}
 finally{
  try{await guard();await check(get);report.originalFixturePreserved=true;}catch(e){report.finalGuardFailure=safeFailure(e);}
  report.evidencePreserved=prior.equals(await readFile(priorPath))&&marker.equals(await readFile(markerPath));report.operationDirectoryEmpty=(await readdir(operationPath)).length===0;
  await writeFile(join(directory,diagnosticName),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
 }
 return report;
}
