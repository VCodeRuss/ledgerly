// M1.4 disposable-only probe. No writes to pre-existing accounts.
import {randomBytes} from 'node:crypto';
import {all,money} from './seed.mjs';
const date='2025-01-02T12:00:00+08:00';
const preserved=['name','type','currency_code','account_role','include_net_worth','notes','opening_balance','opening_balance_date','current_balance','liability_direction','liability_type','interest','interest_period','debt_amount'];
const equivalent=(key,a,b)=>{
  if(a==null&&b==null)return true;
  if(['opening_balance','current_balance','debt_amount'].includes(key)&&typeof a==='string'&&typeof b==='string'){
    try{money(a,b,key);return true;}catch{return false;}
  }
  return a===b;
};
const safeError=e=>String(e?.message??'').match(/HTTP \d{3}/)?.[0]??'request or response validation failed';
export async function probeStatusOrder(api,{nonce=randomBytes(5).toString('hex'),log=console.log}={}){
  if(!/^[a-f0-9]{10}$/.test(nonce))throw Error('Invalid probe identifier');
  const prefix=`Parity M14 ${nonce} `, results=[], ids=new Map();
  const record=(label,issues=[])=>{results.push({label,issues});log(`${issues.length?'REVIEW':'PASS'}: ${label}${issues.length?' — '+issues.join('; '):''}`);};
  const attempt=async(label,work)=>{try{await work();}catch(e){record(label,[safeError(e)]);}};
  const rows=()=>all(api,'accounts?type=all');
  const initial=await rows();
  const initialIds=new Set(initial.map(a=>String(a.id)));
  const initialOrder=new Map(initial.map(a=>[String(a.id),a.attributes.order]));
  const read=async id=>{
    if(![...ids.values()].includes(id)||initialIds.has(id))throw Error('Unknown probe ID');
    const a=(await api(`accounts/${id}`))?.data;
    if(a?.id!==id||!a.attributes?.name?.startsWith(prefix))throw Error('Unexpected probe identity');
    return a.attributes;
  };
  const create=async(label,body)=>{
    const a=(await api('accounts','POST',{name:prefix+label,active:true,include_net_worth:false,notes:'Synthetic M1.4 note',...body}))?.data;
    if(typeof a?.id!=='string'||!/^\d+$/.test(a.id)||initialIds.has(a.id)||[...ids.values()].includes(a.id))throw Error('Invalid probe ID');
    ids.set(label,a.id);const actual=await read(a.id);
    record(`Create ${label}`,actual.active===true?[]:['active not true']);
    log(`INFO: ${label} returned order=${Number.isInteger(actual.order)?actual.order:'unavailable'}`);
  };
  const asset={type:'asset',account_role:'defaultAsset',currency_code:'PHP',opening_balance:'100.00',opening_balance_date:date};
  for(const [label,body] of [['asset A',{...asset,order:7}],['asset B',{...asset,order:8}],['expense',{type:'expense'}],['revenue',{type:'revenue'}],['liability',{type:'liability',liability_type:'debt',liability_direction:'debit',currency_code:'PHP',interest:'0',interest_period:'monthly',opening_balance:'25.00',opening_balance_date:date}]])await attempt(`Create ${label}`,()=>create(label,body));
  const update=async(id,changes)=>{
    const before=await read(id);
    await api(`accounts/${id}`,'PUT',{name:before.name,active:before.active,include_net_worth:before.include_net_worth,...changes});
    const after=await read(id);
    return {before,after,issues:preserved.filter(k=>!equivalent(k,before[k],after[k])).map(k=>`unrelated field changed: ${k}`)};
  };
  for(const [label,id] of ids){
    for(const active of [false,true])await attempt(`${active?'Restore':'Archive'} ${label}`,async()=>{
      const {before,after,issues}=await update(id,{active});
      if(after.active!==active)issues.push('active did not round-trip');
      if(before.order!==after.order)log(`INFO: ${label} status change order ${Number.isInteger(before.order)?before.order:'unavailable'} -> ${Number.isInteger(after.order)?after.order:'unavailable'}`);
      const [unfiltered,matched,opposite]=await Promise.all([rows(),all(api,`accounts?type=all&active=${active}`),all(api,`accounts?type=all&active=${!active}`)]);
      if(!unfiltered.some(a=>a.id===id))issues.push('missing from unfiltered list');
      if(!matched.some(a=>a.id===id))issues.push('missing from matching status filter');
      if(opposite.some(a=>a.id===id))issues.push('present in opposite status filter');
      record(`${active?'Restore':'Archive'} ${label}`,issues);
    });
  }
  // Probe native single-account order edits only; never renumber unrelated accounts.
  for(const [label,target] of [['asset A',0],['asset B',1],['asset A',77]]){
    const id=ids.get(label);if(!id)continue;
    await attempt(`Set ${label} order ${target}`,async()=>{
      const {before,after,issues}=await update(id,{order:target});
      if(after.order!==target)issues.push('requested order did not round-trip');
      if(after.active!==before.active)issues.push('unrelated active status changed');
      log(`INFO: ${label} order requested=${target}, before=${Number.isInteger(before.order)?before.order:'unavailable'}, after=${Number.isInteger(after.order)?after.order:'unavailable'}`);
      const found=(await rows()).find(a=>a.id===id);
      if(!found||found.attributes.order!==after.order)issues.push('list order differs from detail');
      record(`Set ${label} order ${target}`,issues);
    });
  }
  const final=await rows();
  const changed=final.filter(a=>initialOrder.has(a.id)&&initialOrder.get(a.id)!==a.attributes.order).length;
  record('Pre-existing account order preservation',changed?[`${changed} pre-existing account order values changed by Firefly`]:[]);
  log(`INFO: Created ${ids.size} synthetic accounts; no delete or writes to pre-existing IDs.`);
  const passed=results.filter(r=>!r.issues.length).length;
  log(`M1.4 contract: ${passed}/${results.length} passed; ${results.length-passed} need review.`);
  return {results,passed,created:ids.size};
}
