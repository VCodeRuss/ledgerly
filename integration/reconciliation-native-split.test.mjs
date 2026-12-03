import test from 'node:test';
import assert from 'node:assert/strict';
import { probeNativeSplit, requireProjection, flagExpected, fullSplit, assertSplitGeometry } from './reconciliation-native-split.mjs';
import { probeRestSplit,splitFlagPayload,createSplitFlagGate } from './reconciliation-rest-split.mjs';
import { exactStatement,groupView } from './reconciliation-contract.mjs';
import { allowedCorrection } from './reconciliation-browser.mjs';
const copy=structuredClone;
const row=(id,attributes)=>({id:String(id),attributes});
const reply=data=>({status:200,data:{data}});
const page=data=>({status:200,data:{data,meta:{pagination:{total:data.length,total_pages:1,current_page:1}}}});
function fake({projected=false,wrongSibling=false,wrongFlag=false,metadata=false,title=false,missingSurface=false,missingJournal=false,correction=false,changedOther=false,skip=false,links=false,badBalance=false,setupReject=false,rest=false,rejectSet=false,rejectUnset=false,lost=false,claimFail=false,extraAccount=false,safety=false,recovery=false,recoveryReadFailure=false,resumeReadFailure=false,resumeChange=false}={}){
  const accounts=new Map(),groups=new Map([['1',row(1,{group_title:null,transactions:[{transaction_journal_id:'1',type:'deposit',amount:'10.00',source_id:'1',destination_id:'2',reconciled:false}]})]]);
  let next=100,journal=200,guards=0;const writes=[],logs=[],calls=[];
  function add(map,a){const r=row(next++,a);map.set(r.id,r);return r;}
  function project(g,ids){return {...g,attributes:{...g.attributes,transactions:g.attributes.transactions.filter(s=>ids.includes(s.transaction_journal_id))}};}
  async function raw(path,method='GET',body){
    if(method!=='GET'){
      writes.push({path,method,body:copy(body)});
      if(method==='PUT'){
        assert.ok(rest);const g=groups.get(path.split('/')[1]);assert.ok(g);const flag=body.transactions.find(s=>Number(s.amount)===60).reconciled;
        if(flag&&rejectSet||!flag&&rejectUnset)return {status:422,data:{errors:{'transactions.0.reconciled':['rejected']}}};
        assert.deepEqual(body.transactions.map(s=>s.transaction_journal_id),g.attributes.transactions.map(s=>s.transaction_journal_id));
        for(const t of body.transactions){const old=g.attributes.transactions.find(s=>s.transaction_journal_id===t.transaction_journal_id);for(const [k,v] of Object.entries(t))if(k!=='reconciled')assert.equal(v,old[k]);old.reconciled=t.reconciled;}
        g.attributes.updated_at='changed';if(wrongSibling)g.attributes.transactions[1].reconciled=true;if(metadata)g.attributes.transactions[1].notes='changed';if(changedOther)groups.get('1').attributes.transactions[0].reconciled=true;if(extraAccount)add(accounts,{name:'unexpected',type:'asset',currency_code:'PHP',active:true});if(lost)throw Error('lost');return reply(copy(g));
      }
      assert.equal(method,'POST');
      if(path==='accounts')return reply(copy(add(accounts,body)));
      assert.equal(path,'transactions');assertSplitGeometry(body.transactions);assert.ok(body.transactions.every(s=>s.type==='transfer'&&s.reconciled===false));assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);
      if(setupReject)return {status:422,data:{errors:{transactions:['rejected']}}};
      return reply(copy(add(groups,{group_title:body.group_title,updated_at:'initial',transactions:body.transactions.map(s=>({...s,currency_id:'42',source_type:'Asset account',destination_type:'Asset account',transaction_journal_id:String(journal++)}))})));
    }
    const [route,q]=path.split('?'),p=new URLSearchParams(q),type=p.get('type');
    if(route==='transactions'&&type==='all'&&writes.some(w=>w.method==='PUT')){
      if(recoveryReadFailure)return {status:500,data:null};
      if(logs.some(l=>l.startsWith('FLAG RECOVERY PARTIAL '))&&writes.filter(w=>w.method==='PUT').length===1){
        if(resumeReadFailure)return {status:500,data:null};
        if(resumeChange)groups.get('1').attributes.transactions[0].reconciled=true;
      }
    }
    if(route==='accounts')return page(copy([...accounts.values()]));
    if(route==='currencies')return page([row(42,{code:'PHP',enabled:true,decimal_places:2})]);
    if(route.endsWith('/links'))return page(links?[row(999,{})]:[]);
    if(route.endsWith('/piggy-bank-events'))return page([]);
    if(route==='transactions'||route.endsWith('/transactions')){
      if(missingSurface&&type==='special')return {status:500,data:null};
      let all=[...groups.values()];
      if(route.startsWith('accounts/')){const id=route.split('/')[1];all=all.filter(g=>g.attributes.transactions.some(s=>[s.source_id,s.destination_id].includes(id)));if(projected)all=all.map(g=>project(g,g.attributes.transactions.filter(s=>[s.source_id,s.destination_id].includes(id)).map(s=>s.transaction_journal_id)));}
      else if(['special','reconciliation'].includes(type))all=all.filter(g=>g.attributes.transactions.some(s=>s.type==='reconciliation'));
      return page(copy(all));
    }
    throw Error('Unexpected raw '+path);
  }
  async function api(path){const [r,q]=path.split('?'),[kind,id]=r.split('/');
    if(kind==='accounts'){
      const a=accounts.get(id);assert.ok(a);if(!q)return {data:copy(a)};
      const day=new URLSearchParams(q).get('date');let balance=0;
      for(const g of groups.values())for(const s of g.attributes.transactions)if(s.date&&s.date.slice(0,10)<=day){if(s.source_id===id)balance-=Number(s.amount);if(s.destination_id===id)balance+=Number(s.amount);}
      if(badBalance)balance+=1;
      return {data:{...copy(a),attributes:{...a.attributes,current_balance:balance.toFixed(2)}}};
    }
    if(kind==='transaction-journals'){const g=[...groups.values()].find(g=>g.attributes.transactions.some(s=>s.transaction_journal_id===id));assert.ok(g);return {data:copy(projected?project(g,missingJournal?g.attributes.transactions.filter(s=>s.transaction_journal_id!==id).map(s=>s.transaction_journal_id):[id]):g)};}
    assert.equal(kind,'transactions');return {data:copy(groups.get(id))};
  }
  async function confirmNative(args){calls.push(args);if(skip)return false;const g=[...groups.values()].find(g=>g.attributes.transactions.some(s=>s.transaction_journal_id===args.journalId));const s=g.attributes.transactions.find(s=>s.transaction_journal_id===args.journalId),other=g.attributes.transactions.find(x=>x!==s);s.reconciled=!wrongFlag;g.attributes.updated_at='changed';if(wrongSibling)other.reconciled=true;if(metadata)other.notes='changed';if(title)g.attributes.group_title='changed';if(changedOther)groups.get('1').attributes.transactions[0].reconciled=true;if(correction)add(groups,{group_title:null,transactions:[{transaction_journal_id:String(journal++),type:'reconciliation',date:exactStatement.end+'T00:00:00+08:00',amount:'10.00',source_id:'999',destination_id:args.native.id,reconciled:true}]});return true;}
  const claims=[];return {writes,logs,calls,claims,runRest:()=>probeRestSplit(api,raw,{nonce:'0123456789',safety,recovery,log:x=>logs.push(x),guard:async()=>{guards++;},claim:async flag=>{if(claimFail)throw Error('marker exists');claims.push(flag);}}),run:()=>probeNativeSplit(api,raw,{nonce:'0123456789',log:x=>logs.push(x),confirmNative,guard:async()=>{guards++;}}),get guards(){return guards;}};
}
test('native split: selected journal only; five ordinary fixture writes; exact balance',async()=>{const f=fake();assert.deepEqual(await f.run(),{incomplete:0});assert.equal(f.writes.length,5);assert.equal(f.calls.length,1);assert.equal(f.guards,2);assert.equal(f.calls[0].statement.target,'100.00');const c=JSON.parse(f.logs.find(x=>x.startsWith('SPLIT COMPARISON ')).slice(17));assert.equal(c.selectedFlag,true);assert.equal(c.siblingFlag,false);});
test('journal projections may omit sibling; account list retains both touching journals',async()=>{const f=fake({projected:true});assert.deepEqual(await f.run(),{incomplete:0});});
for(const key of ['wrongSibling','wrongFlag','metadata','title','changedOther','skip'])test(`rejects ${key}`,async()=>{const f=fake({[key]:true});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(f.calls.length,1);assert.equal(f.writes.length,5);});
for(const [key,pattern] of [['missingSurface',/Incomplete split list/],['missingJournal',/Required journal missing/],['links',/Unexpected journal links/],['badBalance',/Unexpected split fixture balance/],['setupReject',/Split fixture creation rejected/]])test(`blocks submission on ${key}`,async()=>{const f=fake({[key]:true,projected:true});await assert.rejects(f.run(),pattern);assert.equal(f.calls.length,0);});
test('unexpected correction stops verification without another submission',async()=>{const f=fake({correction:true});await assert.rejects(f.run(),/Unexpected fixture account group/);assert.equal(f.calls.length,1);assert.equal(f.writes.length,5);});
test('full group comparison preserves sibling fields and title, ignores only native updated_at',()=>{const g=row(2,{group_title:'named',updated_at:'old',transactions:[{transaction_journal_id:'4',reconciled:false,notes:'second'},{transaction_journal_id:'3',reconciled:false,notes:'first'}]});const full=fullSplit(g,true),expected=flagExpected(full,'3');assert.equal(expected.attributes.transactions[0].reconciled,true);assert.equal(expected.attributes.transactions[1].reconciled,false);assert.equal(expected.attributes.transactions[1].notes,'second');assert.equal(expected.attributes.group_title,'named');assert.equal(Object.hasOwn(full.attributes,'updated_at'),false);assert.equal(fullSplit(g).attributes.updated_at,'old');assert.equal(full.attributes.transactions[0].reconciled,false);});
test('projection rejects changed title, wrong fields, unknown or missing journal',()=>{const g=groupView(row(2,{group_title:'named',transactions:[{transaction_journal_id:'3',reconciled:false},{transaction_journal_id:'4',reconciled:false}]}));const p={...g,transactions:[g.transactions[0]]};assert.deepEqual(requireProjection(p,g,['3']),p);assert.throws(()=>requireProjection(p,g,['4']),/missing/);assert.throws(()=>requireProjection({...p,group_title:''},g),/title/);assert.throws(()=>requireProjection({...p,transactions:[{...p.transactions[0],reconciled:true}]},g),/differs/);});
test('existing native exact guard accepts only selected journal, not sibling or correction',()=>{const e={native:{id:'100'},statement:exactStatement,journalId:'200'};const b=new URLSearchParams({_token:'synthetic',start:exactStatement.start,end:exactStatement.start,startBalance:'0',endBalance:'100',difference:'0',reconcile:'nothing','journals[]':'200'});assert.equal(allowedCorrection(b.toString(),e),true);b.append('journals[]','201');assert.equal(allowedCorrection(b.toString(),e),false);b.delete('journals[]');b.append('journals[]','201');assert.equal(allowedCorrection(b.toString(),e),false);});

