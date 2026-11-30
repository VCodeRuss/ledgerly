// M1.2: use only newly created, same-currency synthetic accounts on the guarded harness.
import { randomBytes } from 'node:crypto';
import { cents } from './seed.mjs';
const opening = '2025-01-01T12:00:00+08:00';
const date = '2025-01-02T12:00:00+08:00';
const asOf = '2025-01-31';
const fields = ['name','type','currency_code','liability_type','liability_direction','interest','interest_period','opening_balance','opening_balance_date','current_balance','debt_amount','notes','active','include_net_worth'];
const decimal = new Set(['interest','opening_balance','current_balance','debt_amount','amount']);
const blank = v => v === null || v === undefined || v === '';
function same(k,a,b) {
  if (blank(a) || blank(b)) return blank(a) && blank(b);
  if (decimal.has(k)) {
    // Interest can be more precise than two decimal places. Compare exact normalized strings.
    const canonical = v => { const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v)); if (!m) return null; const whole=m[2].replace(/^0+(?=\d)/,''); const fraction=(m[3]??'').replace(/0+$/,''); return (whole==='0'&&!fraction?'':m[1])+whole+(fraction?'.'+fraction:''); };
    return canonical(a)!==null && canonical(a)===canonical(b);
  }
  if (k==='opening_balance_date') return typeof a==='string'&&typeof b==='string'&&a.slice(0,10)===b.slice(0,10);
  return a===b;
}
function safeError(e) { return String(e?.message??'').match(/HTTP \d{3}/)?.[0] ?? 'request or response validation failed'; }
const safeAmount = x => blank(x)?'unavailable':/^-?\d+(?:\.\d+)?$/.test(String(x))?String(x):'invalid';
export async function probeLiabilityContract(api,{log=console.log,nonce=randomBytes(5).toString('hex')}={}) {
  if (!/^[a-f0-9]{10}$/.test(nonce)) throw new Error('Invalid probe identifier');
  const prefix=`Parity M12 ${nonce} `;
  const accounts=new Set(); const journals=new Set(); const results=[];
  function record(label,issues=[]) { results.push({label,issues}); log(`${issues.length?'REVIEW':'PASS'}: ${label}${issues.length?' — '+issues.join('; '):''}`); }
  async function attempt(label,fn) {try{return await fn();}catch(e){record(label,[safeError(e)]);return null;}}
  async function read(id) {
    if (!accounts.has(id)) throw new Error('Unknown probe account');
    const data=(await api(`accounts/${id}?date=${asOf}`))?.data;
    if (String(data?.id)!==id||!data.attributes?.name?.startsWith(prefix)) throw new Error('Unexpected probe account identity');
    return data.attributes;
  }
  async function create(label,body) {
    const payload={name:prefix+label,currency_code:'PHP',active:true,include_net_worth:false,opening_balance:'100.00',opening_balance_date:opening,notes:'Synthetic liability contract',...body};
    const d=(await api('accounts','POST',payload))?.data;
    if(typeof d?.id!=='string'||!/^\d+$/.test(d.id)||accounts.has(d.id))throw new Error('Invalid probe account ID');
    accounts.add(d.id);const a=await read(d.id);
    const keys=['name','currency_code','active','include_net_worth','notes',...(body.type==='liability'?['liability_type','liability_direction','interest','interest_period']:['type'])];
    const issues=keys.filter(k=>!same(k,a[k],payload[k])).map(k=>`not round-tripped: ${k}`);
    if(body.type==='liability'&&!['liability','liabilities',body.liability_type].includes(a.type))issues.push('unexpected returned account type');
    if(body.type==='asset'&&!same('opening_balance',a.opening_balance,payload.opening_balance))issues.push('asset opening amount mismatch');
    record(`Create ${label}`,issues);
    log(`INFO: ${label}: input opening=${payload.opening_balance}; returned opening=${safeAmount(a.opening_balance)}; opening date=${typeof a.opening_balance_date==='string'&&/^\d{4}-\d{2}-\d{2}/.test(a.opening_balance_date)?a.opening_balance_date.slice(0,10):'unavailable'}; balance=${safeAmount(a.current_balance)}; debt_amount=${safeAmount(a.debt_amount)}`);
    return d.id;
  }
  async function update(id,label,changes,allow=[]) {
    const before=await read(id);
    await api(`accounts/${id}`,'PUT',{name:before.name,active:before.active,include_net_worth:before.include_net_worth,...changes});
    const after=await read(id);
    const issues=Object.keys(changes).filter(k=>!same(k,after[k],changes[k])).map(k=>`not round-tripped: ${k}`);
    if(changes.liability_type&&!['liability','liabilities',changes.liability_type].includes(after.type))issues.push('returned account classification unchanged or unexpected');
    for(const k of fields) if(!Object.hasOwn(changes,k)&&!allow.includes(k)&&!same(k,before[k],after[k]))issues.push(`unrelated field changed: ${k}`);
    record(label,issues);return after;
  }
  const liability=(kind,direction,extra={})=>({type:'liability',liability_type:kind,liability_direction:direction,interest:'2.50',interest_period:'yearly',...extra});
  const bank=await attempt('Create synthetic cash account',()=>create('cash',{type:'asset',account_role:'defaultAsset',opening_balance:'1000.00'}));
  const byDirection={};
  for(const direction of ['debit','credit']) for(const kind of ['loan','debt','mortgage']) {
    const id=await attempt(`Create ${kind} ${direction}`,()=>create(`${kind} ${direction}`,liability(kind,direction)));
    if(kind==='loan'&&id)byDirection[direction]=id;
  }
  // Test a zero opening amount separately; use these accounts for actual cash movement.
  const flows={};
  for(const direction of ['debit','credit']) {
    flows[direction]=await attempt(`Create zero-opening ${direction}`,()=>create(`zero ${direction}`,liability('loan',direction,{opening_balance:'0.00'})));
  }
  for(const [direction,id] of Object.entries(byDirection)) {
    await attempt(`Rename ${direction} without losing metadata`,()=>update(id,`Rename ${direction} without losing metadata`,{name:prefix+`renamed ${direction}`}));
    await attempt(`Edit ${direction} interest`,()=>update(id,`Edit ${direction} interest`,{interest:'3.75'}));
    await attempt(`Edit ${direction} interest period`,()=>update(id,`Edit ${direction} interest period`,{interest_period:'monthly'}));
    await attempt(`Edit ${direction} notes`,()=>update(id,`Edit ${direction} notes`,{notes:'Synthetic edited note'}));
    // Changing liability direction is not in the pinned AccountUpdate schema. Do not attempt it.
    await attempt(`Edit ${direction} classification`,()=>update(id,`Edit ${direction} classification`,{liability_type:'debt'},['type']));
  }
  // Probe opening-value update on dedicated accounts only, before ordinary activity.
  for(const direction of ['debit','credit']) {
    const id=await attempt(`Create opening edit ${direction}`,()=>create(`opening edit ${direction}`,liability('loan',direction)));
    if(id) await attempt(`Edit opening ${direction}`,async()=>{
      const a=await update(id,`Edit opening ${direction}`,{opening_balance:'125.00',opening_balance_date:'2025-01-03T12:00:00+08:00'},['current_balance','debt_amount']);
      log(`INFO: opening edit ${direction}: returned opening=${safeAmount(a.opening_balance)}; balance=${safeAmount(a.current_balance)}; debt_amount=${safeAmount(a.debt_amount)}`);
    });
  }
  async function move(label,liabilityId,source,destination,type,amount) {
    const cashBefore=await read(bank), liabilityBefore=await read(liabilityId);
    if(!accounts.has(source)||!accounts.has(destination)||source===destination)throw new Error('Invalid probe movement');
    const transaction={type,date,amount,description:prefix+label,currency_code:'PHP',source_id:source,destination_id:destination};
    const d=(await api('transactions','POST',{transactions:[transaction],apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true}))?.data;
    if(typeof d?.id!=='string'||!/^\d+$/.test(d.id)||journals.has(d.id))throw new Error('Invalid transaction group ID');
    journals.add(d.id);
    const saved=(await api(`transactions/${d.id}`))?.data;
    const t=saved?.attributes?.transactions;
    const issues=[];
    if(String(saved?.id)!==d.id||!Array.isArray(t)||t.length!==1)issues.push('unexpected group response');
    else for(const k of ['type','amount','description','currency_code','source_id','destination_id']) if(!same(k,t[0][k],transaction[k]))issues.push(`not round-tripped: ${k}`);
    const cashAfter=await read(bank),liabilityAfter=await read(liabilityId);
    const expectedCash=cents(amount)*(source===bank?-1n:1n);
    try {if(cents(cashAfter.current_balance)-cents(cashBefore.current_balance)!==expectedCash)issues.push('cash balance delta mismatch');}catch{issues.push('cash balance unavailable');}
    try {if(cents(liabilityAfter.current_balance)-cents(liabilityBefore.current_balance)!==-expectedCash)issues.push('liability balance delta mismatch');}catch{issues.push('liability balance unavailable');}
    if (Array.isArray(t) && t.length===1) log(`INFO: ${label}: requested amount=${safeAmount(amount)}; returned amount=${safeAmount(t[0].amount)}`);
    record(label,issues);
    log(`INFO: ${label}: cash ${safeAmount(cashBefore.current_balance)} -> ${safeAmount(cashAfter.current_balance)}; liability ${safeAmount(liabilityBefore.current_balance)} -> ${safeAmount(liabilityAfter.current_balance)}; debt_amount ${safeAmount(liabilityBefore.debt_amount)} -> ${safeAmount(liabilityAfter.debt_amount)}`);
  }
  if(bank&&flows.debit) {
    await attempt('Borrow from liability (deposit)',()=>move('Borrow from liability (deposit)',flows.debit,flows.debit,bank,'deposit','40.00'));
    await attempt('Repay liability (withdrawal)',()=>move('Repay liability (withdrawal)',flows.debit,bank,flows.debit,'withdrawal','15.00'));
  }
  if(bank&&flows.credit) {
    await attempt('Lend to borrower (withdrawal)',()=>move('Lend to borrower (withdrawal)',flows.credit,bank,flows.credit,'withdrawal','40.00'));
    await attempt('Receive repayment (deposit)',()=>move('Receive repayment (deposit)',flows.credit,flows.credit,bank,'deposit','15.00'));
  }
  const passed=results.filter(x=>!x.issues.length).length;
  log(`M1.2 contract: ${passed}/${results.length} checks passed; ${accounts.size} synthetic accounts and ${journals.size} ordinary transaction groups created.`);
  return {passed,results,created:accounts.size,transactions:journals.size};
}
