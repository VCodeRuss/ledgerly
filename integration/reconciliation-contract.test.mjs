import test from 'node:test';
import assert from 'node:assert/strict';
import { assertFreshResource, changedExisting, groupView, probeNativeReconciliation } from './reconciliation-contract.mjs';

const row=(id,attributes)=>({id:String(id),attributes});
const response=data=>({status:200,data:{data}});
const page=data=>({status:200,data:{data,meta:{pagination:{total:data.length,total_pages:1,current_page:1}}}});
function fake({reusedId=false,missingTotal=false,wrongCurrency=false,goalEvent=false,native='complete',mutateTwin=false,scenario='shortfall',hiddenCorrection=false,wrongFlag=false,mutateMetadata=false,missingSurface=false,badCorrection=false,wrongCorrectionDate=false,primaryUSD=false,badCorrectionCurrency=false,badCorrectionAmount=false,badOrientation=false,changePrimary=false}={}){
  const accounts=new Map([['1',row(1,{name:'Original',type:'asset',currency_code:'PHP',virtual_balance:'0.00'})]]);
  const groups=new Map([['2',row(2,{group_title:null,transactions:[{transaction_journal_id:'3',type:'deposit',destination_id:'1',source_id:'4',amount:'42.00',reconciled:false}]})]]);
  const code=scenario==='usd'?'USD':'PHP';
  const currency=row(5,{code,enabled:true,decimal_places:2});
  const writes=[],logs=[],checkpoints=[];let next=100,journal=200,guards=0;
  const add=(map,a)=>{const r=row(next++,a);map.set(r.id,r);return r;};
  const copy=x=>structuredClone(x);
  async function raw(path,method='GET',body){
    if(method!=='GET'){
      writes.push({path,method,body:copy(body)});
      assert.equal(method,'POST');assert.ok(['accounts','transactions'].includes(path));
      if(path==='accounts'){
        if(reusedId)return response(accounts.get('1'));
        const a=add(accounts,{...body,...(body.type==='asset'&&wrongCurrency?{currency_code:code==='USD'?'PHP':'USD'}:{})});return response(copy(a));
      }
      assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);assert.equal(body.error_if_duplicate_hash,true);assert.equal(body.transactions[0].type,'deposit');
      return response(copy(add(groups,{group_title:null,transactions:body.transactions.map(s=>({...s,currency_id:'5',transaction_journal_id:String(journal++)}))}))); 
    }
    let r;
    if(path.startsWith('accounts?'))r=page([...accounts.values()]);
    else if(path.startsWith('transactions?')||/^accounts\/\d+\/transactions\?/.test(path)||path.startsWith(`currencies/${code}/transactions?`)){
      const [route,q]=path.split('?'),type=new URLSearchParams(q).get('type');let rows=[...groups.values()];
      if(missingSurface&&type==='special')return {status:500,data:null};
      if(hiddenCorrection&&!type)rows=rows.filter(g=>!g.attributes.transactions.some(s=>s.type==='reconciliation'));
      if(route.startsWith('accounts/'))rows=rows.filter(g=>g.attributes.transactions.some(s=>[s.source_id,s.destination_id].includes(route.split('/')[1])));
      else if(['reconciliation','special'].includes(type))rows=rows.filter(g=>g.attributes.transactions.some(s=>s.type==='reconciliation'));
      r=page(rows);
    }
    else if(path.startsWith('currencies?'))r=page([currency]);
    else if(/^transaction-journals\/\d+\/links\?/.test(path))r=page([]);
    else if(/^transactions\/\d+\/piggy-bank-events\?/.test(path))r=page(goalEvent?[row(999,{})]:[]);
    else throw Error('Unexpected raw path '+path);
    if(missingTotal)delete r.data.meta.pagination.total;
    return copy(r);
  }
  async function api(path){
    if(path==='currencies/primary')return {data:row(6,{code:primaryUSD||(changePrimary&&checkpoints.length)?'USD':'EUR'})};
    const [resource,idQuery]=path.split('/'),[id,query]=idQuery.split('?');
    const a=resource==='accounts'?accounts.get(id):resource==='transaction-journals'?[...groups.values()].find(g=>g.attributes.transactions.some(s=>s.transaction_journal_id===id)):groups.get(id);assert.ok(a);
    if(query){assert.equal(resource,'accounts');const day=query.slice(5);let n=0n;for(const g of groups.values())for(const s of g.attributes.transactions){if(s.date&&s.date.slice(0,10)<=day){const amt=BigInt(s.amount.split('.')[0])*100n;if(s.destination_id===id)n+=amt;if(s.source_id===id)n-=amt;}}return {data:{...copy(a),attributes:{...copy(a.attributes),current_balance:`${n/100n}.00`}}};}
    return {data:copy(a)};
  }
  async function confirmNative(context){checkpoints.push(context);const {native:asset,twin,statement}=context;
    if(native==='skip')return false;
    const deposit=[...groups.values()].find(g=>g.attributes.transactions.some(s=>s.destination_id===asset.id));deposit.attributes.transactions[0].reconciled=!wrongFlag;
    if(mutateMetadata)deposit.attributes.transactions[0].notes='changed';
    if(scenario==='shortfall'||scenario==='excess'||scenario==='usd'||hiddenCorrection){
    const special=add(accounts,{type:'reconciliation',currency_code:code});
    add(groups,{group_title:null,transactions:[{transaction_journal_id:String(journal++),type:'reconciliation',date:statement.end+(['excess','usd'].includes(scenario)&&!wrongCorrectionDate?'T00:00:00+08:00':'T12:00:00+08:00'),amount:scenario==='usd'?(badCorrectionAmount?'3.00':'2.00'):'10.00',currency_id:'5',currency_code:badCorrectionCurrency?'PHP':code,foreign_amount:null,foreign_currency_id:null,foreign_currency_code:null,source_id:scenario==='excess'||badOrientation?asset.id:special.id,destination_id:scenario==='excess'||badOrientation?special.id:asset.id,source_type:scenario==='excess'?'Asset account':'Reconciliation account',destination_type:scenario==='excess'?(badCorrection?'Expense account':'Reconciliation account'):'Asset account',reconciled:true,description:'Synthetic native correction'}]});}
    if(mutateTwin)[...groups.values()].find(g=>g.attributes.transactions.some(s=>s.destination_id===twin.id)).attributes.transactions[0].reconciled=true;
    return true;
  }
  return {writes,logs,checkpoints,get guards(){return guards;},run:()=>probeNativeReconciliation(api,raw,{nonce:'0123456789',log:x=>logs.push(x),confirmNative,scenario,guard:async()=>{guards++;}})};
}
test('observes a native correction without any reconciliation API write',async()=>{
  const f=fake();assert.deepEqual(await f.run(),{incomplete:0});assert.equal(f.guards,2);assert.equal(f.writes.length,5);assert.equal(f.checkpoints.length,1);
  assert.ok(f.writes.every(w=>w.method==='POST'&&(w.path==='accounts'||w.body.transactions.every(s=>s.type==='deposit'&&s.reconciled===false))));
  const summary=JSON.parse(f.logs.find(s=>s.startsWith('NATIVE OBSERVATION ')).slice('NATIVE OBSERVATION '.length));assert.equal(summary.twinUnchanged,true);assert.equal(summary.endingBalanceMatches,true);
  assert.ok(f.logs.some(s=>s.includes('NATIVE NEW JOURNAL PARTIES')));assert.ok(!f.logs.some(s=>s.includes('"name":"Original"')));
});
test('owner skip remains incomplete, does not trigger any API fallback',async()=>{const f=fake({native:'skip'});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(f.writes.length,5);});
test('reused account ID stops before further writes or native prompt',async()=>{const f=fake({reusedId:true});await assert.rejects(f.run(),/reused resource ID/);assert.equal(f.writes.length,1);assert.equal(f.checkpoints.length,0);});
test('missing pagination totals fail closed before setup',async()=>{const f=fake({missingTotal:true});await assert.rejects(f.run(),/Incomplete required list/);assert.equal(f.writes.length,0);});
test('wrong currency stops setup',async()=>{const f=fake({wrongCurrency:true});await assert.rejects(f.run(),/currency or virtual balance mismatch/);assert.equal(f.checkpoints.length,0);});
test('unexpected goal event stops before native action',async()=>{const f=fake({goalEvent:true});await assert.rejects(f.run(),/goal events/);assert.equal(f.checkpoints.length,0);});
test('changed API twin is detected without retry',async()=>{const f=fake({mutateTwin:true});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(f.writes.length,5);});
test('group snapshot sorts journals, preserves field absence and detects changed or missing groups',()=>{
  const before=groupView(row(1,{group_title:'split',transactions:[{transaction_journal_id:'20',reconciled:false},{transaction_journal_id:'10',notes:null}]}));
  assert.deepEqual(before.transactions.map(s=>s.transaction_journal_id),['10','20']);assert.ok(!Object.hasOwn(before.transactions[0],'reconciled'));
  assert.deepEqual(changedExisting([before],[]),['1']);assert.deepEqual(changedExisting([before],[structuredClone(before)]),[]);
  const after=structuredClone(before);after.transactions[1].reconciled=true;assert.deepEqual(changedExisting([before],[after]),['1']);
  assert.throws(()=>groupView(row(1,{transactions:[{transaction_journal_id:'10'},{transaction_journal_id:'10'}]})),/Ambiguous journal/);
});
test('resource identities must be fresh numeric strings',()=>{const ids=new Set(['1']);assert.throws(()=>assertFreshResource({id:'1'},ids),/reused/);assert.throws(()=>assertFreshResource({id:'x'},ids),/numeric/);assert.equal(assertFreshResource({id:'2'},ids),'2');assert.ok(ids.has('2'));});