test('fixture geometry rejects differing destination or source, same account, incorrect split amounts',()=>{const a={type:'transfer',source_id:'1',destination_id:'2',amount:'60.00'},b={...a,amount:'40.00'};assert.doesNotThrow(()=>assertSplitGeometry([a,b]));for(const v of [{destination_id:'3'},{source_id:'3'},{amount:'100.00'}])assert.throws(()=>assertSplitGeometry([a,{...b,...v}]));assert.throws(()=>assertSplitGeometry([{...a,destination_id:'1'},{...b,destination_id:'1'}]));});
test('partial split guard requires exactly target id and native no-correction with -40 difference',()=>{const e={native:{id:'100'},statement:exactStatement,journalId:'200',splitSibling:{journalId:'201',description:'sibling'}};const b=new URLSearchParams({_token:'synthetic',start:exactStatement.start,end:exactStatement.start,startBalance:'0',endBalance:'100',difference:'-40',reconcile:'nothing','journals[]':'200'});assert.equal(allowedCorrection(b.toString(),e),true);for(const x of [{difference:'0'},{difference:'40'},{reconcile:'create'},{'journals[]':'201'},{endBalance:'60'}]){const c=new URLSearchParams(b);for(const [k,v] of Object.entries(x))c.set(k,v);assert.equal(allowedCorrection(c.toString(),e),false);}b.append('journals[]','201');assert.equal(allowedCorrection(b.toString(),e),false);assert.equal(allowedCorrection(b.toString(),{...e,splitSibling:{journalId:'200'}}),false);});

