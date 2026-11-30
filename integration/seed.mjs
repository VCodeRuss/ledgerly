import assert from 'node:assert/strict';
import http from 'node:http';

export const VERSION = '6.7.8';
export const PORT = 18080;
export const BASE = `http://localhost:${PORT}`;
const opening = '2025-01-01T12:00:00+08:00';
const date = '2025-01-02T12:00:00+08:00';
const asOf = '2025-01-31';
const prefix = 'Parity M03 ';
const names = { php: prefix+'PHP', usd: prefix+'USD', revenue: prefix+'Income', expense: prefix+'Expense' };
const titles = { income: prefix+'Income entry', expense: prefix+'Expense entry', split: prefix+'Split entry', transfer: prefix+'FX transfer' };

// Use integer cents only for the deterministic 2-decimal fixture assertions.
export function cents(value) {
  assert.equal(typeof value, 'string', 'Money must be a decimal string');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  assert.ok(m, 'Invalid decimal string');
  const fraction = m[3] ?? '';
  assert.ok(!/[1-9]/.test(fraction.slice(2)), 'Unexpected sub-cent precision');
  return (m[1] ? -1n : 1n) * (BigInt(m[2])*100n + BigInt(fraction.slice(0,2).padEnd(2,'0')));
}
export function money(actual, expected, label) {
  assert.equal(cents(actual), cents(expected), label);
}

