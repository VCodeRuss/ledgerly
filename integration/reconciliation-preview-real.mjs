// Test-only: pinned synthetic M3.0 records; no fixture creation or mutations.
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { all, money } from './seed.mjs';
import { groupView } from './reconciliation-contract.mjs';

export const previewCases = Object.freeze([
  {id:'409',name:'Parity M30 81bf066708 native split selected',currency:'PHP',group:'311',source:'408',balance:'100',journals:[['328','60',false,'transfer','Parity M30 81bf066708 native split journal 1'],['329','40',false,'transfer','Parity M30 81bf066708 native split journal 2']]},
  {id:'394',name:'Parity M30 68e847bb9e API twin untouched',currency:'USD',group:'301',source:'392',balance:'20',journals:[['314','20',false,'deposit','Parity M30 68e847bb9e twin deposit']]},
  {id:'378',name:'Parity M30 b54b2c0d27 native exact',currency:'PHP',group:'293',source:'377',balance:'100',journals:[['304','100',true,'deposit','Parity M30 b54b2c0d27 native deposit']]},
]);
export const range = {start:'2025-06-01',end:'2025-06-30'};
const opening='2025-05-31';
export async function previewSnapshot(api){
  const targets=[];
  for(const c of previewCases){
    const account=(await api(`accounts/${c.id}`)).data;
    assert.equal(account.id,c.id);const a=account.attributes;
    assert.equal(a.name,c.name);assert.equal(a.type,'asset');assert.equal(a.active,true);assert.equal(a.currency_code,c.currency);
    assert.equal(a.currency_decimal_places,2);assert.equal(a.primary_currency_code,'EUR','Expected the recorded primary currency');
    const dated=[];
    for(const [day,expected] of [[opening,'0'],[range.end,c.balance]]){
      const row=(await api(`accounts/${c.id}?date=${day}`)).data;
      assert.equal(row.id,c.id);assert.equal(row.attributes.current_balance_date.slice(0,10),day);assert.equal(row.attributes.currency_code,c.currency);money(row.attributes.current_balance,expected,'Pinned dated balance');
      dated.push({day,amount:row.attributes.current_balance});
    }
    const groups=await all(api,`accounts/${c.id}/transactions?type=all&start=${range.start}&end=${range.end}`);
    assert.deepEqual(groups.map(g=>g.id),[c.group],'Expected the recorded statement group only');
    const detail=(await api(`transactions/${c.group}`)).data;
    const view=groupView(detail);assert.equal(view.id,c.group);
    assert.equal(view.transactions.length,c.journals.length);
    for(const [id,amount,flag,type,description] of c.journals){
      const j=view.transactions.find(j=>j.transaction_journal_id===id);assert.ok(j,'Recorded journal missing');
      assert.equal(j.type,type);assert.equal(j.description,description);assert.equal(j.reconciled,flag);assert.equal(j.source_id,c.source);assert.equal(j.destination_id,c.id);assert.equal(j.currency_code,c.currency);assert.equal(j.date.slice(0,10),'2025-06-15');assert.equal(j.foreign_amount,null);assert.equal(j.foreign_currency_code,null);money(j.amount,amount,'Recorded journal amount');
    }
    // Full transaction detail attributes (including updated_at) plus explicit dated balances.
    // Account summaries without a requested date can have read-driven timestamps.
    targets.push({id:c.id,name:a.name,currency:c.currency,symbol:a.currency_symbol,primary:a.primary_currency_code,dated,detail:detail.attributes,activity:groups.map(groupView)});
  }
  return targets;
}
export function snapshotHash(snapshot){
  const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
  return createHash('sha256').update(JSON.stringify(canonical(snapshot))).digest('hex');
}
// The actual PAT lives only in the parent's guarded api closure. The app gets a
// random relay credential, not the PAT; the relay cannot forward non-GET requests.
export async function startPreviewRelay(api){
  const credential=randomBytes(32).toString('hex');
  const stats={reads:0,blocked:0,errors:0};
  const server=http.createServer(async(req,res)=>{
    const reply=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
    const match=/^\/api\/v1\/([a-z][a-z0-9/?=&_%-]*)$/i.exec(req.url??'');
    if(req.method!=='GET'||req.headers.authorization!==`Bearer ${credential}`||!match||req.headers['transfer-encoding']||(req.headers['content-length']&&req.headers['content-length']!=='0')){stats.blocked++;reply(403,{message:'Read-only test relay refused request.'});return;}
    try{stats.reads++;reply(200,await api(match[1],'GET'));}catch{stats.errors++;reply(502,{message:'Disposable API read failed.'});}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  return {url:`http://127.0.0.1:${server.address().port}`,credential,stats,close:()=>new Promise((resolve,reject)=>{server.close(e=>e?reject(e):resolve());server.closeAllConnections();})};
}
