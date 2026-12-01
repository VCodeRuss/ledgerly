// M2.6 discovery only: run via the guarded disposable harness. No update/delete.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { collectProbeList } from './transaction-links-contract.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
import { cents } from './seed.mjs';
const ok=r=>r.status>=200&&r.status<300;
const idOf=r=>{assert.match(r?.id??'',/^[1-9]\d*$/,'Missing resource ID');return r.id;};
const q=JSON.stringify;
const keys=r=>Object.keys(r.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)).slice(0,30);
export function searchPath(query,page,limit=2){return `search/transactions?${new URLSearchParams({query,page:String(page),limit:String(limit)})}`;}
// Search can return matching journals or whole groups. Preserve identities and
// report the observed count basis rather than assume the ordinary list contract.
export async function collectSearch(raw,query,{limit=2,maxPages=100}={}){
  const groups=new Map(),journals=new Set(),pages=[];let total=null,totalPages=null;
  for(let page=1;page<=maxPages;page++){
    const r=await raw(searchPath(query,page,limit));
    if(!ok(r))return {status:r.status,reason:'HTTP rejection',validationKeys:keys(r),pages};
    const p=r.data?.meta?.pagination,rows=r.data?.data;
    if(!Array.isArray(rows)||!Number.isInteger(p?.total)||p.total<0||!Number.isInteger(p.total_pages)||p.total_pages<0||p.current_page!==page)return {status:r.status,reason:'Invalid pagination metadata',pages};
    pages.push({page,rows:rows.length,total:p.total,totalPages:p.total_pages});
    if(total===null){total=p.total;totalPages=p.total_pages;}
    if(total!==p.total||totalPages!==p.total_pages)return {status:r.status,reason:'Pagination metadata changed',pages};
    for(const row of rows){
      const id=idOf(row);if(groups.has(id))return {status:r.status,reason:'Repeated group identity',pages};
      const map=byJournal(row.attributes?.transactions);
      for(const j of map.keys()){if(journals.has(j))return {status:r.status,reason:'Repeated journal identity',pages};journals.add(j);}
      groups.set(id,[...map.keys()]);
    }
    if(page>=totalPages){const countBasis=groups.size===total?'groups':journals.size===total?'journals':'unexplained';return {status:r.status,reason:null,groups,journals,pages,total,countBasis};}
  }
  return {status:200,reason:'Page limit reached',pages};
}
export function assessSearch(result,owned,expected){
  if(result.reason)return {status:result.status,reason:result.reason,validationKeys:result.validationKeys??[],pages:result.pages,matches:false};
  const expectedSet=new Set(expected),expectedGroups=new Set([...owned].filter(([,js])=>js.some(j=>expectedSet.has(j))).map(([g])=>g));
  const returnedGroups=[...result.groups.keys()].filter(g=>owned.has(g));
  const ownedJournals=new Set([...owned.values()].flat());
  const returnedJournals=[...result.journals].filter(j=>ownedJournals.has(j));
  const unknownGroups=result.groups.size-returnedGroups.length,unknownJournals=result.journals.size-returnedJournals.length;
  const identityMatches=returnedGroups.every(g=>result.groups.get(g).every(j=>owned.get(g).includes(j)));
  const groupMatches=identityMatches&&unknownGroups===0&&returnedGroups.length===expectedGroups.size&&returnedGroups.every(g=>expectedGroups.has(g));
  const journalMatches=unknownJournals===0&&returnedJournals.length===expectedSet.size&&returnedJournals.every(j=>expectedSet.has(j));
  return {status:result.status,pages:result.pages,reportedTotal:result.total,countBasis:result.countBasis,expectedGroups:[...expectedGroups],returnedGroups,expectedJournals:expected,returnedJournals,unknownGroups,unknownJournals,identityMatches,groupMatches,journalMatches,matches:groupMatches&&journalMatches&&result.countBasis!=='unexplained'};
}
export async function probeTransactionSearch(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);const prefix=`Parity M26 ${nonce}`;
  const emit=(label,value)=>log(`${label} ${JSON.stringify(value)}`);
  const existing=new Map();const usedJournals=new Set();
  for(const resource of ['accounts','transactions']){
    const list=await collectProbeList(raw,resource,x=>emit('SETUP PAGINATION',x));assert.ok(list.rows,`Cannot enumerate ${resource}`);existing.set(resource,new Set(list.rows.map(idOf)));
    if(resource==='transactions')for(const row of list.rows)for(const j of byJournal(row.attributes.transactions).keys())usedJournals.add(j);
  }
  async function create(resource,body,label){const r=await raw(resource,'POST',body);emit('CREATE',{resource,label,status:r.status,validationKeys:keys(r)});assert.ok(ok(r),`Synthetic ${label} creation HTTP ${r.status}`);const id=idOf(r.data?.data);assert.ok(!existing.get(resource).has(id),'Reused resource ID');existing.get(resource).add(id);const row=(await api(`${resource}/${id}`))?.data;assert.equal(idOf(row),id,`Synthetic ${label} resource ID did not round-trip`);return row;}
  async function account(label,type){
    const name=`${prefix} ${label}`,isAsset=type==='asset';
    const body={name,type,active:true,include_net_worth:false,...(isAsset?{currency_code:'PHP',account_role:'defaultAsset',opening_balance:'1000.00',opening_balance_date:'2025-06-01T12:00:00+08:00'}:{})};
    const row=await create('accounts',body,label),a=row.attributes;
    emit('ACCOUNT READBACK',{label,nameMatches:a?.name===name,typeMatches:a?.type===type,currencyCode:typeof a?.currency_code==='string'&&/^[A-Za-z0-9_-]{1,16}$/.test(a.currency_code)?a.currency_code:null,currencyRequired:isAsset});
    assert.equal(a?.name,name,`Synthetic ${label} account name did not round-trip`);
    assert.equal(a?.type,type,`Synthetic ${label} account type did not round-trip`);
    // Counterparties can participate in transactions in multiple currencies.
    // Only the asset account's currency is required by these test scenarios;
    // every created transaction still undergoes strict currency read-back.
    if(isAsset)assert.equal(a.currency_code,'PHP',`Synthetic ${label} asset currency did not round-trip`);
    return row.id;
  }
  const asset=await account('cash','asset'),dest=await account('savings','asset'),expense=await account('expense','expense'),revenue=await account('revenue','revenue');
  const owned=new Map(),labels=new Map(),originals=new Map();
  const specs=[
    {label:'alpha',type:'withdrawal',amount:'12.34',date:'2025-06-15T12:00:00+08:00',source_id:asset,destination_id:expense,notes:`${prefix} note violet`,category_name:`${prefix} food`,internal_reference:`${prefix} ref A`,external_id:`${prefix} id A`,tags:[`${prefix} tag A`]},
    {label:'beta',type:'withdrawal',amount:'5.00',date:'2025-06-16T12:00:00+08:00',source_id:asset,destination_id:expense,notes:`${prefix} note amber`,category_name:`${prefix} travel`,internal_reference:`${prefix} ref B`,external_id:`${prefix} id B`,tags:[`${prefix} tag B`]},
    {label:'gamma',type:'withdrawal',amount:'20.00',date:'2025-06-16T12:00:00+08:00',source_id:asset,destination_id:expense,notes:`${prefix} note violet`,category_name:`${prefix} food`,tags:[`${prefix} tag A`]},
    {label:'delta',type:'deposit',amount:'12.34',date:'2025-06-17T12:00:00+08:00',source_id:revenue,destination_id:asset,notes:`${prefix} note amber`},
    {label:'quoted',type:'transfer',amount:'8.00',date:'2025-06-18T12:00:00+08:00',source_id:asset,destination_id:dest,notes:`${prefix} note café`,description:`${prefix} quoted "coffee": café`}
  ];
  async function group(label,entries){const body={apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,...(entries.length>1?{group_title:`${prefix} ${label}`}:{}) ,transactions:entries.map(({label,...s})=>({currency_code:'PHP',description:`${prefix} ${label}`,...s}))};const row=await create('transactions',body,label);const map=byJournal(row.attributes.transactions);assert.equal(map.size,entries.length,`Synthetic ${label} split count did not round-trip`);const ids=[];for(const [j,s] of map){assert.ok(!usedJournals.has(j),'Reused journal ID');usedJournals.add(j);const wanted=body.transactions.find(x=>x.description===s.description);assert.ok(wanted,'Unexpected synthetic description');for(const field of ['type','currency_code','source_id','destination_id','notes','internal_reference','external_id','category_name'])if(Object.hasOwn(wanted,field))assert.equal(s[field],wanted[field],`Synthetic field did not round-trip: ${field}`);if(wanted.tags)assert.deepEqual([...s.tags].sort(),[...wanted.tags].sort(),'Synthetic tags did not round-trip');assert.equal(cents(s.amount),cents(wanted.amount),`Synthetic ${label} amount did not round-trip`);const entry=entries.find(e=>(e.description??`${prefix} ${e.label}`)===s.description);labels.set(entry.label,j);ids.push(j);emit('SYNTHETIC JOURNAL',{label:entry.label,group:row.id,journal:j});}owned.set(row.id,ids);originals.set(row.id,row.attributes);}
  await group('single expense',[specs[0]]);await group('split expense',[specs[1],specs[2]]);await group('income',[specs[3]]);await group('transfer',[specs[4]]);
  // Snapshot only after all setup writes, since later transactions may affect computed balances.
  for(const id of owned.keys()){const fresh=(await api(`transactions/${id}`))?.data;assert.equal(idOf(fresh),id);originals.set(id,fresh.attributes);}
  const anchor=`description_contains:${q(prefix)}`,all=[...labels.keys()];
  const cases=[
    ['description baseline',anchor,all],['description exact',`description_is:${q(`${prefix} alpha`)}`,['alpha']],['no match',`${anchor} amount_is:987654.32`,[]],
    ['amount equality',`${anchor} amount_is:12.34`,['alpha','delta']],['amount greater',`${anchor} amount_more:12.34`,['gamma']],['amount less',`${anchor} amount_less:12.34`,['beta','quoted']],
    ['type existing syntax',`${anchor} type:withdrawal`,['alpha','beta','gamma']],['transaction_type candidate',`${anchor} transaction_type:withdrawal`,['alpha','beta','gamma']],
    ['account ID',`${anchor} account_id:${q(asset)}`,all],['destination name',`${anchor} destination_is:${q(`${prefix} savings`)}`,['quoted']],
    ['notes contains',`${anchor} notes_contains:${q('violet')}`,['alpha','gamma']],['notes contain candidate',`${anchor} notes_contain:${q('violet')}`,['alpha','gamma']],
    ['internal reference',`${anchor} internal_reference_is:${q(`${prefix} ref A`)}`,['alpha']],['external ID',`${anchor} external_id_is:${q(`${prefix} id B`)}`,['beta']],
    ['category',`${anchor} category_is:${q(`${prefix} food`)}`,['alpha','gamma']],['tag',`${anchor} tag_is:${q(`${prefix} tag A`)}`,['alpha','gamma']],['currency',`${anchor} currency_is:${q('PHP')}`,all],
    ['date on',`${anchor} date_on:2025-06-16`,['beta','gamma']],['date after',`${anchor} date_after:2025-06-16`,['delta','quoted']],['date before',`${anchor} date_before:2025-06-16`,['alpha']],
    ['combined same split',`${anchor} notes_contains:${q('violet')} amount_more:15`,['gamma']],['different sibling conditions',`${anchor} notes_contains:${q('amber')} amount_more:15`,[]],
    ['quoted literal',`description_contains:${q('"coffee": café') } ${anchor}`,['quoted']],['unicode literal',`${anchor} description_contains:${q('café')}`,['quoted']],
    ['unknown operator negative control',`${anchor} ledgerly_unknown_operator:never`,[]]
  ];
  let incomplete=0,mismatches=0;
  for(const [label,query,wanted] of cases){let result;try{result=assessSearch(await collectSearch(raw,query),owned,wanted.map(x=>labels.get(x)));}catch{result={reason:'Malformed search response or request failure',matches:false};}if(result.reason)incomplete++;else if(!result.matches)mismatches++;emit('SEARCH OBSERVATION',{label,query,...result});}
  for(const [id,attrs] of originals){const fresh=(await api(`transactions/${id}`))?.data;assert.equal(idOf(fresh),id);assert.deepEqual(fresh.attributes,attrs,'Search changed synthetic transaction');}
  emit('M2.6 observations',{cases:cases.length,incomplete,mismatches,meaning:'Candidate operators only. Review exact split matches, date inclusivity and ignored operators before enabling UI; no clone or production write policy changed.'});return {incomplete,mismatches};
}