test('exact native balance: one flag and no correction',async()=>{const f=fake({scenario:'exact'});assert.deepEqual(await f.run(),{incomplete:0});assert.equal(f.writes.length,5);assert.equal(f.checkpoints[0].statement.target,'100.00');assert.ok(f.logs.some(x=>x==='EXACT PRESERVATION {"matches":true}'));});
test('exact match catches hidden correction in filtered surface',async()=>{const f=fake({scenario:'exact',hiddenCorrection:true});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(f.writes.length,5);});
test('exact match requires observed true flag',async()=>{const f=fake({scenario:'exact',wrongFlag:true});assert.deepEqual(await f.run(),{incomplete:1});});
test('exact match rejects metadata drift',async()=>{const f=fake({scenario:'exact',mutateMetadata:true});assert.deepEqual(await f.run(),{incomplete:1});});
test('exact match stops before native submission when filtered read incomplete',async()=>{const f=fake({scenario:'exact',missingSurface:true});await assert.rejects(f.run(),/Incomplete exact surface/);assert.equal(f.checkpoints.length,0);});
test('unsupported native case fails before setup',async()=>{const f=fake({scenario:'unknown'});await assert.rejects(f.run(),/Unsupported native scenario/);assert.equal(f.writes.length,0);});

test('excess observes negative native correction with complete filtered read-back',async()=>{const f=fake({scenario:'excess'});assert.deepEqual(await f.run(),{incomplete:0});assert.equal(f.writes.length,5);assert.equal(f.checkpoints[0].statement.target,'90.00');assert.ok(f.logs.some(x=>x.startsWith('EXCESS CORRECTION ')));});
test('excess discovers correction omitted from default global listing',async()=>{const f=fake({scenario:'excess',hiddenCorrection:true});assert.deepEqual(await f.run(),{incomplete:0});});
test('excess rejects wrong correction party type',async()=>{const f=fake({scenario:'excess',badCorrection:true});assert.deepEqual(await f.run(),{incomplete:1});});
test('excess rejects wrong correction date or time',async()=>{const f=fake({scenario:'excess',wrongCorrectionDate:true});assert.deepEqual(await f.run(),{incomplete:1});});
test('excess rejects target metadata drift',async()=>{const f=fake({scenario:'excess',mutateMetadata:true});assert.deepEqual(await f.run(),{incomplete:1});});
test('excess fails closed when special list incomplete',async()=>{const f=fake({scenario:'excess',missingSurface:true});await assert.rejects(f.run(),/Incomplete exact surface/);assert.equal(f.checkpoints.length,0);});


