// M3.0 stage 6: ordinary fresh split fixture, only two sequential verified flag PUTs.
import assert from 'node:assert/strict';
import { assertSplitGeometry, probeNativeSplit, fullSplit } from './reconciliation-native-split.mjs';
import { cents } from './seed.mjs';
const numeric=/^[1-9]\d*$/;
export function splitFlagPayload(row,{journal,sibling,flag,nonce}){
  assert.match(nonce,/^[a-f0-9]{10}$/);assert.match(row.id,numeric);assert.match(journal,numeric);assert.match(sibling,numeric);assert.notEqual(journal,sibling);assert.equal(typeof flag,'boolean');
  const prefix=`Parity M30 ${nonce} `,a=row.attributes,rows=a.transactions;
  assert.equal(a.group_title,`${prefix}native split`);assert.equal(rows.length,2);
  const selected=rows.find(s=>s.transaction_journal_id===journal),other=rows.find(s=>s.transaction_journal_id===sibling);
  assert.ok(selected&&other);assertSplitGeometry([selected,other]);assert.equal(selected.reconciled,!flag);assert.equal(other.reconciled,false);
  assert.equal(new Set(rows.map(s=>s.order)).size,2);
  const keys=['transaction_journal_id','type','date','amount','description','order','currency_id','source_id','destination_id','notes'];
  for(const s of rows){assert.ok(s.description.startsWith(prefix)&&s.notes.startsWith(prefix));assert.equal(s.currency_code,'PHP');assert.match(s.currency_id,numeric);assert.match(s.source_id,numeric);assert.match(s.destination_id,numeric);for(const k of keys)assert.ok(Object.hasOwn(s,k));}
  assert.equal(cents(selected.amount),6000n);
  return {group_title:a.group_title,apply_rules:false,fire_webhooks:false,transactions:[...rows].sort((a,b)=>a.order-b.order).map(s=>({...Object.fromEntries(keys.map(k=>[k,s[k]])),reconciled:s.transaction_journal_id===journal?flag:false}))};
}
// A probe-local gate, not a backend lock or production authorization.
export function createSplitFlagGate({read,submit}){
  let busy=false;
  return async args=>{
    if(busy)return {disposition:'in-flight-blocked'};
    busy=true;
    try{
      const fresh=await read(args.row.id);
      assert.equal(fresh.id,args.row.id);
      try{assert.deepEqual(fullSplit(fresh),fullSplit(args.row));}catch{return {disposition:'stale-preview'};}
      const selected=fresh.attributes.transactions.find(s=>s.transaction_journal_id===args.journal);
      assert.ok(selected);assert.equal(typeof args.flag,'boolean');
      if(selected.reconciled===args.flag)return {disposition:'already-satisfied-no-write'};
      return {disposition:'submitted',result:await submit({...args,row:fresh})};
    }finally{busy=false;}
  };
}
export async function probeRestSplit(api,raw,{nonce,log,guard,claim,safety=false,recovery=false}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);assert.equal(typeof claim,'function');assert.ok(!(safety&&recovery));
  const prefix=`Parity M30 ${nonce} `,accountIds=new Set(),groupIds=new Set();let setup=0,attempts=0,targetId=null;
  const setupOnly=async(path,method='GET',body)=>{
    if(method==='GET'&&body===undefined)return raw(path,'GET');
    assert.equal(method,'POST');assert.ok(setup<5,'Fixture write cap');
    if(path==='accounts')assert.ok(body?.type==='asset'&&body.currency_code==='PHP'&&body.name.startsWith(prefix)&&accountIds.size<3);
    else{assert.equal(path,'transactions');assert.ok(body.group_title.startsWith(prefix)&&body.apply_rules===false&&body.fire_webhooks===false&&body.error_if_duplicate_hash===true&&groupIds.size<2);assertSplitGeometry(body.transactions);assert.ok(body.transactions.every(s=>accountIds.has(s.source_id)&&accountIds.has(s.destination_id)&&s.reconciled===false&&s.description.startsWith(prefix)));}
    setup++;const r=await raw(path,method,body);const id=r.data?.data?.id;
    if(r.status>=200&&r.status<300){assert.match(id,numeric);(path==='accounts'?accountIds:groupIds).add(id);if(path==='transactions'&&body.group_title===prefix+'native split')targetId=id;}
    return r;
  };
  const restFlag=async args=>{
    assert.equal(setup,5);assert.equal(args.row.id,targetId);assert.ok(groupIds.has(targetId));assert.equal(args.flag,attempts===0);assert.ok(attempts<2);assert.ok(args.row.attributes.transactions.every(s=>accountIds.has(s.source_id)&&accountIds.has(s.destination_id)));
    const body=splitFlagPayload(args.row,args),path=`transactions/${targetId}`;
    await claim(args.flag);attempts++;log('REST SPLIT SUBMIT '+JSON.stringify({path,body,attempts}));
    let status=null,response=null;
    try{const r=await raw(path,'PUT',body);status=r.status;
      if(recovery&&args.flag&&status>=200&&status<300){
        log('FLAG RECOVERY DISCARDED '+JSON.stringify({attempts,transportStatus:status,simulation:true,deliveredStatus:null,deliveredResponse:null}));
        return {status:null,response:null,discarded:true};
      }
      const row=r.data?.data;if(row?.id===targetId&&row.attributes?.transactions?.length===2&&row.attributes.transactions.every(s=>[args.journal,args.sibling].includes(s.transaction_journal_id)))response=row;log('REST SPLIT RESPONSE '+JSON.stringify({status,validationKeys:Object.keys(r.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)),response:response?{id:response.id,attributes:response.attributes}:null}));}catch{log('REST SPLIT RESPONSE '+JSON.stringify({status,transportError:true}));}
    return {status,response};
  };
  if(recovery){
    const gate=createSplitFlagGate({read:async id=>{await guard();assert.equal(id,targetId);return (await api(`transactions/${id}`))?.data;},submit:restFlag});
    return probeNativeSplit(api,setupOnly,{nonce,log,guard,recovery:true,restFlag:async args=>{const r=await gate(args);assert.equal(r.disposition,'submitted');return r.result;}});
  }
  if(!safety)return probeNativeSplit(api,setupOnly,{nonce,log,guard,restFlag});
  const read=async id=>{await guard();assert.equal(id,targetId);return (await api(`transactions/${id}`))?.data;};
  const gate=createSplitFlagGate({read,submit:restFlag});
  const emit=(tag,value)=>log(tag+' '+JSON.stringify(value));
  let overlap=false,stale=false;
  const guardedFlag=async args=>{
    if(args.flag){
      const [first,second]=await Promise.all([gate(args),gate(args)]);
      overlap=first.disposition==='submitted'&&second.disposition==='in-flight-blocked'&&attempts===1;
      emit('FLAG SAFETY OVERLAP',{first:first.disposition,second:second.disposition,attempts,passed:overlap});
      assert.ok(overlap,'Overlapping duplicate not blocked');return first.result;
    }
    assert.ok(stale,'Safety checks not confirmed');const r=await gate(args);assert.equal(r.disposition,'submitted');return r.result;
  };
  const afterVerifiedSet=async({preview,verified,journal,sibling})=>{
    const fresh=await read(preview.id);assert.deepEqual(fullSplit(fresh,true),verified);
    const results=[];
    for(const [name,row,flag] of [['old-duplicate',preview,true],['old-conflicting-intent',preview,false],['fresh-duplicate',fresh,true]]){
      const r=await gate({row,journal,sibling,flag,nonce});results.push({name,disposition:r.disposition});
    }
    stale=attempts===1&&results[0].disposition==='stale-preview'&&results[1].disposition==='stale-preview'&&results[2].disposition==='already-satisfied-no-write';
    emit('FLAG SAFETY PREFLIGHT',{results,attempts,passed:stale});assert.ok(stale,'Duplicate or stale check failed');
  };
  const result=await probeNativeSplit(api,setupOnly,{nonce,log,guard,restFlag:guardedFlag,afterVerifiedSet});
  return {...result,safety:overlap&&stale&&result.incomplete===0};
}
