import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browserEnvironment,verifyBrowserFixture,verifyCounterpartyFixture,browserFixtureAnchors,matchesBrowserFixture} from './browser-accounts.mjs';

test('browser runner overrides inherited personal settings and keeps the token out of build/browser env',()=>{
  const env=browserEnvironment({FIREFLY_URL:'http://localhost:8082',FIREFLY_TOKEN:'fake-personal-secret',FIREFLY_PUBLIC_URL:'http://localhost:8082',DEMO:'1',LEDGERLY_ORIGIN:'http://localhost:3010',LEDGERLY_SESSION_SECRET:'old-secret',PARITY_BROWSER_EMAIL:'not-test',NODE_OPTIONS:'bad',PWDEBUG:'1',Path:'C:\\Windows',npm_execpath:'fake-npm'},'http://127.0.0.1:49152');
  assert.equal(env.FIREFLY_URL,'http://127.0.0.1:18080');assert.equal(env.FIREFLY_TOKEN,'');assert.equal(env.DEMO,'0');assert.equal(env.LEDGERLY_ORIGIN,'http://127.0.0.1:49152');assert.match(env.LEDGERLY_SESSION_SECRET,/^[a-f0-9]{64}$/);assert.equal(env.PARITY_BROWSER_EMAIL,undefined);assert.equal(env.NODE_OPTIONS,undefined);assert.equal(env.PWDEBUG,undefined);assert.equal(env.Path,'C:\\Windows');assert.equal(env.npm_execpath,'fake-npm');
});
function engine(duplicate=false, inventoryChange=()=>{}){
  const prefix='Parity browser abcdef012345 ';const names=['asset renamed','debit cash','debit liability','credit cash','credit liability'];const vals=['1000','1075','-75','925','75'];
  names.push('status asset','status expense','status revenue','status liability','order asset A','order asset B','order liability A','order liability B','historical liability');
  const accounts=names.map((name,i)=>({id:String(i+1),attributes:{name:prefix+name,currency_code:'PHP',include_net_worth:false,current_balance:vals[i],debt_amount:'75'}}));
  inventoryChange(accounts);
  const transactions=[['debit',1,'deposit','3','2','100'],['debit',2,'withdrawal','2','3','25'],['credit',1,'withdrawal','4','5','100'],['credit',2,'deposit','5','4','25']].map(([d,n,type,source_id,destination_id,amount])=>({description:`${prefix}${d} movement ${n}`,type,source_id,destination_id,amount,currency_code:'PHP'}));
  if(duplicate)transactions.push({...transactions[0]});
  return async path=>path.startsWith('accounts?')?{data:accounts,meta:{pagination:{total_pages:1}}}:path.startsWith('transactions?')?{data:[{attributes:{transactions}}],meta:{pagination:{total_pages:1}}}:{data:accounts.find(a=>path.startsWith(`accounts/${a.id}?`))};
}
test('independent engine read-back verifies exact balances and unique amounts',async()=>{await verifyBrowserFixture(engine(),'abcdef012345');});
test('missing browser account fails final engine verification',async()=>{await assert.rejects(verifyBrowserFixture(engine(false,a=>a.pop()),'abcdef012345'),/exactly fourteen/);});
test('unexpected browser account fails even with correct total',async()=>{await assert.rejects(verifyBrowserFixture(engine(false,a=>{a[13].attributes.name=a[13].attributes.name.replace('historical liability','unexpected');}),'abcdef012345'),/Unexpected, missing or duplicate/);});
test('duplicate account name fails even with correct total',async()=>{await assert.rejects(verifyBrowserFixture(engine(false,a=>{a[13].attributes.name=a[12].attributes.name;}),'abcdef012345'),/Unexpected, missing or duplicate/);});
test('duplicate browser movement fails final engine verification',async()=>{await assert.rejects(verifyBrowserFixture(engine(true),'abcdef012345'),/exactly four/);});

function counterpartyEngine(duplicate=false){
  const prefix='Parity counterparties abcdef012345 ';
  const accounts=['cash','expense renamed','revenue renamed'].map((name,i)=>({id:String(i+1),attributes:{name:prefix+name,type:['asset','expense','revenue'][i],notes:i?'Updated counterparty note':null,current_balance:'1000'}}));
  const transactions=[];
  for(const [type,id] of [['expense','2'],['revenue','3']])for(const [suffix,date,amount] of [['early','2025-01-02','12.34'],['late','2025-01-03','23.45']])transactions.push({description:prefix+type+' '+suffix,type:type==='expense'?'withdrawal':'deposit',source_id:type==='expense'?'1':id,destination_id:type==='expense'?id:'1',date,amount,currency_code:'PHP'});
  if(duplicate)transactions.push({...transactions[0]});
  return async path=>path.startsWith('accounts?')?{data:accounts,meta:{pagination:{total_pages:1}}}:path.startsWith('transactions?')?{data:[{attributes:{transactions}}],meta:{pagination:{total_pages:1}}}:{data:accounts.find(a=>path.startsWith(`accounts/${a.id}?`))};
}
test('counterparty read-back verifies metadata, dates, ids, amounts and preserved cash',async()=>{await verifyCounterpartyFixture(counterpartyEngine(),'abcdef012345');});
test('counterparty read-back rejects duplicate entries',async()=>{await assert.rejects(verifyCounterpartyFixture(counterpartyEngine(true),'abcdef012345'),/four unique/);});


test('browser readiness pins both disposable fixture accounts and rejects mismatches',async()=>{
  const rows=[{id:'1',attributes:{name:'Parity M03 PHP'}},{id:'2',attributes:{name:'Parity M03 USD'}}];
  const api=async()=>({data:rows,meta:{pagination:{total_pages:1}}});
  const anchors=await browserFixtureAnchors(api);
  assert.deepEqual(anchors,[{id:'1',name:'Parity M03 PHP',currency:'PHP',balance:'1249.00'},{id:'2',name:'Parity M03 USD',currency:'USD',balance:'52.00'}]);
  const a={id:'1',attributes:{name:'Parity M03 PHP',type:'asset',currency_code:'PHP',current_balance:'1249.000000',current_balance_date:'2025-01-31T23:59:59+08:00'}};
  assert.equal(matchesBrowserFixture(a,anchors[0]),true);
  assert.equal(matchesBrowserFixture(a,anchors[1]),false);
  for(const [key,value] of Object.entries({name:'wrong',type:'liabilities',currency_code:'USD',current_balance:'1248.99',current_balance_date:'2025-02-01T23:59:59+08:00'}))assert.equal(matchesBrowserFixture({...a,attributes:{...a.attributes,[key]:value}},anchors[0]),false);
  assert.equal(matchesBrowserFixture(null,anchors[0]),false);
  rows.push(rows[0]);await assert.rejects(browserFixtureAnchors(api),/Expected one disposable browser anchor account/);
});
