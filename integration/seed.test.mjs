import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { cents, money, all, verifyIdentity, seed, check, apiClient } from './seed.mjs';

test('exact cents; reject floats and fractions of a cent',()=>{
  assert.equal(cents('1249.00000000'),124900n);
  assert.equal(cents('-0.01'),-1n);
  assert.throws(()=>cents(0.1)); assert.throws(()=>cents('0.001'));
  assert.throws(()=>money('52.01','52.00','balance'));
});
test('pagination is complete and malformed metadata fails',async()=>{
  const calls=[];
  assert.deepEqual(await all(async p=>{calls.push(p);return {data:[calls.length],meta:{pagination:{total_pages:2}}};},'accounts'),[1,2]);
  assert.deepEqual(calls,['accounts?limit=50&page=1','accounts?limit=50&page=2']);
  await assert.rejects(()=>all(async()=>({data:[]}), 'accounts'));
});
test('identity gate rejects wrong user or version before seeding',async()=>{
  await assert.rejects(()=>verifyIdentity(async p=>p==='about'?{data:{version:'6.7.8'}}:{data:{attributes:{email:'wrong@example.com'}}},'right@example.com'),/Wrong user/);
  await assert.rejects(()=>verifyIdentity(async()=>({data:{version:'6.7.9'}}),'right@example.com'),/Unexpected Firefly version/);
});
test('seed refuses existing records and performs no writes',async()=>{
  const calls=[];
  await assert.rejects(()=>seed(async(p,m)=>{calls.push(m??'GET');return {data:p.startsWith('transactions')?[{}]:[],meta:{pagination:{total_pages:1}}};}),/Expected no transactions/);
  assert.ok(calls.every(m=>m==='GET'));
});
test('synthetic seed builds expected payloads and smoke check catches wrong FX',async()=>{
  const accounts=[],transactions=[],currencies=[{attributes:{code:'USD',decimal_places:2,enabled:false}}];const writes=[];
  const api=async(p,m='GET',body)=>{
    if(m!=='GET')writes.push([p,m,body]);
    const page=data=>({data,meta:{pagination:{total_pages:1}}});
    if(p.startsWith('currencies?'))return page(currencies);
    if(p==='currencies'&&m==='POST'){currencies.push({attributes:body});return {data:currencies.at(-1)};}
    if(p==='currencies/USD/enable'&&m==='POST'){currencies.find(x=>x.attributes.code==='USD').attributes.enabled=true;return null;}
    if(p.startsWith('accounts?'))return page(accounts);
    if(p.startsWith('transactions?'))return page(transactions);
    if(p==='accounts'&&m==='POST'){const id=String(accounts.length+1);accounts.push({id,attributes:body});return {data:{id}};}
    if(p==='transactions'&&m==='POST'){transactions.push({attributes:body});return {data:{id:String(transactions.length)}};}
    if(p.startsWith('accounts/')){const a=accounts.find(x=>x.id===p.split('/')[1].split('?')[0]);return {data:{attributes:{...a.attributes,current_balance:a.attributes.currency_code==='PHP'?'1249.00':'52.00'}}};}
    throw new Error(`Unexpected mock operation: ${p}`);
  };
  await seed(api);assert.equal(accounts.length,4);assert.equal(transactions.length,4);
  assert.equal(writes.filter(x=>x[1]==='POST').length,10);
  assert.deepEqual(writes[0],['currencies','POST',{code:'PHP',name:'Philippine peso',symbol:'\u20b1',decimal_places:2,enabled:true}]);
  assert.deepEqual(writes[1],['currencies/USD/enable','POST',{}]);
  assert.equal(transactions[2].attributes.transactions.length,2);
  assert.ok(transactions.every(t=>t.attributes.apply_rules===false&&t.attributes.fire_webhooks===false));
  await check(api);
  transactions[3].attributes.transactions[0].foreign_amount='3.00';
  await assert.rejects(()=>check(api),/FX foreign amount/);
});


test('currency enable sends JSON object with media type and length on the wire',async(t)=>{
  const calls=[];
  t.mock.method(http,'request',(options,callback)=>{
    const req=new EventEmitter();
    req.setTimeout=()=>req;
    req.end=payload=>{
      calls.push({options,payload});
      const response=new EventEmitter(); response.statusCode=204; response.setEncoding=()=>{};
      callback(response); queueMicrotask(()=>response.emit('end'));
    };
    return req;
  });
  assert.equal(await apiClient('synthetic-token')('currencies/USD/enable','POST',{}),null);
  assert.equal(calls.length,1);
  assert.equal(calls[0].options.hostname,'127.0.0.1');
  assert.equal(calls[0].options.port,18080);
  assert.equal(calls[0].options.method,'POST');
  assert.equal(calls[0].options.path,'/api/v1/currencies/USD/enable');
  assert.equal(calls[0].options.headers['Content-Type'],'application/json');
  assert.equal(calls[0].options.headers['Content-Length'],2);
  assert.equal(calls[0].payload,'{}');
});

test('retry seed refuses any previously created fixture account before writes',async()=>{
  const calls=[];
  await assert.rejects(()=>seed(async(p,m='GET')=>{
    calls.push(m);
    return {data:p.startsWith('accounts?')?[{attributes:{name:'Parity M03 PHP'}}]:[],meta:{pagination:{total_pages:1}}};
  }),/Fixture accounts already exist/);
  assert.ok(calls.every(m=>m==='GET'));
});
