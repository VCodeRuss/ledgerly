import test from 'node:test';
import assert from 'node:assert/strict';
import { assertOwnedLink, collectProbeList, probeTransactionLinks } from './transaction-links-contract.mjs';
import { rawAuditClient } from './audit-contract.mjs';
import { cents } from './seed.mjs';
const row=(id,attributes={})=>({id:String(id),attributes});
const page=rows=>({status:200,data:{data:rows,meta:{pagination:{total_pages:1,total:rows.length,current_page:1}}}});
function fixture({reuse=false,ignoreNotes=false,wrongSibling=false,ignoreGoal=false,missingEvents=false,rejectDelete=false}={}){
  const maps=Object.fromEntries(['accounts','transactions','piggy-banks','transaction-links','currencies','link-types'].map(k=>[k,new Map()]));
  maps.accounts.set('1',row(1,{name:'Original',current_balance:'42.00'}));
  maps['transaction-links'].set('2',row(2,{inward_id:'3',outward_id:'4'}));
  maps.currencies.set('5',row(5,{code:'PHP',enabled:true,decimal_places:2}));maps['link-types'].set('6',row(6,{name:'Related',inward:'related to',outward:'related to',editable:false}));
  const events=[],writes=[],logs=[];let id=100,journal=200;
  const add=(resource,attrs)=>{const r=row(id++,attrs);maps[resource].set(r.id,r);return r;};
  const balance=(account,delta)=>{const a=maps.accounts.get(account).attributes;const n=cents(a.current_balance)+delta;a.current_balance=`${n/100n}.${String(n%100n).padStart(2,'0')}`;};
  function get(path){const [resource,key,sub]=path.split('?')[0].split('/');if(sub==='links')return page([...maps['transaction-links'].values()].filter(r=>[r.attributes.inward_id,r.attributes.outward_id].includes(key)));if(sub==='events'||sub==='piggy-bank-events'){if(missingEvents)return {status:404,data:null};return page(events.filter(e=>sub==='events'?e.attributes.piggy_bank_id===key:e.attributes.transaction_group_id===key));}if(path.includes('limit='))return page([...maps[resource].values()]);const r=maps[resource].get(key);return r?{status:200,data:{data:r}}:{status:404,data:null};}
  async function raw(path,method='GET',body){if(method==='GET')return structuredClone(get(path));writes.push({path,method,body:structuredClone(body)});const [resource,key]=path.split('/');let r;
    if(method==='POST'){
      if(resource==='accounts')r=add(resource,{...body,current_balance:body.opening_balance});
      if(resource==='transactions'){assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);r=add(resource,{group_title:body.group_title,transactions:body.transactions.map(s=>{balance(s.source_id,-cents(s.amount));balance(s.destination_id,cents(s.amount));const {piggy_bank_id,piggy_bank_name,...rest}=s;return {...rest,transaction_journal_id:String(journal++),_goal:piggy_bank_id?String(piggy_bank_id):[...maps['piggy-banks'].values()].find(g=>g.attributes.name===piggy_bank_name)?.id};})});for(const s of r.attributes.transactions)if(s._goal&&!ignoreGoal){const g=maps['piggy-banks'].get(s._goal).attributes;g.current_amount=String((cents(g.current_amount)+cents(s.amount))/100n)+'.00';g.accounts[0].current_amount=g.current_amount;events.push(row(id++,{piggy_bank_id:s._goal,transaction_group_id:r.id,transaction_journal_id:s.transaction_journal_id,amount:s.amount,currency_code:'PHP'}));}}
      if(resource==='transaction-links'){if(reuse)return {status:200,data:{data:row(2)}};r=add(resource,body);}
      if(resource==='piggy-banks')r=add(resource,{...body,currency_code:'PHP',current_amount:'0.00'});
    }else if(method==='PUT'){r=maps[resource].get(key);assert.ok(r);if(resource==='transaction-links'){if(!ignoreNotes)Object.assign(r.attributes,body);if(wrongSibling){const split=[...maps.transactions.values()][0].attributes.transactions[0];split.amount='99.00';}}else{assert.equal(body.apply_rules,false);assert.equal(body.fire_webhooks,false);for(const p of body.transactions){const s=r.attributes.transactions.find(t=>t.transaction_journal_id===p.transaction_journal_id);if(p.amount){const diff=cents(p.amount)-cents(s.amount);balance(s.source_id,-diff);balance(s.destination_id,diff);}Object.assign(s,p);}}}
    else if(method==='DELETE'){assert.equal(resource,'transaction-links');assert.notEqual(key,'2');if(rejectDelete)return {status:422,data:{errors:{id:['test']}}};maps[resource].delete(key);return {status:204,data:null};}
    assert.ok(r);return structuredClone({status:200,data:{data:r}});
  }
  return {writes,logs,run:()=>probeTransactionLinks(async path=>{const r=get(path);assert.equal(r.status,200);return structuredClone(r.data);},raw,{nonce:'1234567890',log:s=>logs.push(s)})};
}
test('links use a specific split journal, notes round-trip, only owned link deleted, both goal selectors observed',async()=>{const m=fixture();assert.deepEqual(await m.run(),{incomplete:0,mismatches:0});const link=m.writes.find(w=>w.path==='transaction-links'&&w.method==='POST');assert.equal(link.body.inward_id,'201');assert.equal(link.body.outward_id,'202');assert.ok(m.logs.some(s=>s.includes('after native amount edit')));assert.ok(m.logs.some(s=>s.includes('after name-linked transfer')));assert.equal(m.writes.filter(w=>w.method==='DELETE').length,1);assert.ok(m.writes.every(w=>!w.path.startsWith('link-types')));});
test('reused pre-existing link ID aborts before update or deletion',async()=>{const m=fixture({reuse:true});await assert.rejects(m.run(),/reused resource ID/);assert.ok(!m.writes.some(w=>['PUT','DELETE'].includes(w.method)));});
test('silently ignored note changes are mismatches',async()=>{const m=fixture({ignoreNotes:true});assert.equal((await m.run()).mismatches,2);});
test('unexpected sibling mutation stops before deleting the link',async()=>{const m=fixture({wrongSibling:true});await assert.rejects(m.run(),/changed transaction data/);assert.ok(!m.writes.some(w=>w.method==='DELETE'));});
test('goal association observations expose ignored allocation without claiming acceptance',async()=>{const m=fixture({ignoreGoal:true});assert.equal((await m.run()).mismatches,2);const data=m.logs.filter(s=>s.startsWith('GOAL STATE ')).map(s=>JSON.parse(s.slice(11)));assert.equal(data.find(s=>s.label==='after linked transfer').goal.current_amount,'0.00');assert.deepEqual(data.find(s=>s.label==='after linked transfer').goalEvents,[]);});
test('unavailable event endpoints remain incomplete rather than empty success',async()=>{const m=fixture({missingEvents:true});assert.ok((await m.run()).incomplete>0);assert.ok(m.logs.some(s=>s.includes('"goalEventsStatus":404,"goalEvents":null')));});
test('rejected link deletion is recorded, link remains visible',async()=>{const m=fixture({rejectDelete:true});assert.equal((await m.run()).incomplete,1);assert.ok(m.logs.some(s=>s.startsWith('LINK DELETE')&&s.includes('"status":422,"readBackStatus":200')));});
test('paged collection rejects duplicate IDs and reports rejected pages',async()=>{await assert.rejects(collectProbeList(async()=>({status:200,data:{data:[row(1)],meta:{pagination:{total_pages:2}}}}),'links'),/Duplicate/);assert.deepEqual(await collectProbeList(async()=>({status:404,data:null}),'links'),{status:404,rows:null,validationKeys:[]});});
test('ownership check rejects non-probe links and changed endpoints',()=>{assert.throws(()=>assertOwnedLink(row(2), '2',new Set(),{}),/non-probe/);assert.throws(()=>assertOwnedLink(row(2,{inward_id:'3',outward_id:'4'}),'2',new Set(['2']),{inward_id:'5',outward_id:'4'}),/Inward journal/);});
test('audit deletion is opt-in and restricted to numeric transaction-link paths',async()=>{await assert.rejects(rawAuditClient('test')('transaction-links/123','DELETE'));await assert.rejects(rawAuditClient('test',{allowLinkDeletion:true})('transactions/123','DELETE'));await assert.rejects(rawAuditClient('test',{allowLinkDeletion:true})('transaction-links/123?all=1','DELETE'));await assert.rejects(rawAuditClient('test',{allowLinkDeletion:true})('transaction-links/123','DELETE',{}));});