test('USD non-primary shortfall creates one USD 2 native correction',async()=>{const f=fake({scenario:'usd'});assert.deepEqual(await f.run(),{incomplete:0});assert.equal(f.writes.length,5);assert.equal(f.checkpoints[0].statement.currency,'USD');assert.equal(f.checkpoints[0].statement.balance,'20.00');assert.equal(f.checkpoints[0].statement.target,'22.00');assert.ok(f.logs.some(x=>x.startsWith('USD CORRECTION ')));assert.ok(f.logs.some(x=>x.includes('currencies/USD/transactions')));});
test('USD primary preference blocks fixture creation',async()=>{const f=fake({scenario:'usd',primaryUSD:true});await assert.rejects(f.run(),/USD must be non-primary/);assert.equal(f.writes.length,0);assert.equal(f.checkpoints.length,0);});
test('USD correction hidden from ordinary list is found by filtered read-back',async()=>{const f=fake({scenario:'usd',hiddenCorrection:true});assert.deepEqual(await f.run(),{incomplete:0});});
for(const [label,options] of Object.entries({currency:{badCorrectionCurrency:true},amount:{badCorrectionAmount:true},orientation:{badOrientation:true},date:{wrongCorrectionDate:true},metadata:{mutateMetadata:true},twin:{mutateTwin:true}}))test('USD rejects '+label+' drift',async()=>{const f=fake({scenario:'usd',...options});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(f.writes.length,5);});
test('USD missing filtered list blocks native action',async()=>{const f=fake({scenario:'usd',missingSurface:true});await assert.rejects(f.run(),/Incomplete exact surface/);assert.equal(f.checkpoints.length,0);});

test('USD rejects primary preference drift after native action',async()=>{const f=fake({scenario:'usd',changePrimary:true});assert.deepEqual(await f.run(),{incomplete:1});assert.ok(f.logs.some(x=>x==='USD PRIMARY CONTROL {"before":"EUR","after":"USD","matches":false}'));});