test('REST split round trip: two PUTs, complete membership, only selected flag, one claim each',async()=>{const f=fake({rest:true});assert.deepEqual(await f.runRest(),{incomplete:0,attempts:2,roundTrip:true});assert.equal(f.writes.length,7);assert.deepEqual(f.claims,[true,false]);const puts=f.writes.filter(w=>w.method==='PUT');assert.deepEqual(puts.map(w=>w.body.transactions.map(t=>t.reconciled)),[[true,false],[false,false]]);assert.equal(puts[0].path,puts[1].path);});
for(const key of ['rejectSet','lost','wrongSibling','metadata','changedOther','extraAccount'])test(`REST split stops after first attempt: ${key}`,async()=>{const f=fake({rest:true,[key]:true});const r=await f.runRest();assert.equal(r.incomplete,1);assert.equal(r.attempts,1);assert.deepEqual(f.claims,[true]);assert.equal(f.writes.length,6);});
test('REST split unset rejection is not a round trip and is never retried',async()=>{const f=fake({rest:true,rejectUnset:true});const r=await f.runRest();assert.equal(r.incomplete,1);assert.equal(r.attempts,2);assert.deepEqual(f.claims,[true,false]);assert.equal(r.comparison.disposition,'rejected-confirmed-unchanged');assert.equal(f.writes.length,7);});
test('REST split complete payload rejects wrong run title, sibling flag and reversed identity',async()=>{const f=fake({rest:true});await f.runRest();const w=f.writes.find(w=>w.method==='PUT');const rows=w.body.transactions.map(t=>({...t,currency_code:'PHP',reconciled:false}));const row={id:w.path.split('/')[1],attributes:{group_title:w.body.group_title,transactions:rows}};const args={journal:rows[0].transaction_journal_id,sibling:rows[1].transaction_journal_id,flag:true,nonce:'0123456789'};assert.deepEqual(splitFlagPayload(row,args),w.body);assert.throws(()=>splitFlagPayload(row,{...args,nonce:'1111111111'}));assert.throws(()=>splitFlagPayload(row,{...args,journal:args.sibling,sibling:args.journal}));rows[1].reconciled=true;assert.throws(()=>splitFlagPayload(row,args));});