test('grouped transaction list can exactly reconcile reported journal total across pages',async()=>{
  const group=(id,journals)=>row(id,{transactions:journals.map(j=>({transaction_journal_id:String(j)}))});
  const pages=[Array.from({length:50},(_,i)=>group(i+1,[1000+i,...(i<6?[2000+i]:[])])),Array.from({length:50},(_,i)=>group(51+i,[1050+i])),[group(101,[1100])]];
  const observations=[];
  const result=await collectProbeList(async path=>{const n=Number(new URLSearchParams(path.split('?')[1]).get('page'));return {status:200,data:{data:pages[n-1],meta:{pagination:{current_page:n,total_pages:3,total:107}}}};},'transactions',x=>observations.push(x));
  assert.equal(result.rows.length,101);assert.deepEqual(observations.at(-1),{path:'transactions',reportedTotal:107,receivedRows:101,receivedJournals:107,countBasis:'journals'});
});
test('unexplained transaction list total remains a blocker with safe diagnostics',async()=>{
  const observations=[];
  await assert.rejects(collectProbeList(async()=>({status:200,data:{data:[row(1,{transactions:[{transaction_journal_id:'10'},{transaction_journal_id:'11'}]})],meta:{pagination:{total_pages:1,total:3}}}}),'transactions',x=>observations.push(x)),/Incomplete list: transactions/);
  assert.deepEqual(observations.at(-1),{path:'transactions',reportedTotal:3,receivedRows:1,receivedJournals:2,countBasis:'mismatch'});
});
test('other list endpoints must still match row totals',async()=>{
  for(const path of ['accounts','piggy-banks','transaction-links','transaction-journals/1/links','piggy-banks/1/events'])await assert.rejects(collectProbeList(async()=>({status:200,data:{data:[row(1,{transactions:[{transaction_journal_id:'10'},{transaction_journal_id:'11'}]})],meta:{pagination:{total_pages:1,total:2}}}}),path),/Incomplete list/);
});
test('duplicate journal identity across groups is rejected even if reported count matches',async()=>{
  await assert.rejects(collectProbeList(async()=>({status:200,data:{data:[row(1,{transactions:[{transaction_journal_id:'10'}]}),row(2,{transactions:[{transaction_journal_id:'10'}]})],meta:{pagination:{total_pages:1,total:2}}}}),'transactions'),/Duplicate journal/);
});

