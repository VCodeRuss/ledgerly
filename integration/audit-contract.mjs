// Step 2 evidence only. Invoked by the existing disposable harness after identity/ownership validation.
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { all, PORT } from './seed.mjs';

// Raw direct API responses; no redirects, headers, tokens, traces or arbitrary URLs in output.
export function rawAuditClient(token,{allowLinkDeletion=false}={}) {
  return async (path,method='GET',body)=>{
    assert.match(path,/^[a-z][a-z0-9/?=&_%+.-]*$/i);
    assert.ok(!path.includes('..'));
    assert.ok(['GET','POST','PUT'].includes(method)||(allowLinkDeletion&&method==='DELETE'&&/^transaction-links\/[1-9]\d*$/.test(path)&&body===undefined));
    const payload=body===undefined?undefined:JSON.stringify(body);
    return new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port:PORT,path:'/api/v1/'+path,method,agent:false,headers:{Accept:'application/json',Authorization:`Bearer ${token}`,...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{
        let raw='';res.setEncoding('utf8');res.on('data',chunk=>{raw+=chunk;if(raw.length>4_000_000)req.destroy(new Error('Response too large'));});
        res.on('error',reject);res.on('end',()=>{let data=null;try{data=JSON.parse(raw);}catch{/* non-JSON error */}resolve({status:res.statusCode,data});});
      });req.setTimeout(30000,()=>req.destroy(new Error('Request timed out')));req.on('error',reject);req.end(payload);
    });
  };
}
const ok=r=>r.status>=200&&r.status<300;
export function nextDay(s){const d=new Date(`${s}T00:00:00Z`);assert.equal(d.toISOString().slice(0,10),s);d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);}
// Candidate only: calendar date in the selected reporting timezone, not browser timezone or UTC slicing.
export function reportDay(s,timeZone){const d=new Date(s);assert.ok(Number.isFinite(d.getTime()));const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}`;}
export async function collectFiltered(fetchPage,start,end,timeZone){
  const rows=[];let total=null;const ids=new Set();
  for(let page=1;page<=100;page++){
    const p=await fetchPage(page);const meta=p?.meta?.pagination;
    assert.ok(Array.isArray(p?.data)&&Number.isInteger(meta?.total_pages)&&Number.isInteger(meta?.total)&&meta.current_page===page);
    if(total===null)total=meta.total;assert.equal(meta.total,total,'Pagination total changed');
    for(const g of p.data){assert.ok(!ids.has(g.id),'Duplicate group');ids.add(g.id);assert.ok(Array.isArray(g.attributes?.transactions));rows.push(...g.attributes.transactions);}
    if(page>=meta.total_pages){assert.equal(ids.size,total,'Incomplete pagination');return rows.filter(t=>{const d=reportDay(t.date,timeZone);return d>=start&&d<=end;});}
  }throw new Error('Pagination limit reached');
}
const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(o??{},k)).map(k=>[k,o[k]]));
const accountFields=['name','type','active','order','account_role','credit_card_type','currency_code','opening_balance','opening_balance_date','virtual_balance','current_balance','current_balance_date','pc_current_balance','primary_currency_code','debt_amount','include_net_worth','liability_type','liability_direction','interest','interest_period','notes'];
const txFields=['transaction_journal_id','type','date','amount','currency_code','foreign_amount','foreign_currency_code','source_id','destination_id','description','notes'];
const groups=x=>(x??[]).map(g=>({id:g.id,transactions:(g.attributes?.transactions??[]).map(t=>pick(t,txFields))}));
const summary=x=>Object.fromEntries(Object.entries(x??{}).filter(([k])=>/^(net-worth|earned|spent|balance)-in-/.test(k)).map(([k,v])=>[k,pick(v,['monetary_value','currency_code','value_parsed'])]));
export function relativeOrder(before,after,excluded){
  const pool=rows=>rows.filter(a=>!excluded.has(a.id)&&a.attributes.active===true&&Number.isInteger(a.attributes.order));
  const group=t=>['asset','cash'].includes(t)?'asset':['liability','liabilities','loan','debt','mortgage'].includes(t)?'liability':null;
  return ['asset','liability'].map(kind=>{
    const rows=xs=>pool(xs).filter(a=>group(a.attributes.type)===kind).sort((a,b)=>a.attributes.order-b.attributes.order||a.id.localeCompare(b.id));
    const a=rows(before),b=rows(after),ids=xs=>xs.map(x=>x.id),ties=xs=>new Set(xs.map(x=>x.attributes.order)).size!==xs.length;
    return {kind,before:a.map(x=>[x.id,x.attributes.order]),after:b.map(x=>[x.id,x.attributes.order]),ties:ties(a)||ties(b),sameSequence:JSON.stringify(ids(a))===JSON.stringify(ids(b))};
  });
}
export async function probeAudit(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log,redact=s=>s,sections=null}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);assert.ok(sections===null||(Array.isArray(sections)&&sections.length>0&&sections.every(x=>['I3','I4','I7'].includes(x))),'Unsupported targeted audit sections');const prefix=`Parity audit ${nonce} `;
  const initial=await all(api,'accounts');const existing=new Set(initial.map(a=>a.id));const created=new Set();let incomplete=0;
  const safe=(x)=>redact(JSON.stringify(x)).replace(/Bearer\s+[^\s"\\]+/gi,'[redacted]').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,'[email redacted]');
  const emit=(label,value)=>log(`${label} ${safe(value)}`);
  // Preserve upstream message/errors exactly except secret redaction; never print exception traces/headers.
  const excerpt=r=>({status:r.status,...(!ok(r)?{error:pick(r.data,['message','errors','exception']),nonJson:r.data===null}: {})});
  async function step(label,fn){if(sections&&!sections.includes(label.split(' ')[0]))return;try{await fn();log(`DONE ${label} (observations, not an acceptance pass)`);}catch(e){incomplete++;log(`INCOMPLETE ${label}: ${redact(String(e?.message??'failed')).slice(0,300)}`);}}
  async function resource(path,body){const r=await raw(path,'POST',body);if(!ok(r)){emit(`SETUP ${path}`,excerpt(r));throw Error(`Setup ${path} HTTP ${r.status}`);}const id=r.data?.data?.id;assert.match(id,/^\d+$/);return id;}
  async function account(label,body){const id=await resource('accounts',{name:prefix+label,currency_code:'PHP',active:true,include_net_worth:false,...body});assert.ok(!existing.has(id)&&!created.has(id));created.add(id);return id;}
  async function read(id,date){assert.ok(created.has(id));const d=(await api(`accounts/${id}${date?'?date='+date:''}`)).data;assert.equal(d.id,id);assert.ok(d.attributes.name.startsWith(prefix));return d.attributes;}
  async function update(id,changes){const a=await read(id);return raw(`accounts/${id}`,'PUT',{name:a.name,active:a.active,include_net_worth:a.include_net_worth,...changes});}
  const asset=(extra={})=>({type:'asset',account_role:'defaultAsset',...extra});
  const liability=(direction,extra={})=>({type:'liability',liability_type:'loan',liability_direction:direction,interest:'2.50',interest_period:'yearly',...extra});
  const opening='2025-02-01T12:00:00+08:00';
  async function move(label,type,source,destination,amount,date){assert.ok(created.has(source)&&created.has(destination)&&source!==destination);const id=await resource('transactions',{transactions:[{type,amount,date,description:prefix+label,source_id:source,destination_id:destination,currency_code:'PHP'}],apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true});const g=(await api(`transactions/${id}`)).data;emit('TRANSACTION',groups([g]));return id;}
  let cash,revenue;
  await step('I1 date endpoint matrix and paginated calendar evidence',async()=>{
    cash=await account('dates cash',asset({opening_balance:'1000.00',opening_balance_date:opening}));await account('dates expense',{type:'expense'});revenue=await account('dates revenue',{type:'revenue'});
    // Controlled dates include month/year rollover and a non-Manila offset crossing the reporting-day boundary.
    for(const [label,stamp,amount] of [['prev','2025-02-27T23:59:00+08:00','1'],['month late','2025-02-28T23:50:00+08:00','2'],['offset crosses','2025-02-28T23:50:00-05:00','4'],['next','2025-03-01T23:50:00+08:00','8'],['year late','2025-12-31T23:50:00+08:00','16'],['new year','2026-01-01T00:10:00+08:00','32']])await move(label,'deposit',revenue,cash,amount,stamp);
    let budget,rule;
    await step('I1 budget setup',async()=>{budget=await resource('budgets',{name:prefix+'budget',active:true,fire_webhooks:false});await resource(`budgets/${budget}/limits`,{budget_id:budget,currency_code:'PHP',start:'2025-02-01',end:'2025-03-01',amount:'100',fire_webhooks:false});});
    await step('I1 bill setup',async()=>{await resource('bills',{name:prefix+'bill',currency_code:'PHP',amount_min:'1',amount_max:'2',date:'2025-02-01',repeat_freq:'monthly',skip:0,active:true});});
    await step('I1 rule setup',async()=>{const rg=await resource('rule-groups',{title:prefix+'group',active:true});rule=await resource('rules',{title:prefix+'rule',rule_group_id:rg,trigger:'manual-activation',active:true,strict:true,stop_processing:true,triggers:[{type:'description_is',value:prefix+'month late',active:true,prohibited:false,stop_processing:false,order:1}],actions:[{type:'set_notes',value:prefix+'rule probe',active:true,stop_processing:false,order:1}]});});
    const routes=['accounts/'+cash+'/transactions','transactions','summary/basic','insight/expense/category','insight/expense/no-category','insight/income/total','insight/expense/total','budgets','bills',...(budget?[`budgets/${budget}/limits`]:[]),...(rule?[`rules/${rule}/test`]:[])];
    for(const path of routes){for(const end of ['2025-02-28','2025-03-01']){await step(`I1 GET ${path} ${end}`,async()=>{const r=await raw(`${path}?start=2025-02-28&end=${end}`);emit('I1 RANGE',{method:'GET',path,start:'2025-02-28',end,...excerpt(r)});});}}
    if(!budget)log('NOT RUN I1 budgets/{id}/limits');if(!rule)log('NOT RUN I1 rule preview and trigger');
    // A rule with exact synthetic description, restricted account and no delete/action on financial fields.
    if(rule){const saved=(await api(`rules/${rule}`)).data;assert.equal(saved.id,rule);assert.equal(saved.attributes.title,prefix+'rule');assert.equal(saved.attributes.triggers?.length,1);assert.equal(saved.attributes.triggers[0].type,'description_is');assert.equal(saved.attributes.triggers[0].value,prefix+'month late');assert.equal(saved.attributes.actions?.length,1);assert.equal(saved.attributes.actions[0].type,'set_notes');assert.equal(saved.attributes.actions[0].value,prefix+'rule probe');for(const end of ['2025-02-28','2025-03-01']){const r=await raw(`rules/${rule}/trigger?start=2025-02-28&end=${end}&accounts%5B%5D=${cash}`,'POST',{});emit('I1 RANGE',{method:'POST',path:`rules/${rule}/trigger`,start:'2025-02-28',end,...excerpt(r)});}}
    // Date-search uses operators, not start/end parameters. Test the currently used widened expression.
    const q=encodeURIComponent(`description_contains:"${prefix.trim()}" date_after:2025-02-27 date_before:2025-03-01`);
    const search=await raw(`search/transactions?query=${q}`);emit('I1 SEARCH',{...excerpt(search),groups:ok(search)?groups(search.data?.data):undefined});
    for(const date of ['2025-02-28','2025-12-31']){
      const path=`accounts/${cash}/transactions?start=${date}&end=${nextDay(date)}`;
      const rawGroups=await all(api,path);emit('I1 WIDENED RAW',{date,groups:groups(rawGroups)});
      // Force one group per page; page metadata must support complete collection before filtering.
      const filtered=await collectFiltered(p=>api(`${path}&limit=1&page=${p}`),date,date,'Asia/Manila');emit('I1 FILTER CANDIDATE',{date,transactions:filtered.map(t=>pick(t,txFields))});
    }
    log('NOT RUN I1 equal start/end on account list/detail, bill detail, bill transactions, budget detail: schema supports range but current callers do not pass it.');
  });
  await step('I2 failed opening PUT snapshots',async()=>{
    for(const direction of ['debit','credit']){
      const id=await account('opening '+direction,liability(direction,{opening_balance:'100',opening_balance_date:opening}));
      const snapshot=async()=>({account:await read(id),dated:await read(id,'2025-02-28'),groups:await all(api,`accounts/${id}/transactions?type=opening_balance`)});
      const before=await snapshot();const r=await update(id,{opening_balance:'125.00',opening_balance_date:'2025-02-03T12:00:00+08:00'});const after=await snapshot();
      const project=x=>({account:pick(x.account,accountFields),dated:pick(x.dated,accountFields),groups:groups(x.groups)});
      const changed=(a,b)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));
      emit('I2',{direction,request:{opening_balance:'125.00',opening_balance_date:'2025-02-03T12:00:00+08:00'},...excerpt(r),before:project(before),after:project(after),changedAccountFields:changed(before.account,after.account),changedDatedFields:changed(before.dated,after.dated),openingGroupsBefore:before.groups.length,openingGroupsAfter:after.groups.length,sameFullTransactionResources:before.groups.length>0&&JSON.stringify(before.groups)===JSON.stringify(after.groups)});
    }
  });
  await step('I3 liability classification',async()=>{
    const bank=await account('movement cash',asset({opening_balance:'1000',opening_balance_date:opening}));const debit=await account('movement debit',liability('debit'));const credit=await account('movement credit',liability('credit'));
    const report=async(start,end)=>{const paths=['summary/basic','insight/income/total','insight/expense/total','insight/transfer/total','insight/expense/category','insight/expense/no-category','insight/income/category','insight/income/no-category'];const out={};for(const path of paths){const r=await raw(`${path}?start=${start}&end=${end}`);out[path]=ok(r)?{status:r.status,data:path==='summary/basic'?summary(r.data):r.data}:excerpt(r);}return out;};
    let i=0;for(const [label,type,source,dest,amount] of [['borrow','deposit',debit,bank,'40'],['repay','withdrawal',bank,debit,'15'],['lend','withdrawal',bank,credit,'40'],['receive','deposit',credit,bank,'15']]){
      const start=`2025-04-${String(3+i*3).padStart(2,'0')}`,end=nextDay(start);i++;
      const before=await report(start,end);await move(label,type,source,dest,amount,start+'T12:00:00+08:00');const after=await report(start,end);emit('I3',{label,start,end,before,after});
    }
  });
  await step('I4 virtual balance and net worth',async()=>{
    const pref=await raw('preferences/convert_to_primary');emit('I4 CONVERSION PREFERENCE',{...excerpt(pref),value:pref.data?.data?.attributes?.data});
    for(const currency_code of ['PHP','USD']){
    const id=await account('virtual '+currency_code,asset({currency_code,opening_balance:'100',opening_balance_date:opening,include_net_worth:true}));
    const snapshot=async()=>{const r=await raw('summary/basic?start=2025-02-27&end=2025-02-28');return {current:pick(await read(id),accountFields),dated:pick(await read(id,'2025-02-28'),accountFields),prior:pick(await read(id,'2025-01-31'),accountFields),summary:ok(r)?summary(r.data):excerpt(r)};};
    const before=await snapshot();const result=await update(id,{virtual_balance:'25.00'});const after=await snapshot();emit('I4',{currency_code,...excerpt(result),before,after});
    }
  });
  await step('I5 dated balance boundary',async()=>{
    assert.ok(cash&&created.has(cash),'I1 setup did not complete');
    // Compare the individual endpoint and dated account list, not only current balances.
    for(const date of ['2025-02-26','2025-02-27','2025-02-28','2025-03-01','2025-03-02','2025-12-30','2025-12-31','2026-01-01']){
      const d=await read(cash,date);const list=(await all(api,`accounts?date=${date}&type=all`)).find(x=>x.id===cash);emit('I5',{date,detail:pick(d,accountFields),list:pick(list?.attributes,accountFields)});
    }
  });
  await step('I6 new controlled relative ordering',async()=>{
    const id=await account('order asset',asset());const liabilityId=await account('order liability',liability('debit'));
    for(const [target,changes] of [[id,{order:0}],[id,{active:false}],[id,{active:true}],[liabilityId,{order:0}],[liabilityId,{active:false}],[liabilityId,{active:true}]]){
      const before=await all(api,'accounts?type=all');const r=await update(target,changes);const after=await all(api,'accounts?type=all');emit('I6',{target,changes,...excerpt(r),targetAfter:pick(await read(target),accountFields),relative:relativeOrder(before,after,new Set([target]))});
    }
  });
  if(sections?.includes('I7'))await step('I7 native summary and dated account scope',async()=>{
    // Each mutation targets a newly created synthetic account only. Capture
    // observations instead of assuming Firefly's inclusion/sign semantics.
    const date='2025-02-28',prior='2025-01-31';
    const pref=await raw('preferences/convert_to_primary');
    emit('I7 PREFERENCE',{status:pref.status,value:pref.data?.data?.attributes?.data});
    const summaryAt=async()=>{const r=await raw(`summary/basic?start=2025-02-27&end=${date}`);return ok(r)?summary(r.data):excerpt(r);};
    const snapshot=async(id)=>{
      const detail=await read(id,date), earlier=await read(id,prior);
      const list=await all(api,`accounts?date=${date}&type=all`);
      const matches=list.filter(x=>x.id===id);assert.ok(matches.length<=1,'Duplicate account in dated list');
      return {detail:pick(detail,accountFields),prior:pick(earlier,accountFields),listed:matches.length===1?pick(matches[0].attributes,accountFields):null,summary:await summaryAt()};
    };
    for(const [label,body] of [
      ['asset PHP',asset({opening_balance:'100',opening_balance_date:opening,include_net_worth:true})],
      ['credit card USD',asset({currency_code:'USD',account_role:'ccAsset',credit_card_type:'monthlyFull',monthly_payment_date:opening,opening_balance:'-20',opening_balance_date:opening,include_net_worth:true})],
      ['liability debit',liability('debit',{opening_balance:'100',opening_balance_date:opening,include_net_worth:true})],
      ['liability credit',liability('credit',{opening_balance:'100',opening_balance_date:opening,include_net_worth:true})],
    ]){
      const before=await summaryAt();const id=await account('scope '+label,body);
      const included=await snapshot(id);emit('I7 CREATE',{label,before,included});
      for(const [action,changes] of [['exclude',{include_net_worth:false}],['include',{include_net_worth:true}],['archive',{active:false}],['restore',{active:true}]]){
        const before=await snapshot(id);const r=await update(id,changes);const after=await snapshot(id);
        emit('I7 UPDATE',{label,action,...excerpt(r),before,after});
        if(!ok(r))throw Error(`Scope update ${action} HTTP ${r.status}`);
        for(const [key,value] of Object.entries(changes))assert.equal(after.detail[key],value,`Scope field not preserved: ${key}`);
      }
    }
  });
  log(`Audit probes finished: ${incomplete} incomplete setup/probe operations. DONE means observations recorded, not that the hypothesis passed.`);
  return {incomplete};
}
