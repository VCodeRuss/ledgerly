import test from 'node:test';
import assert from 'node:assert/strict';
import { probeReconciliationFlags, recordedGroups } from './reconciliation-flags.mjs';
import { reference as r } from './reconciliation-discovery.mjs';
import { statement } from './reconciliation-contract.mjs';
const row=(id,attributes)=>({id,attributes});
const response=data=>({status:200,data:{data:structuredClone(data)}});
const page=data=>({status:200,data:{data:structuredClone(data),meta:{pagination:{total:data.length,total_pages:1,current_page:1}}}});
function fake(mode='pass'){
  const groups=recordedGroups.map(g=>row(g.id,{group_title:g.group_title,created_at:'fixed',updated_at:'initial',transactions:structuredClone(g.transactions)}));
  const twin=groups.find(g=>g.id===r.twinGroup);twin.attributes.transactions[0].sepa_cc=null;
  const unrelated=row('555',{group_title:null,transactions:[{transaction_journal_id:'556',reconciled:false,notes:'unrelated'}]});
  const logs=[],writes=[];let guards=0,claims=0;
  if(mode==='wrong-flag')twin.attributes.transactions[0].reconciled=true;
  if(mode==='wrong-correction')groups[2].attributes.transactions[0].amount='11.00';
  if(mode==='extra-split')twin.attributes.transactions.push({...twin.attributes.transactions[0],transaction_journal_id:'999'});
  async function raw(path,method='GET',body){
    if(method==='PUT'){
      assert.equal(path,'transactions/291');assert.equal(claims,1);assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);assert.equal(body.group_title,null);
      assert.equal(body.transactions.length,1);assert.equal(body.transactions[0].transaction_journal_id,'302');assert.equal(body.transactions[0].order,0);assert.equal(body.transactions[0].amount,'100.000000000000');
      writes.push(body.transactions[0].reconciled);
      if(mode==='reject'||mode==='reject-unset'&&writes.length===2)return {status:422,data:{errors:{reconciled:['rejected']}}};
      if(mode!=='ignored')twin.attributes.transactions[0].reconciled=body.transactions[0].reconciled;
      twin.attributes.updated_at='changed';
      if(mode==='transport')throw Error('timeout');
      if(mode==='metadata')twin.attributes.transactions[0].sepa_cc='changed';
      if(mode==='unrelated')unrelated.attributes.transactions[0].notes='changed';
      if(mode==='response')return {status:200,data:null};
      return response(twin);
    }
    assert.equal(method,'GET');assert.equal(body,undefined);
    const [base,query]=path.split('?'),parts=base.split('/'),params=new URLSearchParams(query);
    if(parts[0]==='accounts'&&parts.length===2){
      const id=parts[1];if(id===r.revenue)return response(row(id,{name:r.prefix+' revenue',type:'revenue'}));if(id==='376')return response(row(id,{type:'reconciliation',currency_code:'PHP'}));
      const day=params.get('date');const balance=day===statement.start?'0':id===r.native&&day>=statement.end?'110.00':'100.00';
      return response(row(id,{name:mode==='wrong-name'?'wrong':r.prefix+(id===r.native?' native shortfall':' API twin untouched'),type:'asset',currency_code:'PHP',virtual_balance:'0',current_balance:mode==='balance'&&writes.length?'101.00':balance}));
    }
    if(parts[2]==='links'||parts[2]==='piggy-bank-events')return page(mode==='links'&&parts[2]==='links'?[row('55',{})]:mode==='goals'&&parts[2]==='piggy-bank-events'?[row('55',{})]:[]);
    if(parts.length===2&&['transactions','transaction-journals'].includes(parts[0])){
      const g=groups.find(g=>g.id===parts[1]||g.attributes.transactions[0].transaction_journal_id===parts[1]);assert.ok(g);return response(g);
    }
    assert.equal(params.get('type'),'all');
    const result=page(base==='transactions'?[...groups,unrelated]:groups.filter(g=>g.attributes.transactions.some(s=>s.destination_id===parts[1])));
    if(mode==='incomplete')result.data.meta.pagination.total+=1;
    return result;
  }
  return {logs,writes,run:()=>probeReconciliationFlags(raw,{guard:async()=>{guards++;if(mode==='guard')throw Error('guard');if(mode==='stale'&&guards===2)unrelated.attributes.transactions[0].notes='stale';},claim:()=>{if(mode==='claimed')throw Error('exists');claims++;},log:x=>logs.push(x)})};
}
const result=f=>JSON.parse(f.logs.find(x=>x.startsWith('FLAG RESULT ')).slice(12));
test('set/unset verifies response, exact snapshots, associations and one claim',async()=>{const f=fake();assert.deepEqual(await f.run(),{incomplete:0});assert.deepEqual(f.writes,[true,false]);assert.equal(result(f).restored,true);});
for(const mode of ['wrong-flag','wrong-correction','extra-split','wrong-name','links','goals','incomplete','guard','stale','claimed'])test(`pre-write stop: ${mode}`,async()=>{const f=fake(mode);assert.deepEqual(await f.run(),{incomplete:1});assert.deepEqual(f.writes,[]);assert.equal(result(f).attempts,0);});
for(const mode of ['reject','ignored','metadata','unrelated','transport','response','balance'])test(`stop without unset: ${mode}`,async()=>{const f=fake(mode);assert.deepEqual(await f.run(),{incomplete:1});assert.deepEqual(f.writes,[true]);assert.equal(result(f).restored,false);});
test('rejected unset stops with set still applied',async()=>{const f=fake('reject-unset');assert.deepEqual(await f.run(),{incomplete:1});assert.deepEqual(f.writes,[true,false]);assert.equal(result(f).lastState,'rejected/confirmed unchanged');});