test('REST split claim failure blocks all PUTs',async()=>{const f=fake({rest:true,claimFail:true});await assert.rejects(f.runRest(),/marker exists/);assert.equal(f.writes.length,5);assert.equal(f.claims.length,0);});

test('stage 7: overlapping client duplicate, stale conflicting preview and fresh duplicate blocked; two actual PUTs',async()=>{const f=fake({rest:true,safety:true});assert.deepEqual(await f.runRest(),{incomplete:0,attempts:2,roundTrip:true,safety:true});assert.equal(f.writes.length,7);assert.deepEqual(f.claims,[true,false]);assert.ok(f.logs.some(x=>x.startsWith('FLAG SAFETY OVERLAP ')&&JSON.parse(x.slice(20)).passed));assert.ok(f.logs.some(x=>x.startsWith('FLAG SAFETY PREFLIGHT ')&&JSON.parse(x.slice(22)).passed));});
test('stage 7 never checks stale preview or unsets after lost response',async()=>{const f=fake({rest:true,safety:true,lost:true});const r=await f.runRest();assert.equal(r.incomplete,1);assert.equal(r.safety,false);assert.equal(f.writes.length,6);assert.ok(!f.logs.some(x=>x.startsWith('FLAG SAFETY PREFLIGHT ')));});
test('gate rejects changed metadata or timestamp even when desired flag already matches',async()=>{const base=row(1,{updated_at:'a',transactions:[{transaction_journal_id:'2',reconciled:false,notes:'a'}]});for(const fresh of [row(1,{...base.attributes,updated_at:'b'}),row(1,{...base.attributes,transactions:[{...base.attributes.transactions[0],notes:'b'}]})]){const gate=createSplitFlagGate({read:async()=>fresh,submit:async()=>assert.fail('unexpected write')});assert.deepEqual(await gate({row:base,journal:'2',flag:false}),{disposition:'stale-preview'});}});
test('gate fresh read failure never submits and does not report success',async()=>{const gate=createSplitFlagGate({read:async()=>{throw Error('read failed');},submit:async()=>assert.fail('unexpected write')});await assert.rejects(gate({row:{id:'1'},journal:'2',flag:true}),/read failed/);});