export function apiClient(token) {
  const agent = new http.Agent({ keepAlive:false });
  return async function api(path, method='GET', body) {
    assert.match(path, /^[a-z][a-z0-9/?=&_%-]*$/i, 'Invalid API path');
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const result = await new Promise((resolve,reject) => {
      const req = http.request({hostname:'127.0.0.1',port:PORT,path:'/api/v1/'+path,method,agent,
        headers:{Accept:'application/json',Authorization:`Bearer ${token}`,...(payload ? {'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)} : {})}}, res => {
        let raw=''; res.setEncoding('utf8');
        res.on('data', chunk=>{ raw+=chunk; if(raw.length>4_000_000) req.destroy(new Error('API response too large')); });
        res.on('end',()=>resolve({status:res.statusCode,raw})); res.on('error',reject);
      });
      req.setTimeout(30000,()=>req.destroy(new Error('API request timed out'))); req.on('error',reject); req.end(payload);
    });
    if (result.status<200 || result.status>=300) throw new Error(`${method} ${path}: HTTP ${result.status}; inspect the disposable Firefly UI locally. No response body or token logged.`);
    if (!result.raw) return null;
    try { return JSON.parse(result.raw); } catch { throw new Error(`${method} ${path}: expected JSON`); }
  };
}
export async function all(api,path) {
  const result=[];
  for(let p=1;p<=100;p++) {
    const res=await api(`${path}${path.includes('?')?'&':'?'}limit=50&page=${p}`);
    assert.ok(Array.isArray(res?.data),'Missing list data');
    const total=res.meta?.pagination?.total_pages;
    assert.ok(Number.isInteger(total)&&total>=0,'Missing pagination metadata');
    result.push(...res.data);
    if(p>=total) return result;
  }
  throw new Error('Unexpectedly large fixture dataset; stopping');
}
export async function verifyIdentity(api,email) {
  const about=await api('about'); assert.equal(about?.data?.version,VERSION,'Unexpected Firefly version');
  const user=await api('about/user');
  // Never print the returned email if the wrong token was pasted.
  assert.ok(user?.data?.attributes?.email===email,'Wrong user: only the generated disposable account is accepted');
  console.log('PASS: Firefly 6.7.8 and disposable user identity');
}
async function idsByName(api) {
  const rows=await all(api,'accounts'); const ids={};
  for(const [key,name] of Object.entries(names)) {
    const matches=rows.filter(x=>x.attributes.name===name);
    assert.equal(matches.length,1,`Expected one fixture account: ${name}`);
    ids[key]=matches[0].id;
  } return ids;
}
export async function seed(api) {
  const accounts=await all(api,'accounts'); const existing=await all(api,'transactions');
  assert.ok(!accounts.some(x=>x.attributes.name.startsWith(prefix)), 'Fixture accounts already exist; do not reseed.');
  // Onboarding may make empty accounts. No existing journal entries are accepted.
  assert.equal(existing.length,0,'Expected no transactions. Skip onboarding balances or recreate the disposable project.');
  // Fresh installations may not have every fixture currency defined.
  // Use the paginated catalogue, as Ledgerly's currency settings do.
  for(const definition of [
    {code:'PHP',name:'Philippine peso',symbol:'\u20b1',decimal_places:2},
    {code:'USD',name:'US dollar',symbol:'$',decimal_places:2},
  ]) {
    const {code}=definition;
    const find=async()=>{
      const matches=(await all(api,'currencies')).filter(x=>x.attributes.code===code);
      assert.ok(matches.length<=1,`Duplicate currency: ${code}`);
      return matches[0]?.attributes;
    };
    let currency=await find();
    if(!currency){
      await api('currencies','POST',{...definition,enabled:true});
      currency=await find();
    }
    assert.ok(currency,`Missing ${code} after currency setup`);
    assert.equal(currency.decimal_places,2,`Unexpected ${code} precision`);
    // Firefly 6.7.8 requires a JSON media type and empty object even for this action.
    // Match Ledgerly's existing forward() implementation.
    if(!currency.enabled) await api(`currencies/${code}/enable`,'POST',{});
    assert.equal((await find())?.enabled,true,`Enable ${code}`);
    console.log(`PASS: ${code} fixture currency available and enabled`);
  }
  const create=async (body)=>(await api('accounts','POST',body)).data.id;
  const ids={};
  ids.php=await create({name:names.php,type:'asset',account_role:'defaultAsset',currency_code:'PHP',opening_balance:'1000.00',opening_balance_date:opening,active:true,include_net_worth:true});
  ids.usd=await create({name:names.usd,type:'asset',account_role:'savingAsset',currency_code:'USD',opening_balance:'50.00',opening_balance_date:opening,active:true,include_net_worth:true});
  ids.revenue=await create({name:names.revenue,type:'revenue',active:true});
  ids.expense=await create({name:names.expense,type:'expense',active:true});
  const part=(type,amount,description,source_id,destination_id,extra={})=>({type,amount,description,source_id,destination_id,date,currency_code:'PHP',...extra});
  const post=async (transactions,group_title)=>api('transactions','POST',{transactions,apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,...(group_title?{group_title}:{})});
  await post([part('deposit','500.00',titles.income,ids.revenue,ids.php)]);
  await post([part('withdrawal','125.25',titles.expense,ids.php,ids.expense)]);
  await post([part('withdrawal','10.00',titles.split+' A',ids.php,ids.expense),part('withdrawal','15.75',titles.split+' B',ids.php,ids.expense)],titles.split);
  await post([part('transfer','100.00',titles.transfer,ids.php,ids.usd,{foreign_currency_code:'USD',foreign_amount:'2.00'})]);
  console.log('PASS: Synthetic seed requests accepted (4 accounts, 4 ordinary transaction groups; plus opening balances)');
}
export async function check(api) {
  const ids=await idsByName(api);
  for(const [key,code,expected] of [['php','PHP','1249.00'],['usd','USD','52.00']]) {
    const a=(await api(`accounts/${ids[key]}?date=${asOf}`)).data.attributes;
    assert.equal(a.currency_code,code); money(a.current_balance,expected,`${code} closing balance`);
    console.log(`PASS: ${code} balance ${expected} as of ${asOf}`);
  }
  const groups=await all(api,'transactions');
  function single(title,type,amount) {
    const found=groups.flatMap(g=>g.attributes.transactions).filter(t=>t.description===title);
    assert.equal(found.length,1,`Expected one entry for ${title}`);
    const t=found[0]; assert.equal(t.type,type); assert.equal(t.currency_code,'PHP'); money(t.amount,amount,title); return t;
  }
  single(titles.income,'deposit','500.00'); single(titles.expense,'withdrawal','125.25');
  const split=groups.filter(g=>g.attributes.group_title===titles.split);
  assert.equal(split.length,1,'Split group'); assert.equal(split[0].attributes.transactions.length,2,'Split count');
  single(titles.split+' A','withdrawal','10.00'); single(titles.split+' B','withdrawal','15.75');
  const t=single(titles.transfer,'transfer','100.00'); assert.equal(t.foreign_currency_code,'USD'); money(t.foreign_amount,'2.00','FX foreign amount');
  assert.equal(String(t.source_id),String(ids.php)); assert.equal(String(t.destination_id),String(ids.usd));
  console.log('PASS: Income, expense, split and cross-currency transfer round trips');
}
