// M2.3 discovery only. Run through the guarded disposable harness, never a personal backend.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cents } from './seed.mjs';
import { byJournal } from './edit-preservation-contract.mjs';
const ok=r=>r.status>=200&&r.status<300;
const idOf=row=>{assert.match(row?.id??'',/^[1-9]\d*$/,'Missing numeric resource ID');return row.id;};
const pick=(row,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row??{},k)).map(k=>[k,row[k]]));
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const errors=r=>Object.keys(r.data?.errors??{}).filter(k=>/^[a-zA-Z0-9_.-]{1,100}$/.test(k)).slice(0,30);
const date='2025-06-15T12:00:00+08:00';
const stableFields=['transaction_journal_id','type','date','order','description','amount','currency_code','currency_id','foreign_amount','foreign_currency_code','source_id','destination_id','notes','internal_reference','external_id','external_url','interest_date','book_date','process_date','due_date','payment_date','invoice_date','tags','category_id','budget_id','bill_id','reconciled'];
export function linkView(row){return {id:idOf(row),...pick(row.attributes,['link_type_id','link_type_name','inward_id','outward_id','inward','outward','notes'])};}
export function eventView(row){return {id:idOf(row),...pick(row.attributes,['amount','currency_code','transaction_group_id','transaction_journal_id','piggy_bank_id'])};}
export function goalView(row){const a=row.attributes;return {id:idOf(row),...pick(a,['name','currency_code','target_amount','current_amount']),accounts:Array.isArray(a.accounts)?a.accounts.map(x=>pick(x,['account_id','current_amount'])):null};}
export async function collectProbeList(raw,path,observe=()=>{}){
  const rows=[],ids=new Set(),journalIds=new Set(),groupIndexes=new Map(),fragmented=new Set();let total=null,pages=null;
  const grouped=path==='transactions';
  for(let page=1;page<=100;page++){
    const r=await raw(`${path}?limit=50&page=${page}`);
    if(!ok(r)){observe({path,page,status:r.status,validationKeys:errors(r)});return {status:r.status,rows:null,validationKeys:errors(r)};}
    const p=r.data?.meta?.pagination;
    const count=Array.isArray(r.data?.data)?r.data.data.length:null;
    // Only numeric pagination metadata and resource paths are logged, never response bodies.
    observe({path,page,status:r.status,returnedRows:count,reportedTotal:Number.isInteger(p?.total)?p.total:null,reportedPages:Number.isInteger(p?.total_pages)?p.total_pages:null,currentPage:Number.isInteger(p?.current_page)?p.current_page:null});
    assert.ok(Array.isArray(r.data?.data)&&Number.isInteger(p?.total_pages)&&p.total_pages>=0,`Missing pagination data: ${path}`);
    if(p.current_page!==undefined)assert.equal(p.current_page,page,`Unexpected page: ${path}`);
    if(pages===null)pages=p.total_pages;assert.equal(p.total_pages,pages,`Page count changed: ${path}`);
    if(p.total!==undefined){assert.ok(Number.isInteger(p.total)&&p.total>=0);if(total===null)total=p.total;assert.equal(p.total,total,`List total changed: ${path}`);}
    const pageIds=new Set();
    for(const row of r.data.data){
      const id=idOf(row);
      assert.ok(!pageIds.has(id),`Duplicate identity within page: ${path}`);pageIds.add(id);
      const repeated=ids.has(id);
      if(!grouped){assert.ok(!repeated,`Duplicate list identity: ${path}`);ids.add(id);rows.push(row);continue;}
      const splits=byJournal(row.attributes?.transactions);
      const overlapping=[...splits.keys()].filter(j=>journalIds.has(j));
      if(repeated||overlapping.length)observe({path,page,groupId:id,fragmentJournals:[...splits.keys()],overlappingJournals:overlapping});
      assert.equal(overlapping.length,0,'Duplicate journal across transaction pages or groups');
      if(repeated){
        const index=groupIndexes.get(id),old=rows[index];
        const {transactions:oldSplits,...oldMeta}=old.attributes;
        const {transactions:newSplits,...newMeta}=row.attributes;
        assert.deepEqual(newMeta,oldMeta,'Conflicting transaction group metadata');
        rows[index]={...old,attributes:{...old.attributes,transactions:[...oldSplits,...newSplits]}};
        fragmented.add(id);
      }else{ids.add(id);groupIndexes.set(id,rows.length);rows.push(row);}
      for(const j of splits.keys())journalIds.add(j);
    }
    if(page>=pages){
      // Repeated groups across pages are acceptable only when journals are disjoint,
      // the journal total is exact, and the complete group read confirms the fragments.
      const countBasis=fragmented.size?(total!==null&&journalIds.size===total?'journals':'mismatch'):total===null?'not reported':rows.length===total?'rows':grouped&&journalIds.size===total?'journals':'mismatch';
      observe({path,reportedTotal:total,receivedRows:rows.length,receivedJournals:grouped?journalIds.size:null,countBasis});
      assert.notEqual(countBasis,'mismatch',`Incomplete list: ${path} (rows=${rows.length}, journals=${grouped?journalIds.size:'n/a'}, total=${total})`);
      for(const id of fragmented){
        const detail=await raw(`transactions/${id}`);
        const row=detail.data?.data;
        assert.ok(ok(detail)&&row?.id===id,'Fragment group detail unavailable');
        const merged=rows[groupIndexes.get(id)],listed=byJournal(merged.attributes.transactions),actual=byJournal(row.attributes?.transactions);
        const membershipMatches=listed.size===actual.size&&[...listed.keys()].every(j=>actual.has(j));
        observe({path,groupId:id,detailStatus:detail.status,fragmentJournalCount:listed.size,detailJournalCount:actual.size,membershipMatches});
        assert.ok(membershipMatches,'Fragment group detail membership differs');
        assert.equal(row.attributes.group_title,merged.attributes.group_title,'Fragment group detail title differs');
        for(const [j,split] of listed)assert.deepEqual(pick(actual.get(j),[...stableFields,'foreign_currency_id']),pick(split,[...stableFields,'foreign_currency_id']),'Fragment group detail fields differ');
      }
      return {status:r.status,rows};
    }
  }throw Error(`Probe list exceeds page limit: ${path}`);
}
export function assertOwnedLink(row,id,owned,expected){
  assert.ok(owned.has(id),'Refusing mutation of non-probe link');assert.equal(idOf(row),id);
  assert.equal(row.attributes?.inward_id,expected.inward_id,'Inward journal changed');assert.equal(row.attributes?.outward_id,expected.outward_id,'Outward journal changed');
}
export async function probeTransactionLinks(api,raw,{nonce=randomBytes(5).toString('hex'),log=console.log}={}){
  assert.match(nonce,/^[a-f0-9]{10}$/);const prefix=`Parity M23 ${nonce}`;let incomplete=0,mismatches=0;
  const emit=(kind,value)=>log(`${kind} ${JSON.stringify(value)}`);
  const existing=new Map();const ownedLinks=new Set();const journals=new Set();let originalLinks=[];
  async function list(path,required=false){const r=await collectProbeList(raw,path,value=>emit('LIST PAGINATION',value));if(required)assert.ok(r.rows,`Required list unavailable: ${path} (${r.status})`);else if(!r.rows)incomplete++;return r;}
  for(const resource of ['accounts','transactions','piggy-banks','transaction-links']){
    const rows=(await list(resource,true)).rows;existing.set(resource,new Set(rows.map(idOf)));
    if(resource==='transaction-links')originalLinks=rows.map(linkView);
    if(resource==='transactions')for(const row of rows)for(const j of byJournal(row.attributes.transactions).keys()){assert.ok(!journals.has(j),'Duplicate existing journal');journals.add(j);}
  }
  const currency=(await list('currencies',true)).rows.filter(r=>r.attributes.code==='PHP'&&r.attributes.enabled===true&&r.attributes.decimal_places===2);assert.equal(currency.length,1,'Expected enabled PHP');const currencyId=idOf(currency[0]);
  async function create(resource,body,label,required=true){
    const r=await raw(resource,'POST',body);emit('CREATE',{resource,label,status:r.status,validationKeys:errors(r)});
    if(!ok(r)){incomplete++;if(required)throw Error(`Required synthetic setup failed: ${label}`);return null;}
    const id=idOf(r.data?.data);const ids=existing.get(resource);assert.ok(ids&&!ids.has(id),'Unexpected reused resource ID');ids.add(id);
    const row=(await api(`${resource}/${id}`))?.data;assert.equal(idOf(row),id);return row;
  }
  async function account(label){const name=`${prefix} ${label}`;const row=await create('accounts',{name,type:'asset',account_role:'defaultAsset',currency_code:'PHP',active:true,include_net_worth:false,opening_balance:'1000.00',opening_balance_date:'2025-06-01T12:00:00+08:00'},label);assert.equal(row.attributes.name,name);assert.equal(row.attributes.currency_code,'PHP');assert.equal(row.attributes.type,'asset');return row.id;}
  const src=await account('source'),dst=await account('destination');
  async function balances(){const out={};for(const id of [src,dst]){const r=(await api(`accounts/${id}?date=2025-06-30`))?.data;assert.equal(idOf(r),id);assert.equal(r.attributes.currency_code,'PHP');out[id]=r.attributes.current_balance;cents(out[id]);}return out;}
  const beforeTransfer=async()=>balances();
  async function transfer(label,amounts,extra={},required=true){
    const title=`${prefix} ${label}`,before=await beforeTransfer();
    const splits=amounts.map((amount,i)=>({type:'transfer',date,amount,currency_code:'PHP',description:`${title} split ${i}`,source_id:src,destination_id:dst,notes:`${title} notes ${i}`,...extra}));
    const row=await create('transactions',{apply_rules:false,fire_webhooks:false,error_if_duplicate_hash:true,...(splits.length>1?{group_title:title}:{}),transactions:splits},label,required);
    const after=await balances();const sum=amounts.reduce((n,a)=>n+cents(a),0n);
    const balanceMatches=cents(after[src])-cents(before[src])===(row?-sum:0n)&&cents(after[dst])-cents(before[dst])===(row?sum:0n);
    emit('TRANSFER BALANCES',{label,before,after,balanceMatches});assert.ok(balanceMatches,'Unexpected synthetic account balance delta');if(!row)return null;
    const map=byJournal(row.attributes.transactions);assert.equal(map.size,splits.length);
    if(splits.length>1)assert.equal(row.attributes.group_title,title);
    for(const [j,s] of map){assert.ok(!journals.has(j),'Reused journal ID');journals.add(j);const wanted=splits.find(x=>x.description===s.description);assert.ok(wanted);assert.equal(s.type,'transfer');assert.equal(s.source_id,src);assert.equal(s.destination_id,dst);assert.equal(s.currency_code,'PHP');assert.equal(cents(s.amount),cents(wanted.amount));}
    emit('TRANSFER READBACK',{label,group:row.id,splits:[...map.values()].map(s=>pick(s,[...stableFields,'piggy_bank_id','piggy_bank_name']))});return row;
  }
  const control=await transfer('control split',['10.00','5.00']);const other=await transfer('link target',['8.00']);
  const typeList=await list('link-types',true);const types=typeList.rows.map(r=>({id:idOf(r),...pick(r.attributes,['name','inward','outward','editable'])}));
  // Do not mutate pre-existing link types; administration belongs to M5.6.
  emit('LINK TYPES',{types});const type=types.find(t=>typeof t.name==='string'&&typeof t.inward==='string'&&typeof t.outward==='string');assert.ok(type,'No usable link type');
  const inward=control.attributes.transactions.find(s=>s.description===`${prefix} control split split 1`).transaction_journal_id,outward=[...byJournal(other.attributes.transactions).keys()][0];assert.notEqual(inward,outward);
  const linkBody={link_type_id:type.id,inward_id:inward,outward_id:outward,notes:`${prefix} link notes`};
  const sibling=control.attributes.transactions.find(s=>s.transaction_journal_id!==inward).transaction_journal_id;
  const originalGroups=[control,other];const originalBalances=await balances();
  async function checkLinkSideEffects(){const currentLinks=(await list('transaction-links',true)).rows.map(linkView);for(const old of originalLinks)assert.deepEqual(currentLinks.find(r=>r.id===old.id),old,'Pre-existing link changed');assert.deepEqual(await balances(),originalBalances,'Link operation changed native balances');for(const old of originalGroups){const fresh=(await api(`transactions/${old.id}`))?.data;assert.equal(idOf(fresh),old.id);assert.equal(fresh.attributes.group_title,old.attributes.group_title);assert.deepEqual(fresh.attributes.transactions.map(s=>pick(s,stableFields)),old.attributes.transactions.map(s=>pick(s,stableFields)),'Link operation changed transaction data');}}
  async function linkLists(id,expected){
    for(const path of ['transaction-links',`transaction-journals/${inward}/links`,`transaction-journals/${outward}/links`,`transaction-journals/${sibling}/links`]){
      const r=await list(path);const rows=r.rows?.filter(x=>x.id===id).map(linkView)??null;const shouldExist=expected&&!path.includes(`transaction-journals/${sibling}/links`);const matches=rows===null?null:rows.length===(shouldExist?1:0);if(matches===false)mismatches++;emit('LINK LIST',{path,status:r.status,rows,expectedPresent:shouldExist,matches});
    }
  }
  const link=await create('transaction-links',linkBody,'split journal link',false);
  if(link){
    const id=link.id;ownedLinks.add(id);assertOwnedLink(link,id,ownedLinks,linkBody);emit('LINK READBACK',{requested:linkBody,returned:linkView(link)});
    if(link.attributes.notes!==linkBody.notes)mismatches++;await linkLists(id,true);await checkLinkSideEffects();
    async function patch(label,changes){const before=(await api(`transaction-links/${id}`))?.data;assertOwnedLink(before,id,ownedLinks,linkBody);const r=await raw(`transaction-links/${id}`,'PUT',changes);const after=(await api(`transaction-links/${id}`))?.data;assertOwnedLink(after,id,ownedLinks,linkBody);const noteMatches=changes.notes===''?[null,''].includes(after.attributes.notes):after.attributes.notes===changes.notes;const matches=ok(r)&&noteMatches;if(!ok(r))incomplete++;else if(!matches)mismatches++;emit('LINK UPDATE',{label,status:r.status,requested:changes,returned:linkView(after),matches,validationKeys:errors(r)});await checkLinkSideEffects();}
    await patch('replace notes',{notes:`${prefix} updated notes`});await patch('clear notes',{notes:''});
    const latest=(await api(`transaction-links/${id}`))?.data;assertOwnedLink(latest,id,ownedLinks,linkBody);const removed=await raw(`transaction-links/${id}`,'DELETE');if(!ok(removed))incomplete++;const get=await raw(`transaction-links/${id}`);if(ok(removed)&&get.status!==404)mismatches++;emit('LINK DELETE',{id,status:removed.status,readBackStatus:get.status,validationKeys:errors(removed)});await linkLists(id,!ok(removed));await checkLinkSideEffects();
  }else await checkLinkSideEffects();
  const goalName=`${prefix} goal`;const goal=await create('piggy-banks',{name:goalName,target_amount:'500.00',start_date:'2025-06-01',transaction_currency_code:'PHP',transaction_currency_id:currencyId,accounts:[{account_id:dst,current_amount:'0'}]},'destination goal');
  assert.equal(goal.attributes.name,goalName);assert.equal(goal.attributes.currency_code,'PHP');assert.ok(goal.attributes.accounts?.some(a=>a.account_id===dst),'Goal missing destination account');assert.equal(cents(goal.attributes.current_amount),0n);
  async function goalState(label,group){const r=(await api(`piggy-banks/${goal.id}`))?.data;assert.equal(idOf(r),goal.id);assert.equal(r.attributes.name,goalName);assert.equal(r.attributes.currency_code,'PHP');const view=goalView(r);cents(view.current_amount);const ge=await list(`piggy-banks/${goal.id}/events`);const tx=group?await list(`transactions/${group.id}/piggy-bank-events`):null;const goalEvents=ge.rows?.map(eventView)??null,transactionEvents=tx?.rows?.map(eventView)??null;const groupJournals=group?[...byJournal(group.attributes.transactions).keys()]:[];const related=e=>e.transaction_group_id===group?.id||groupJournals.includes(e.transaction_journal_id);const relatedGoalEvents=group?goalEvents?.filter(related)??null:null;emit('GOAL STATE',{label,goal:view,goalEventsStatus:ge.status,goalEvents,transactionEventsStatus:tx?.status??null,transactionEvents,groupId:group?.id??null,groupJournals,relatedGoalEvents});return {goal:view,goalEvents,transactionEvents,relatedGoalEvents};}
  await goalState('before linked transfer');
  const plain=await transfer('unlinked goal control',['6.00']);const plainState=await goalState('after unlinked transfer',plain);if(cents(plainState.goal.current_amount)!==0n)mismatches++;
  const numericGoalId=Number(goal.id);assert.ok(Number.isSafeInteger(numericGoalId)&&numericGoalId<=2147483647,'Goal ID outside documented integer range');
  const linked=await transfer('goal by ID',['20.00'],{piggy_bank_id:numericGoalId},false);
  function association(label,before,after){const delta=cents(after.goal.current_amount)-cents(before.goal.current_amount);const observed=delta!==0n||Boolean(after.relatedGoalEvents?.length);if(!observed)mismatches++;emit('GOAL ASSOCIATION',{label,allocationChanged:delta!==0n,matchingGoalEventCount:after.relatedGoalEvents?.length??null,observed});}
  if(linked){
    let before=await goalState('after linked transfer',linked);association('by ID',plainState,before);let current=linked;
    async function edit(label,changes){const map=byJournal(current.attributes.transactions);const journal=[...map.keys()][0];const previous=await balances();const r=await raw(`transactions/${current.id}`,'PUT',{apply_rules:false,fire_webhooks:false,...(map.size>1?{group_title:current.attributes.group_title}:{}),transactions:[{transaction_journal_id:journal,...changes}]});const fresh=(await api(`transactions/${current.id}`))?.data;assert.equal(idOf(fresh),current.id);assert.equal(fresh.attributes.group_title,current.attributes.group_title,'Group title changed');const next=byJournal(fresh.attributes.transactions);assert.deepEqual([...next.keys()],[...map.keys()]);const prior=map.get(journal),updated=next.get(journal);for(const k of stableFields)if(!(ok(r)&&Object.hasOwn(changes,k)))assert.ok(equal(prior[k],updated[k]),`Unrelated field changed: ${k}`);const after=await balances();const diff=ok(r)&&changes.amount?cents(changes.amount)-cents(prior.amount):0n;assert.equal(cents(after[src])-cents(previous[src]),-diff);assert.equal(cents(after[dst])-cents(previous[dst]),diff);const state=await goalState(label,fresh);const allocationPreserved=equal(before.goal,state.goal);const eventsPreserved=before.goalEvents===null||state.goalEvents===null?null:equal(before.goalEvents,state.goalEvents);if(!Object.hasOwn(changes,'amount')&&(!allocationPreserved||eventsPreserved===false))mismatches++;const matches=Object.entries(changes).every(([k,v])=>k==='amount'?cents(updated[k])===cents(v):updated[k]===v);if(!ok(r))incomplete++;else if(!matches)mismatches++;emit('GOAL TRANSFER EDIT',{label,status:r.status,requested:changes,returned:pick(updated,[...stableFields,'piggy_bank_id','piggy_bank_name']),matches,allocationPreserved,eventsPreserved,beforeGoal:before.goal,afterGoal:state.goal,validationKeys:errors(r)});current=fresh;before=state;}
    await edit('after description-only edit',{description:`${prefix} goal by ID renamed`});await edit('after native amount edit',{amount:'25.00'});
  }
  const beforeName=await goalState('before name-linked transfer');const byName=await transfer('goal by name',['7.00'],{piggy_bank_name:goalName},false);if(byName)association('by name',beforeName,await goalState('after name-linked transfer',byName));
  emit('M2.3 observations',{incomplete,mismatches,meaning:'Read-back observations only. Goal allocation/event semantics must be reviewed; no editable goal linkage assumed.'});return {incomplete,mismatches};
}
