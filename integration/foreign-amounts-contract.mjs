// M2.1 discovery only. Run through harness.mjs after disposable ownership/identity checks.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { all, cents } from './seed.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
const ok=r=>r.status>=200&&r.status<300;
const date='2025-06-15T12:00:00+08:00', asOf='2025-06-30';
const fields=['transaction_journal_id','type','date','order','description','amount','currency_code','currency_id','foreign_amount','foreign_currency_code','foreign_currency_id','source_id','destination_id','category_id','budget_id','bill_id','tags','reconciled','notes','internal_reference','external_id','external_url','interest_date','book_date','process_date','due_date','payment_date','invoice_date'];
const conversion=['primary_currency_code','pc_amount','pc_foreign_amount','source_balance_after','destination_balance_after'];
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row??{},k)).map(k=>[k,row[k]]));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const errors=r=>!ok(r)?Object.keys(r.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)).slice(0,30):[];
export function amountOutcome(row,key,wanted){
  if(!Object.hasOwn(row,key))return 'missing';
  const got=row[key];
  if(wanted===null)return got===null?'cleared':'not cleared';
  if(typeof got!=='string')return 'different value';
  if(key==='amount'||key==='foreign_amount'){
    try{return cents(got)===cents(wanted)?'exact decimal':'different amount';}catch{return 'invalid decimal';}
  }
  return got===wanted?'exact':'different value';
}
export function balanceDelta(before,after){
  assert.equal(before.currency_code,after.currency_code,'Account currency changed');
  const diff=cents(after.current_balance)-cents(before.current_balance), abs=diff<0n?-diff:diff;
  return `${diff<0n?'-':''}${abs/100n}.${String(abs%100n).padStart(2,'0')}`;
}
export function preservationDifferences(before,after,changes,accepted){
  const mutable=new Set(accepted?Object.keys(changes):[]);
  if(mutable.has('foreign_currency_code'))mutable.add('foreign_currency_id');
  if(mutable.has('currency_code'))mutable.add('currency_id');
  return fields.filter(k=>!mutable.has(k)&&(Object.hasOwn(before,k)!==Object.hasOwn(after,k)||!equal(before[k],after[k])));
}
export async function probeForeignAmounts(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);
  const prefix=`Parity M21 ${nonce}`;
  const emit=(label,data)=>log(`${label} ${JSON.stringify(data)}`);
  const knownAccounts=new Set((await all(api,'accounts')).map(r=>r.id));
  const knownGroups=new Set((await all(api,'transactions')).map(r=>r.id));
  const created=new Map();
  const currencies=await all(api,'currencies');
  for(const code of ['PHP','USD']){
    const rows=currencies.filter(r=>r.attributes.code===code);
    assert.equal(rows.length,1,`Missing or duplicate ${code}`);
    assert.equal(rows[0].attributes.enabled,true,`${code} must be enabled in the disposable fixture`);
    assert.equal(rows[0].attributes.decimal_places,2,`Expected two-decimal ${code}`);
  }
  const pref=await raw('preferences/convert_to_primary');
  emit('CONVERSION PREFERENCE',{status:pref.status,value:pref.data?.data?.attributes?.data??null,meaning:'Read only. No conversion preference or rate changes; primary-currency semantics not established.'});
  async function account(label,type,currency,extra={}){
    const name=`${prefix} ${label}`;
    const body={name,type,currency_code:currency,active:true,include_net_worth:false,...(type==='asset'?{account_role:'defaultAsset',opening_balance:'1000.00',opening_balance_date:'2025-06-01T12:00:00+08:00'}:{}),...extra};
    const r=await raw('accounts','POST',body);
    emit('ACCOUNT SETUP',{label,type,currency,status:r.status,validationKeys:errors(r)});
    assert.ok(ok(r),`Synthetic account setup failed: ${label}`);
    const id=r.data?.data?.id;assert.match(id,/^[1-9]\d*$/);assert.ok(!knownAccounts.has(id),'Unexpected existing account ID');knownAccounts.add(id);
    const row=(await api(`accounts/${id}`))?.data;assert.equal(row?.id,id);assert.equal(row.attributes.name,name);
    assert.ok(type==='liability'?['liability','liabilities','loan'].includes(row.attributes.type):row.attributes.type===type);
    if(type==='asset'||type==='liability')assert.equal(row.attributes.currency_code,currency);
    if(type==='liability')assert.equal(row.attributes.liability_direction,extra.liability_direction);
    created.set(id,{name,type,currency});return id;
  }
  async function snapshot(ids){
    const out={};
    for(const id of new Set(ids)){
      const expected=created.get(id);assert.ok(expected,'Account not created by probe');
      const row=(await api(`accounts/${id}?date=${asOf}`))?.data;
      assert.equal(row?.id,id);assert.equal(row.attributes.name,expected.name);
      if(expected.type==='asset'||expected.type==='liability')assert.equal(row.attributes.currency_code,expected.currency);
      // Counterparty accounts are not assumed to have meaningful native balances.
      if(expected.type==='asset'||expected.type==='liability'){
        cents(row.attributes.current_balance);
        out[id]=pick(row.attributes,['currency_code','current_balance','current_balance_date','primary_currency_code','pc_current_balance','liability_direction']);
      }
    }return out;
  }
  function deltas(before,after){return Object.fromEntries(Object.keys(before).map(id=>[id,{currency:before[id].currency_code,change:balanceDelta(before[id],after[id])}]));}
  function expectedCreateDeltas(before,requested,source,dest){
    return Object.fromEntries(Object.entries(before).map(([id,b])=>{
      const sum=requested.reduce((total,s)=>total+cents(s.currency_code===b.currency_code?s.amount:s.foreign_amount),0n);
      assert.ok(id===source||id===dest,'Unrelated account in snapshot');
      const expected=id===source?-sum:sum;
      const abs=expected<0n?-expected:expected;
      return [id,`${expected<0n?'-':''}${abs/100n}.${String(abs%100n).padStart(2,'0')}`];
    }));
  }
  const php=await account('cash PHP','asset','PHP'),usd=await account('cash USD','asset','USD');
  const expense=await account('expense','expense','PHP'),revenue=await account('revenue','revenue','USD');
  const debt=await account('payable USD','liability','USD',{liability_type:'loan',liability_direction:'debit',opening_balance:'100.00',opening_balance_date:'2025-06-01T12:00:00+08:00'});
  const receivable=await account('receivable USD','liability','USD',{liability_type:'loan',liability_direction:'credit',opening_balance:'100.00',opening_balance_date:'2025-06-01T12:00:00+08:00'});
  let incomplete=0, mismatches=0, cases=0;
  const fx=(currency,amount)=>({foreign_currency_code:currency,foreign_amount:amount});
  const checked=['amount','currency_code','foreign_amount','foreign_currency_code','description'];
  function outcomes(row,requested){const result=Object.fromEntries(checked.filter(k=>Object.hasOwn(requested,k)).map(k=>[k,amountOutcome(row,k,requested[k])]));mismatches+=Object.values(result).filter(v=>!['exact','exact decimal','cleared'].includes(v)).length;return result;}
  async function scenario(label,type,source,dest,currency,foreign,options={}){
    cases++;
    const name=`${prefix} ${label}`;
    const count=options.split?2:1;
    const requested=Array.from({length:count},(_,i)=>({type,date,amount:currency==='USD'?(i?'1.00':'2.00'):(i?'56.00':'112.00'),currency_code:currency,description:`${name} split ${i}`,source_id:source,destination_id:dest,notes:`${name} notes ${i}`,internal_reference:`${name} ref ${i}`,...(foreign?fx(foreign,foreign==='PHP'?(i?'56.00':'112.00'):(i?'1.00':'2.00')):{})}));
    const ids=[source,dest];const balances=await snapshot(ids);
    const groupTitle=count>1?{group_title:name}:{};
    const r=await raw('transactions','POST',{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,...groupTitle,transactions:requested});
    const afterCreate=await snapshot(ids);
    const actualDeltas=deltas(balances,afterCreate);
    const expectedDeltas=expectedCreateDeltas(balances,requested,source,dest);
    const balanceMatches=ok(r)?Object.fromEntries(Object.entries(expectedDeltas).map(([id,value])=>[id,cents(actualDeltas[id].change)===cents(value)])):null;
    if(balanceMatches)mismatches+=Object.values(balanceMatches).filter(v=>!v).length;
    emit('CREATE',{label,type,status:r.status,requested:requested.map(s=>pick(s,checked)),before:balances,after:afterCreate,deltas:actualDeltas,expectedDeltas,balanceMatches,validationKeys:errors(r)});
    if(!ok(r)){incomplete++;assert.ok(Object.values(deltas(balances,afterCreate)).every(d=>cents(d.change)===0n),'Rejected creation changed account balance');return false;}
    const id=r.data?.data?.id;assert.match(id,/^[1-9]\d*$/);assert.ok(!knownGroups.has(id),'Unexpected existing transaction ID');knownGroups.add(id);
    let journals;
    async function read(){
      const g=(await api(`transactions/${id}`))?.data;assert.equal(g?.id,id);
      if(count>1)assert.equal(g.attributes.group_title,name);
      const map=byJournal(g.attributes.transactions);assert.equal(map.size,count);
      if(journals)assert.deepEqual([...map.keys()],journals,'Split identities or order changed');else journals=[...map.keys()];
      for(const s of map.values()){assert.equal(s.type,type);assert.equal(s.source_id,source);assert.equal(s.destination_id,dest);assert.ok(s.description.startsWith(name));assert.equal(s.date.slice(0,10),date.slice(0,10));}
      return map;
    }
    let before=await read();
    const targets=requested.map(s=>[...before.values()].find(t=>t.description===s.description));
    assert.ok(targets.every(Boolean));assert.equal(new Set(targets.map(s=>s.transaction_journal_id)).size,count);
    for(let i=0;i<count;i++){const row=targets[i],wanted={...requested[i],...(!foreign?{foreign_amount:null,foreign_currency_code:null}:{})};emit('CREATE READBACK',{label,split:i,returned:pick(row,[...fields,...conversion]),outcomes:outcomes(row,wanted)});}
    if(!options.edit)return true;
    const target=targets[0].transaction_journal_id;
    async function patch(stage,changes){
      const balanceBefore=await snapshot(ids);
      const result=await raw(`transactions/${id}`,'PUT',{apply_rules:false,fire_webhooks:false,...groupTitle,transactions:journals.map(j=>({transaction_journal_id:j,...(j===target?changes:{})}))});
      const after=await read();const balanceAfter=await snapshot(ids);
      for(const [j,row] of before){const changed=preservationDifferences(row,after.get(j),j===target?changes:{},ok(result));if(changed.length){emit('PRESERVATION FAILURE',{label,stage,target:j===target,changed});throw Error('Unexpected change to unrelated transaction fields; stopping');}}
      const outcome=outcomes(after.get(target),changes);
      const delta=deltas(balanceBefore,balanceAfter);
      emit('UPDATE READBACK',{label,stage,status:result.status,requested:changes,returned:pick(after.get(target),[...fields,...conversion]),outcomes:outcome,before:balanceBefore,after:balanceAfter,deltas:delta,preserved:true,validationKeys:errors(result)});
      // For ordinary income/expenses, metadata or foreign-only changes must not move the native asset balance.
      if(!ok(result)||(!Object.hasOwn(changes,'amount')&&type!=='transfer'))assert.ok(Object.values(delta).every(d=>cents(d.change)===0n),'Unexpected native balance movement; stopping');
      if(ok(result)&&Object.hasOwn(changes,'amount')&&type!=='transfer'){
        const native=type==='withdrawal'?source:dest;
        const expected=(cents(changes.amount)-cents(before.get(target).amount))*(type==='withdrawal'?-1n:1n);
        if(cents(delta[native].change)!==expected){mismatches++;emit('BALANCE MISMATCH',{label,stage,account:native});}
      }
      before=after;if(!ok(result))incomplete++;
      return ok(result)&&Object.values(outcome).every(v=>['exact','exact decimal','cleared'].includes(v));
    }
    await patch('unrelated description edit',{description:`${name} renamed`});
    await patch('set or replace foreign pair',fx(currency==='PHP'?'USD':'PHP',currency==='PHP'?'3.00':'168.00'));
    await patch('edit native amount preserving foreign pair',{amount:currency==='USD'?'2.50':'120.00',currency_code:currency});
    const cleared=await patch('clear foreign pair',{foreign_amount:null,foreign_currency_code:null});
    // Do not guess alternative clearing contracts or retry failed writes.
    if(cleared)await patch('restore foreign pair',fx(currency==='PHP'?'USD':'PHP',currency==='PHP'?'2.25':'126.00'));
    return true;
  }
  await scenario('expense PHP USD','withdrawal',php,expense,'PHP','USD',{edit:true});
  await scenario('income USD PHP','deposit',revenue,usd,'USD','PHP',{edit:true});
  await scenario('expense without initial foreign amount','withdrawal',php,expense,'PHP',null,{edit:true});
  await scenario('split expense','withdrawal',php,expense,'PHP','USD',{edit:true,split:true});
  await scenario('split income','deposit',revenue,usd,'USD','PHP',{edit:true,split:true});
  await scenario('expense USD PHP','withdrawal',usd,expense,'USD','PHP',{edit:true});
  await scenario('income PHP USD','deposit',revenue,php,'PHP','USD',{edit:true});
  await scenario('transfer control','transfer',php,usd,'PHP','USD');
  // Asset-anchored hypothesis only. Rejections and actual signs/deltas are evidence, not permission to extend liability writes.
  await scenario('borrow cross currency','deposit',debt,php,'PHP','USD');
  await scenario('repay cross currency','withdrawal',php,debt,'PHP','USD');
  await scenario('lend cross currency','withdrawal',php,receivable,'PHP','USD');
  await scenario('receive cross currency','deposit',receivable,php,'PHP','USD');
  emit('M2.1 observations',{cases,rejectedOperations:incomplete,fieldMismatches:mismatches,meaning:'Read-back observations only; inspect native/foreign orientation, balance deltas, and preservation before enabling writes. No conversion setting changed.'});
  return {cases,incomplete,mismatches};
}
