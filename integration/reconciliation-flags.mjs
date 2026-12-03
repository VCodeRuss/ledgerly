// M3.0 stage 3: one recorded disposable twin, no production permission changes.
import assert from 'node:assert/strict';
import { cents } from './seed.mjs';
import { groupView, statement } from './reconciliation-contract.mjs';
import { reference as r } from './reconciliation-discovery.mjs';
import { collectProbeList } from './transaction-links-contract.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
export const recordedGroups = [
  {
    "id": "290",
    "group_title": null,
    "transactions": [
      {
        "transaction_journal_id": "301",
        "type": "deposit",
        "date": "2025-06-15T12:00:00+08:00",
        "order": 0,
        "description": "Parity M30 613f1f231c native deposit",
        "amount": "100.000000000000",
        "currency_id": "42",
        "currency_code": "PHP",
        "foreign_amount": null,
        "foreign_currency_id": null,
        "foreign_currency_code": null,
        "source_id": "373",
        "source_type": "Revenue account",
        "destination_id": "374",
        "destination_type": "Asset account",
        "reconciled": true,
        "notes": "Parity M30 613f1f231c notes native deposit",
        "internal_reference": null,
        "external_id": null,
        "external_url": null,
        "interest_date": null,
        "book_date": null,
        "process_date": null,
        "due_date": null,
        "payment_date": null,
        "invoice_date": null,
        "tags": [],
        "category_id": null,
        "budget_id": null,
        "bill_id": null
      }
    ]
  },
  {
    "id": "291",
    "group_title": null,
    "transactions": [
      {
        "transaction_journal_id": "302",
        "type": "deposit",
        "date": "2025-06-15T12:00:00+08:00",
        "order": 0,
        "description": "Parity M30 613f1f231c twin deposit",
        "amount": "100.000000000000",
        "currency_id": "42",
        "currency_code": "PHP",
        "foreign_amount": null,
        "foreign_currency_id": null,
        "foreign_currency_code": null,
        "source_id": "373",
        "source_type": "Revenue account",
        "destination_id": "375",
        "destination_type": "Asset account",
        "reconciled": false,
        "notes": "Parity M30 613f1f231c notes twin deposit",
        "internal_reference": null,
        "external_id": null,
        "external_url": null,
        "interest_date": null,
        "book_date": null,
        "process_date": null,
        "due_date": null,
        "payment_date": null,
        "invoice_date": null,
        "tags": [],
        "category_id": null,
        "budget_id": null,
        "bill_id": null
      }
    ]
  },
  {
    "id": "292",
    "group_title": null,
    "transactions": [
      {
        "transaction_journal_id": "303",
        "type": "reconciliation",
        "date": "2025-06-30T00:00:00+08:00",
        "order": 0,
        "description": "Reconciliation (June 1st, 2025 to June 30th, 2025)",
        "amount": "10.000000000000",
        "currency_id": "42",
        "currency_code": "PHP",
        "foreign_amount": null,
        "foreign_currency_id": null,
        "foreign_currency_code": null,
        "source_id": "376",
        "source_type": "Reconciliation account",
        "destination_id": "374",
        "destination_type": "Asset account",
        "reconciled": true,
        "notes": null,
        "internal_reference": null,
        "external_id": null,
        "external_url": null,
        "interest_date": null,
        "book_date": null,
        "process_date": null,
        "due_date": null,
        "payment_date": null,
        "invoice_date": null,
        "tags": [],
        "category_id": null,
        "budget_id": null,
        "bill_id": null
      }
    ]
  }
];
const target=`transactions/${r.twinGroup}`;
const success=x=>x?.status>=200&&x.status<300;
const sorted=rows=>[...rows].sort((a,b)=>a.id.localeCompare(b.id));
// Exclude only group-level update bookkeeping, not any split field or group title.
function fullGroup(row){
  assert.ok(row?.attributes&&typeof row.id==='string','Group detail missing');
  const attributes={...row.attributes};
  delete attributes.updated_at;
  return {id:row.id,attributes:{...attributes,transactions:[...byJournal(attributes.transactions).values()].sort((a,b)=>a.transaction_journal_id.localeCompare(b.transaction_journal_id))}};
}
function withFlag(snapshot,flag){
  const copy=structuredClone(snapshot);
  for(const g of [copy.details.find(g=>g.id===r.twinGroup),...copy.lists.flatMap(l=>l.groups.filter(g=>g.id===r.twinGroup))]){
    assert.ok(g,'Twin absent from snapshot');
    const splits=g.attributes?.transactions??g.transactions;
    assert.equal(splits.length,1,'Twin membership changed');
    assert.equal(splits[0].transaction_journal_id,r.twinJournal);
    splits[0].reconciled=flag;
  }
  return copy;
}
function payload(group,flag){
  assert.equal(group.id,r.twinGroup);assert.equal(group.attributes.group_title,null);
  const [s]=group.attributes.transactions;assert.equal(group.attributes.transactions.length,1);
  assert.equal(s.transaction_journal_id,r.twinJournal);assert.equal(s.order,0);
  // Explicit complete membership/title/order and unchanged core fields. Other metadata
  // is not resent: exact full read-back must establish preservation, not assume it.
  const keys=['transaction_journal_id','type','date','amount','description','order','currency_id','source_id','destination_id','notes'];
  for(const k of keys)assert.ok(Object.hasOwn(s,k),`Missing candidate field: ${k}`);
  return {group_title:group.attributes.group_title,apply_rules:false,fire_webhooks:false,transactions:[{...Object.fromEntries(keys.map(k=>[k,s[k]])),reconciled:flag}]};
}
export async function probeReconciliationFlags(raw,{guard,claim,log=console.log}={}){
  assert.equal(typeof guard,'function');assert.equal(typeof claim,'function');
  let attempts=0,phase='preflight',checkpoint='identity',lastState='not submitted';
  const emit=(label,value)=>log(`${label} ${JSON.stringify(value)}`);
  const get=path=>raw(path,'GET');
  async function detail(path,id){const x=await get(path);assert.ok(success(x)&&x.data?.data?.id===id,`Required detail unavailable: ${path}`);return x.data.data;}
  async function list(path,query='',grouped=false){
    let basis;
    const x=await collectProbeList(grouped?p=>p.startsWith('transactions?')?get(`${path}?${query?query+'&':''}${p.slice('transactions?'.length)}`):get(p):get,grouped?'transactions':path,m=>{if(Object.hasOwn(m,'countBasis'))basis=m.countBasis;});
    assert.ok(x.rows&&['rows','journals'].includes(basis),`Incomplete list: ${path}`);return x.rows;
  }
  async function snapshot(flag){
    const details=[];
    for(const expected of recordedGroups){
      checkpoint=`group ${expected.id}`;
      const row=await detail(`transactions/${expected.id}`,expected.id);
      const want=structuredClone(expected);if(want.id===r.twinGroup)want.transactions[0].reconciled=flag;
      // Historical correction report recorded the split, not its group title.
      if(want.id==='292')want.group_title=groupView(row).group_title;
      assert.deepEqual(groupView(row),want,`Recorded group changed: ${expected.id}`);
      const journal=want.transactions[0].transaction_journal_id;checkpoint=`journal ${journal}`;
      const actual=fullGroup(row);
      assert.deepEqual(fullGroup(await detail(`transaction-journals/${journal}`,expected.id)),actual,'Journal/group detail mismatch');
      details.push(actual);
    }
    const accounts=[];
    for(const [id,label,ending] of [[r.native,'native shortfall',11000n],[r.twin,'API twin untouched',10000n]]){
      const balances={};
      for(const [day,expected] of [[statement.start,0n],[statement.before,10000n],[statement.end,ending],[statement.after,ending]]){
        checkpoint=`account ${id} dated ${day}`;
        const {attributes:a}=await detail(`accounts/${id}?date=${day}`,id);
        assert.ok(a.name===`${r.prefix} ${label}`&&a.type==='asset'&&a.currency_code==='PHP'&&cents(a.virtual_balance)===0n,'Reference account identity mismatch');
        assert.equal(cents(a.current_balance),expected,'Reference dated balance changed');balances[day]=a.current_balance;
      }
      accounts.push({id,balances});
    }
    checkpoint='party identities';
    const revenue=(await detail(`accounts/${r.revenue}`,r.revenue)).attributes;
    assert.ok(revenue.name===`${r.prefix} revenue`&&revenue.type==='revenue','Revenue identity mismatch');
    const correction=(await detail('accounts/376','376')).attributes;
    assert.ok(correction.type==='reconciliation'&&correction.currency_code==='PHP','Correction account identity mismatch');
    const lists=[];
    for(const [path,query,expectedIds] of [[`accounts/${r.native}/transactions`,'type=all',[r.nativeGroup,'292']],[`accounts/${r.twin}/transactions`,'type=all',[r.twinGroup]],['transactions','type=all',null]]){
      checkpoint=`list ${path}`;
      const groups=sorted((await list(path,query,true)).map(groupView));
      if(expectedIds)assert.deepEqual(groups.map(g=>g.id),[...expectedIds].sort(),'Unexpected account group membership');
      for(const g of details){if(!expectedIds||expectedIds.includes(g.id))assert.deepEqual(groups.find(x=>x.id===g.id),groupView(g),'List/detail mismatch');}
      lists.push({path,groups});
    }
    const associations=[];
    for(const g of details){const journal=g.attributes.transactions[0].transaction_journal_id;
      checkpoint=`links ${journal}`;const links=await list(`transaction-journals/${journal}/links`);
      checkpoint=`goal events ${g.id}`;const events=await list(`transactions/${g.id}/piggy-bank-events`);
      assert.equal(links.length,0,'Unexpected transaction links');assert.equal(events.length,0,'Unexpected goal events');
      associations.push({id:g.id,links:0,goalEvents:0});
    }
    return {details,accounts,lists,associations};
  }
  // No unrelated transaction bodies are emitted. The global list is compared in memory.
  const report=(label,s)=>emit(label,{groups:s.details.map(groupView),balances:s.accounts,associations:s.associations,globalGroupCount:s.lists[2].groups.length});
  async function put(before,flag){
    phase=flag?'set':'unset';lastState='not submitted';checkpoint='identity';
    await guard();const fresh=await snapshot(!flag);checkpoint='stale snapshot comparison';assert.deepEqual(fresh,before,'Stale preview: no next write');
    checkpoint='candidate payload';const body=payload(fresh.details.find(g=>g.id===r.twinGroup),flag);
    checkpoint='exclusive attempt marker';if(attempts===0)await claim(); // persistent, exclusive local attempt marker before any request
    attempts++;lastState='uncertain';checkpoint='PUT transport';emit('SUBMIT',{phase,path:target,body});
    let result;
    try{result=await raw(target,'PUT',body);}catch{emit('WRITE RESULT',{phase,state:'uncertain',transportFailure:true});throw Error('Transport failure: write may have applied');}
    emit('HTTP RESULT',{phase,status:result.status,validationKeys:Object.keys(result.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)).slice(0,30)});
    if(!success(result)){
      let unchanged=false;try{await guard();assert.deepEqual(await snapshot(!flag),fresh);unchanged=true;}catch{/* uncertain */}
      lastState=result.status>=400&&result.status<500&&unchanged?'rejected/confirmed unchanged':'uncertain';
      emit('WRITE RESULT',{phase,state:lastState,readBackUnchanged:unchanged});
      throw Error('Non-success response: no next write');
    }
    // Even HTTP success is uncertain until independent read-back and preservation pass.
    const expected=withFlag(fresh,flag);
    let responseMatches=false;
    try{const returned=fullGroup(result.data?.data);assert.equal(returned.id,r.twinGroup);emit('PUT RESPONSE',groupView(returned));assert.deepEqual(returned,expected.details.find(g=>g.id===r.twinGroup));responseMatches=true;}catch{/* still independently read back */}
    emit('RESPONSE MATCH',{phase,responseMatches});
    checkpoint='post-write identity';await guard();const after=await snapshot(flag);report('READ BACK',after);
    checkpoint='post-write snapshot comparison';assert.deepEqual(after,expected,'Unexpected preservation change');
    checkpoint='PUT response comparison';assert.ok(responseMatches,'PUT response differs from expected group');
    report(flag?'AFTER SET':'AFTER UNSET',after);
    lastState='applied/confirmed';emit('WRITE RESULT',{phase,state:lastState});return after;
  }
  try{
    await guard();const before=await snapshot(false);report('BEFORE',before);
    const set=await put(before,true);const unset=await put(set,false);
    assert.deepEqual(unset,before,'Round trip did not restore snapshot');
    emit('FLAG RESULT',{attempts,restored:true,incomplete:0});return {incomplete:0};
  }catch{
    emit('FLAG RESULT',{attempts,phase,checkpoint,lastState,restored:false,incomplete:1,reason:'Guard, response or preservation failed; inspect report. No automatic retry or compensating write.'});
    return {incomplete:1};
  }
}
