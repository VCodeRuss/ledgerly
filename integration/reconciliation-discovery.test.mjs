import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverReconciliation, reference as r } from './reconciliation-discovery.mjs';
import { statement } from './reconciliation-contract.mjs';
const row=(id,attributes)=>({id,attributes});
const response=data=>({status:200,data:{data}});
const page=data=>({status:200,data:{data,meta:{pagination:{total:data.length,total_pages:1,current_page:1}}}});
function fake({missing=false,wrongName=false,badTotal=false,wrongDetail=false,changed=false,ambiguous=false,rejected=false}={}){
  const logs=[],calls=[];let guards=0;
  const deposit=(id,journal,dest,label,flag)=>row(id,{group_title:null,transactions:[{transaction_journal_id:journal,type:'deposit',date:statement.depositDate,description:`${r.prefix} ${label}`,amount:'100.00',currency_code:'PHP',source_id:r.revenue,destination_id:dest,reconciled:flag,notes:`${r.prefix} notes ${label}`} ]});
  const native=deposit(r.nativeGroup,r.nativeJournal,r.native,'native deposit',true),twin=deposit(r.twinGroup,r.twinJournal,r.twin,'twin deposit',false);
  const correction=row('292',{group_title:null,transactions:[{transaction_journal_id:'303',type:'reconciliation',date:statement.end+'T12:00:00+08:00',description:'Synthetic correction',amount:'10.00',currency_code:'PHP',source_id:'376',destination_id:r.native,reconciled:true}]});
  const extra=structuredClone(correction);extra.id='293';extra.attributes.transactions[0].transaction_journal_id='304';
  const corrections=missing?[]:ambiguous?[correction,extra]:[correction];
  async function get(path,method='GET',body){assert.equal(method,'GET');assert.equal(body,undefined);calls.push(path);
    const [base,query]=path.split('?'),params=new URLSearchParams(query);
    if(/^accounts\/\d+$/.test(base)){
      const id=base.split('/')[1];if(id===r.revenue)return response(row(id,{name:`${r.prefix} revenue`,type:'revenue'}));if(id==='376')return response(row(id,{type:'reconciliation',currency_code:'PHP'}));
      assert.ok([r.native,r.twin].includes(id));const day=params.get('date');const bal=day===statement.start?'0.00':id===r.native&&day>=statement.end?'110.00':'100.00';
      return response(row(id,{name:wrongName?'Wrong':`${r.prefix} ${id===r.native?'native shortfall':'API twin untouched'}`,type:'asset',currency_code:'PHP',virtual_balance:'0.00',current_balance:changed&&guards>1?'111.00':bal}));
    }
    if(/^transactions\/\d+$/.test(base)||/^transaction-journals\/\d+$/.test(base)){
      const id=base.split('/')[1];const g=[native,twin,correction,extra].find(g=>g.id===id||g.attributes.transactions[0].transaction_journal_id===id);assert.ok(g);const out=structuredClone(g);if(wrongDetail&&g.id==='292')out.attributes.transactions[0].amount='11.00';return response(out);
    }
    if(base==='summary/basic')return {status:200,data:{'earned-in-PHP':{monetary_value:'200.00',currency_code:'PHP'}}};
    assert.ok([`accounts/${r.native}/transactions`,'transactions','currencies/PHP/transactions'].includes(base));const type=params.get('type');
    if(rejected&&type==='special')return {status:422,data:{errors:{type:['rejected']}}};
    const data=['reconciliation','special'].includes(type)?corrections:type==='all'?[native,...corrections]:type==='withdrawal'?[]:[native];const out=page(structuredClone(data));if(badTotal&&type==='reconciliation')out.data.meta.pagination.total+=1;return out;
  }
  return {logs,calls,run:()=>discoverReconciliation(get,{log:x=>logs.push(x),guard:async()=>{guards++;}})};
}
const result=f=>JSON.parse(f.logs.find(x=>x.startsWith('DISCOVERY RESULT ')).slice('DISCOVERY RESULT '.length));
test('discovers one hidden correction via explicit filters, GET only',async()=>{const f=fake();assert.deepEqual(await f.run(),{incomplete:0});assert.equal(result(f).verifiedCorrections,1);assert.equal(result(f).writes,0);assert.ok(f.calls.includes('transaction-journals/303'));assert.equal(result(f).reportingImpact,'not established');});
test('missing correction stays unresolved',async()=>{const f=fake({missing:true});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(result(f).candidateCount,0);});
test('wrong fixture identity stops before lists',async()=>{const f=fake({wrongName:true});await assert.rejects(f.run(),/identity mismatch/);assert.equal(f.calls.length,1);});
test('incomplete pagination is not accepted',async()=>{const f=fake({badTotal:true});assert.deepEqual(await f.run(),{incomplete:1});assert.ok(result(f).incompleteQueries>0);});
test('list and detail mismatch not verified',async()=>{const f=fake({wrongDetail:true});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(result(f).verifiedCorrections,0);});
test('changed fixture during discovery stops acceptance',async()=>{const f=fake({changed:true});await assert.rejects(f.run(),/dated balance changed/);});
test('multiple plausible corrections require review',async()=>{const f=fake({ambiguous:true});assert.deepEqual(await f.run(),{incomplete:1});assert.equal(result(f).candidateCount,2);});
test('rejected filter is recorded, not assumed empty',async()=>{const f=fake({rejected:true});assert.deepEqual(await f.run(),{incomplete:1});assert.ok(f.logs.some(x=>x.startsWith('LIST INCOMPLETE')&&x.includes('422')));});