function readEvent(f,tag){const line=f.logs.find(l=>l.startsWith(tag+' {'));assert.ok(line,tag+' missing');return JSON.parse(line.slice(tag.length+1));}
test('stage 8: discard successful set response, verify applied, record unset not submitted, fresh resume and undo',async()=>{
  const f=fake({rest:true,recovery:true});assert.deepEqual(await f.runRest(),{incomplete:0,attempts:2,roundTrip:true,recovery:true});
  assert.equal(f.writes.length,7);assert.deepEqual(f.claims,[true,false]);
  assert.deepEqual(readEvent(f,'FLAG RECOVERY DISCARDED'),{attempts:1,transportStatus:200,simulation:true,deliveredStatus:null,deliveredResponse:null});
  const c=readEvent(f,'REST SPLIT COMPARISON');assert.equal(c.status,null);assert.equal(c.responseMatch,false);assert.equal(c.disposition,'applied-confirmed');assert.equal(c.matches,true);
  assert.deepEqual(readEvent(f,'FLAG RECOVERY PARTIAL'),{set:'applied-confirmed',unset:'not-submitted',attempts:1,automaticRetry:false,simulatedInterruption:true});
  assert.equal(readEvent(f,'FLAG RECOVERY RESUME').permitPlannedUndo,true);
  assert.equal(f.logs.filter(l=>l.startsWith('REST SPLIT SUBMIT ')).length,2);
});
for(const [key,disposition] of [['lost','uncertain-or-mismatch'],['rejectSet','rejected-confirmed-unchanged'],['wrongSibling','uncertain-or-mismatch'],['metadata','uncertain-or-mismatch'],['extraAccount','uncertain-or-mismatch']])test('stage 8 stops without undo: '+key,async()=>{
  const f=fake({rest:true,recovery:true,[key]:true});const r=await f.runRest();assert.equal(r.incomplete,1);assert.equal(r.attempts,1);assert.equal(r.comparison.disposition,disposition);assert.deepEqual(f.claims,[true]);assert.equal(f.writes.length,6);assert.ok(!f.logs.some(l=>l.startsWith('FLAG RECOVERY RESUME ')));
});
for(const key of ['recoveryReadFailure','resumeReadFailure'])test('stage 8 incomplete authoritative read never retries: '+key,async()=>{
  const f=fake({rest:true,recovery:true,[key]:true});await assert.rejects(f.runRest(),/Incomplete split list/);assert.deepEqual(f.claims,[true]);assert.equal(f.writes.length,6);assert.equal(readEvent(f,'FLAG RECOVERY UNCERTAIN').retry,false);
});
test('stage 8 changed partial state blocks planned undo',async()=>{const f=fake({rest:true,recovery:true,resumeChange:true});const r=await f.runRest();assert.equal(r.incomplete,1);assert.equal(r.comparison.disposition,'stale-resume');assert.equal(readEvent(f,'FLAG RECOVERY RESUME').permitPlannedUndo,false);assert.deepEqual(f.claims,[true]);assert.equal(f.writes.length,6);});
test('stage 8 rejected undo retains confirmed set and no repeat',async()=>{const f=fake({rest:true,recovery:true,rejectUnset:true});const r=await f.runRest();assert.equal(r.incomplete,1);assert.equal(r.attempts,2);assert.equal(r.comparison.disposition,'rejected-confirmed-unchanged');assert.equal(r.comparison.selectedFlag,true);assert.deepEqual(f.claims,[true,false]);assert.equal(f.writes.length,7);});
