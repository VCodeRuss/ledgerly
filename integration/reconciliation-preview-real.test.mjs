import test from 'node:test';
import assert from 'node:assert/strict';
import {previewCases,previewSnapshot,snapshotHash,startPreviewRelay,range} from './reconciliation-preview-real.mjs';
function mock(transform=x=>x){
  return async(path,method='GET')=>{
    assert.equal(method,'GET');const u=new URL('http://fixture/'+path),parts=u.pathname.split('/');
    const c=previewCases.find(c=>c.id===parts[2]||c.group===parts[2]);assert.ok(c);
    const detail={id:c.group,attributes:{group_title:null,updated_at:'stable',transactions:c.journals.map(([id,amount,reconciled,type,description])=>({transaction_journal_id:id,amount,reconciled,type,description,date:'2025-06-15T12:00:00+08:00',currency_code:c.currency,source_id:c.source,destination_id:c.id,foreign_amount:null,foreign_currency_code:null}))}};
    const day=u.searchParams.get('date');
    const a={id:c.id,attributes:{name:c.name,type:'asset',active:true,currency_code:c.currency,currency_symbol:c.currency,currency_decimal_places:2,primary_currency_code:'EUR',current_balance:day===range.end?c.balance:'0',current_balance_date:day}};
    const result=parts[1]==='transactions'?{data:detail}:parts[3]==='transactions'?{data:[detail],meta:{pagination:{total_pages:1}}}:{data:a};
    return transform(result,path);
  };
}
test('recorded fixture checks and before/after digest',async()=>{const a=await previewSnapshot(mock()),b=await previewSnapshot(mock());assert.deepEqual(a,b);assert.equal(a.length,3);assert.equal(snapshotHash(a),snapshotHash(b));assert.equal(snapshotHash({b:2,a:1}),snapshotHash({a:1,b:2}));});
test('unexpected primary currency refuses fixture',async()=>{await assert.rejects(previewSnapshot(mock((r,p)=>{if(p==='accounts/409')r.data.attributes.primary_currency_code='PHP';return r;})),/primary currency/);});
test('unexpected dated balance refuses fixture',async()=>{await assert.rejects(previewSnapshot(mock((r,p)=>{if(p==='accounts/409?date=2025-05-31')r.data.attributes.current_balance='1';return r;})),/Pinned dated balance/);});
test('unexpected journal flag refuses fixture',async()=>{await assert.rejects(previewSnapshot(mock((r,p)=>{if(p==='transactions/311')r.data.attributes.transactions[0].reconciled=true;return r;})),/true !== false/);});
test('unexpected group refuses fixture',async()=>{await assert.rejects(previewSnapshot(mock((r,p)=>{if(p.startsWith('accounts/409/transactions'))r.data.push({...r.data[0],id:'999'});return r;})),/recorded statement group/);});
test('metadata mutation changes digest',async()=>{const a=await previewSnapshot(mock()),b=await previewSnapshot(mock((r,p)=>{if(p==='transactions/311')r.data.attributes.updated_at='different';return r;}));assert.notEqual(snapshotHash(a),snapshotHash(b));});
test('relay accepts authenticated GET and refuses writes and invalid paths before calling API',async()=>{
 const calls=[];const relay=await startPreviewRelay(async(...args)=>{calls.push(args);return {data:{ok:true}};});
 try{const headers={authorization:`Bearer ${relay.credential}`};const url=relay.url+'/api/v1/accounts/409?date=2025-05-31';assert.equal((await fetch(url,{headers})).status,200);
 for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal((await fetch(url,{method,headers})).status,403);
 assert.equal((await fetch(url)).status,403);assert.equal((await fetch(relay.url+'/accounts/409',{headers})).status,403);
 assert.deepEqual(calls,[['accounts/409?date=2025-05-31','GET']]);assert.deepEqual(relay.stats,{reads:1,blocked:7,errors:0});
 }finally{await relay.close();}
});
test('relay errors do not expose upstream secrets',async()=>{const relay=await startPreviewRelay(async()=>{throw Error('private-token');});try{const r=await fetch(relay.url+'/api/v1/about',{headers:{authorization:`Bearer ${relay.credential}`}});assert.equal(r.status,502);assert.ok(!(await r.text()).includes('private-token'));assert.equal(relay.stats.errors,1);}finally{await relay.close();}});