function fragmentedFixture({overlap=false,conflict=false,total=3,detailMismatch=false,fieldMismatch=false,detailUnavailable=false}={}){
  const a={transaction_journal_id:'10',amount:'1.00'},b={transaction_journal_id:overlap?'10':'11',amount:'2.00'},c={transaction_journal_id:'12',amount:'3.00'};
  const group=(id,journals,title='group')=>row(id,{group_title:title,transactions:journals});
  const pages=[[group(1,[a]),group(2,[c])],[group(1,[b],conflict?'changed':'group')]];
  const observations=[],reads=[];
  const raw=async path=>{
    reads.push(path);
    if(path==='transactions/1')return detailUnavailable?{status:404}:{status:200,data:{data:group(1,detailMismatch?[a]:[a,fieldMismatch?{...b,amount:'9.00'}:b])}};
    const n=Number(new URLSearchParams(path.split('?')[1]).get('page'));
    return {status:200,data:{data:pages[n-1],meta:{pagination:{current_page:n,total_pages:2,total}}}};
  };
  return {observations,reads,run:()=>collectProbeList(raw,'transactions',x=>observations.push(x))};
}
test('disjoint cross-page fragments merge only after exact journal total and detail confirmation',async()=>{
  const f=fragmentedFixture();const r=await f.run();assert.equal(r.rows.length,2);assert.deepEqual(r.rows[0].attributes.transactions.map(x=>x.transaction_journal_id),['10','11']);assert.ok(f.reads.includes('transactions/1'));assert.equal(f.observations.at(-1).membershipMatches,true);
});
test('overlapping journals across pages are rejected and logged',async()=>{const f=fragmentedFixture({overlap:true});await assert.rejects(f.run(),/Duplicate journal/);assert.deepEqual(f.observations.at(-1).overlappingJournals,['10']);});
test('conflicting group metadata is rejected',async()=>{await assert.rejects(fragmentedFixture({conflict:true}).run(),/Conflicting transaction group metadata/);});
test('fragmented groups require exact journal total, not group count',async()=>{await assert.rejects(fragmentedFixture({total:2}).run(),/Incomplete list/);});
test('fragment detail membership, field differences and unavailable detail are blockers',async()=>{
  await assert.rejects(fragmentedFixture({detailMismatch:true}).run(),/membership differs/);
  await assert.rejects(fragmentedFixture({fieldMismatch:true}).run(),/fields differ/);
  await assert.rejects(fragmentedFixture({detailUnavailable:true}).run(),/detail unavailable/);
});
test('duplicate groups within a single page are not accepted as fragments',async()=>{
  await assert.rejects(collectProbeList(async()=>({status:200,data:{data:[row(1,{transactions:[{transaction_journal_id:'10'}]}),row(1,{transactions:[{transaction_journal_id:'11'}]})],meta:{pagination:{total_pages:1,total:2}}}}),'transactions'),/Duplicate identity within page/);
});
