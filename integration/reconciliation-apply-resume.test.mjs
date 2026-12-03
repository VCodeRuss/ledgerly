import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scope} from './reconciliation-apply-diagnostic.mjs';
import {requireResumeApproval,reserveResume,resumeApproval,retainedEvidence,validateRecoveryDiagnostic} from './reconciliation-apply-resume.mjs';
import {applySnapshot,validateApplySurface,verifyApplied,liveEmail,liveApproval} from './reconciliation-apply-real.mjs';
const scoped=`accounts/${scope.source}/transactions`;
const journals=['60','40'].map((amount,i)=>({transaction_journal_id:[scope.journal,scope.sibling][i],type:'transfer',amount,order:i,source_id:scope.source,destination_id:scope.account,currency_code:'PHP',reconciled:false}));
const full={id:scope.group,group_title:scope.prefix+'split',transactions:journals};
const verify=(views,required=false,path=scoped)=>validateApplySurface(path,required,views,full,scope);
test('account reconciliation filter can return both ordinary transfer journals',()=>verify([full]));
test('empty special projection remains supported',()=>verify([]));
test('complete all projection must contain both journals',()=>{verify([full],true);assert.throws(()=>verify([],true));assert.throws(()=>verify([{...full,transactions:[journals[0]]}],true));});
test('special projection cannot omit a sibling',()=>assert.throws(()=>verify([{...full,transactions:[journals[0]]}])));
test('actual correction type is rejected even with target ID',()=>assert.throws(()=>verify([{...full,transactions:[{...journals[0],type:'reconciliation'},journals[1]]}])));
test('unrelated scoped group and duplicate group rejected',()=>{assert.throws(()=>verify([{...full,id:'999'}]));assert.throws(()=>verify([full,full]));assert.throws(()=>verify([full,{...full,id:'999'}]));});
test('changed projection amount or flags rejected',()=>{assert.throws(()=>verify([{...full,transactions:[{...journals[0],amount:'61'},journals[1]]}]));assert.throws(()=>verify([{...full,transactions:[{...journals[0],reconciled:true},journals[1]]}]));});
test('global special surface remains strict',()=>{verify([],false,'transactions');assert.throws(()=>verify([full],false,'transactions'));});
test('resume requires distinct opt-in and synthetic identity',()=>{assert.throws(()=>requireResumeApproval({},liveEmail));assert.throws(()=>requireResumeApproval({LEDGERLY_M32_APPROVAL:liveApproval},liveEmail));assert.throws(()=>requireResumeApproval({LEDGERLY_M32_APPROVAL:resumeApproval},'personal@example.com'));requireResumeApproval({LEDGERLY_M32_APPROVAL:resumeApproval},liveEmail);});
test('single-use resume marker preserves original marker and disallows retry',async()=>{const dir=await mkdtemp(join(tmpdir(),'m32-resume-'));try{const original=join(dir,'M3.2-live-attempt.json');await writeFile(original,'original marker');const marker=await reserveResume(dir);assert.equal(JSON.parse(await readFile(marker,'utf8')).run,scope.run);assert.equal(await readFile(original,'utf8'),'original marker');await assert.rejects(reserveResume(dir),{code:'EEXIST'});await assert.rejects(retainedEvidence(dir));}finally{await rm(dir,{recursive:true,force:true});}});
const d={kind:'M3.2e GET-only failed attempt diagnosis',run:scope.run,scope,priorHash:'ce2dfd84a17e7075d50cde7a206fd851359abbabeb5bdcd3ce2d6ff905308913',markerHash:'e703646de86872e4de72f7bdfe1f55555b4e75ce420c71dd4035570c43393f4a',checkpoint:'original-snapshot-assertions',failure:{label:'Ordinary transfer unexpectedly in special list'},originalInventoryMatches:true,originalFixturePreserved:true,evidencePreserved:true,operationDirectoryEmpty:true,snapshotComplete:false,snapshotHash:null,writes:0,reads:[{ok:true}],target:[{id:scope.journal,reconciled:false,amount:'60.000000000000'},{id:scope.sibling,reconciled:false,amount:'40.000000000000'}]};
test('reviewed diagnostic state accepted and any possible prior write rejected',()=>{validateRecoveryDiagnostic(d);for(const bad of [{writes:1},{operationDirectoryEmpty:false},{originalInventoryMatches:false},{failure:{label:'different'}},{reads:[{ok:false}]},{target:[{...d.target[0],reconciled:true},d.target[1]]}])assert.throws(()=>validateRecoveryDiagnostic({...d,...bad}));});
// Simulated complete API snapshots through the real pagination/snapshot reader.
function mockApi(flag,missingSpecial=false){
 const splits=journals.map((j,i)=>({...j,reconciled:i===0&&flag}));
 const target={id:scope.group,attributes:{group_title:full.group_title,updated_at:flag?'2026-12-02T21:30:00Z':'2026-12-02T21:00:00Z',transactions:splits}};
 const accounts=[scope.source,scope.account].map(id=>({id,attributes:{name:id,type:'asset',active:true,currency_code:'PHP'}}));
 const list=(rows,total=rows.length)=>({data:rows,meta:{pagination:{current_page:1,total_pages:1,total}}});
 return async(path,method='GET')=>{assert.equal(method,'GET');const [base,query='']=path.split('?');const q=new URLSearchParams(query);if(base==='accounts')return list(accounts);if(base===`transactions/${scope.group}`)return {data:target};if(base==='transactions')return q.get('type')==='all'?list([target],2):list([]);if(base.startsWith('currencies/'))return list([]);if(base.startsWith('accounts/')&&base.endsWith('/transactions'))return q.get('type')==='all'||q.get('type')==='reconciliation'&&!missingSpecial?list([target],2):list([]);if(base.endsWith('/links')||base.endsWith('/piggy-bank-events'))return list([]);if(base.startsWith('transaction-journals/'))return {data:{...target,attributes:{...target.attributes,transactions:splits.filter(j=>j.transaction_journal_id===base.split('/')[1])}}};if(base.startsWith('accounts/')){const id=base.split('/')[1],day=q.get('date');return {data:{id,attributes:{currency_code:'PHP',current_balance_date:day+'T00:00:00+08:00',current_balance:day<'2025-06-15'?'0':id===scope.source?'-100':'100'}}};}throw Error('Unexpected path');};
}
test('complete snapshot includes ordinary filtered surfaces; only selected flag may change',async()=>{const b=await applySnapshot(mockApi(false),scope),a=await applySnapshot(mockApi(true),scope);assert.equal(b.surfaces.length,10);assert.equal(b.balances.length,8);assert.equal(b.surfaces.filter(x=>x.path.startsWith('accounts/')&&x.query.endsWith('type=reconciliation')&&x.groups.length===1).length,2);verifyApplied(b,a,scope);});
test('after snapshot changing observed filter membership is not silently ignored',async()=>{const b=await applySnapshot(mockApi(false),scope),a=await applySnapshot(mockApi(true,true),scope);assert.throws(()=>verifyApplied(b,a,scope));});
