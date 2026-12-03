import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "vitest";
import fixture from "./fixtures/reconciliation-flag-group.json";
import { batchTestScope } from "../lib/firefly/reconciliation-batch-gate";
import { batchOwner, createBatchService } from "../lib/firefly/reconciliation-batch-service";
import { provisionBatchStore } from "../lib/firefly/reconciliation-batch-store";
import type { ExpandedSnapshot } from "../lib/firefly/reconciliation-expanded-plan";
const prefix = "Parity M35 abcdef012345 ";
const env = (directory: string) => ({ LEDGERLY_BATCH_DISPOSABLE:"1",LEDGERLY_BATCH_ACCOUNT:"22",LEDGERLY_BATCH_USER:"1",LEDGERLY_BATCH_ADMIN:"1",LEDGERLY_BATCH_PREFIX:prefix,LEDGERLY_BATCH_DIRECTORY:directory,LEDGERLY_BATCH_STORE_ID:"11111111-1111-4111-8111-111111111111",LEDGERLY_BATCH_START:"2025-06-01",LEDGERLY_BATCH_END:"2025-06-30",LEDGERLY_BATCH_GROUPS:"31",LEDGERLY_BATCH_ENDPOINTS:"21,22",LEDGERLY_BATCH_STORE_SECRET:"a".repeat(64),LEDGERLY_SESSION_SECRET:"b".repeat(64) });
const base = "http://localhost:18080";
it("requires exact disposable settings, rejects demo, personal base, duplicate IDs, invalid dates and shared secrets",()=>{
  const e=env(join(tmpdir(),"unused")); assert.ok(batchTestScope(e,base));
  assert.equal(batchTestScope(e,"http://localhost:8080"),null);
  for(const override of [{DEMO:"1"},{LEDGERLY_BATCH_DISPOSABLE:"0"},{LEDGERLY_BATCH_PREFIX:"personal"},{LEDGERLY_BATCH_GROUPS:"31,31"},{LEDGERLY_BATCH_ENDPOINTS:"21"},{LEDGERLY_BATCH_END:"2025-06-01"},{LEDGERLY_BATCH_STORE_SECRET:e.LEDGERLY_SESSION_SECRET}]) assert.equal(batchTestScope({...e,...override},base),null);
});
async function setup(writeEnabled: boolean, fn: (h: Awaited<ReturnType<typeof harness>>) => Promise<void>) {
  const dir=await mkdtemp(join(tmpdir(),"batch-service-"));
  try { await fn(await harness(dir,writeEnabled)); } finally { await rm(dir,{recursive:true,force:true}); }
}
async function harness(dir:string,writeEnabled:boolean) {
  const scope=batchTestScope(env(dir),base)!; await provisionBatchStore(scope.store);
  const owner=batchOwner(scope,{base,token:"synthetic-token"});
  const g=structuredClone(fixture); g.attributes.group_title=prefix+"split";
  for(const s of g.attributes.transactions){s.description=prefix+s.description;s.source_name=prefix+"source";s.destination_name=prefix+"destination";}
  const endpoints=["21","22"].map(id=>({id,attributes:{name:prefix+(id==="21"?"source":"destination"),type:"asset",active:true,object_has_currency_setting:true,currency_id:"42",currency_code:"PHP",currency_decimal_places:2}}));
  const snapshot:ExpandedSnapshot={complete:true,accountId:"22",userId:"1",userGroupId:"1",range:scope.range,today:scope.today,opening:{accountId:"22",day:"2025-05-31",currencyCode:"PHP",amount:"25"},closing:{accountId:"22",day:"2025-06-30",currencyCode:"PHP",amount:"125"},groups:[g],endpoints,associations:[{groupId:"31",goalEvents:{complete:true,ids:[]},journalLinks:g.attributes.transactions.map(s=>({journalId:s.transaction_journal_id,complete:true,ids:[]}))}]};
  const writes:string[]=[];
  const handle=createBatchService(scope,owner,async()=>({owner,snapshot:structuredClone(snapshot)}),async c=>{writes.push(c.groupId);for(const s of g.attributes.transactions)s.reconciled=c.body.transactions!.find(r=>r.transaction_journal_id===s.transaction_journal_id)!.reconciled!;g.attributes.updated_at="2025-06-16T12:00:00+08:00";},writeEnabled);
  const call=(input:Record<string,unknown>)=>handle({accountId:"22",...input});
  const review=async()=>{const p=await call({action:"inspect"});assert.equal(p.status,"preview");if(p.status!=="preview")throw Error();const r=await call({action:"review-apply",previewToken:p.token,statementEndingBalance:"85",selectedJournalIds:["11"]});assert.equal(r.status,"review");if(r.status!=="review")throw Error();return r;};
  return {call,review,writes,g,snapshot,dir,owner,scope};
}
it("returns review details but real route mode cannot reserve or send",async()=>setup(false,async h=>{const r=await h.review();assert.equal(r.writeEnabled,false);assert.equal(r.groups[0].rows.length,2);assert.equal(r.groups[0].rows[0].selected,true);const before=await readdir(h.dir);assert.deepEqual(await h.call({action:"confirm",token:r.token,confirmed:true}),{status:"not-enabled"});assert.deepEqual(await readdir(h.dir),before);assert.equal(h.writes.length,0);}));
it("mock-only service confirms once, recovers, and reverses recorded operation",async()=>setup(true,async h=>{const r=await h.review();assert.equal((await h.call({action:"confirm",token:r.token,confirmed:true})).status,"complete");await assert.rejects(h.call({action:"confirm",token:r.token,confirmed:true}));const rec=await h.call({action:"recover",operationId:r.operationId});assert.equal(rec.status,"recovery");if(rec.status==="recovery")assert.equal(rec.completeAndCurrent,true);const undo=await h.call({action:"review-undo",operationId:r.operationId});assert.equal(undo.status,"review");if(undo.status!=="review")throw Error();assert.equal((await h.call({action:"confirm",token:undo.token,confirmed:true})).status,"complete");assert.deepEqual(h.writes,["31","31"]);assert.deepEqual(h.g.attributes.transactions.map(s=>s.reconciled),[false,false]);}));
it("blocks client-supplied snapshot, account, unconfirmed write and cancelled review",async()=>setup(true,async h=>{await assert.rejects(h.call({action:"inspect",snapshot:{}}));await assert.rejects(h.call({action:"inspect",accountId:"999"}));const r=await h.review();await assert.rejects(h.call({action:"confirm",token:r.token,confirmed:false}));assert.equal((await h.call({action:"cancel",token:r.token})).status,"cancelled");await assert.rejects(h.call({action:"confirm",token:r.token,confirmed:true}));assert.equal(h.writes.length,0);}));
it("rejects stale preview and out-of-scope snapshot",async()=>setup(true,async h=>{const p=await h.call({action:"inspect"});if(p.status!=="preview")throw Error();h.g.attributes.transactions[0].notes="changed";await assert.rejects(h.call({action:"review-apply",previewToken:p.token,statementEndingBalance:"85",selectedJournalIds:["11"]}));h.g.attributes.transactions[0].description="outside scope";await assert.rejects(h.call({action:"inspect"}));assert.equal(h.writes.length,0);}));
it("rejects changed endpoint or owner binding",async()=>setup(true,async h=>{h.snapshot.endpoints[0].attributes.name="other";await assert.rejects(h.call({action:"inspect"}));assert.notEqual(batchOwner(h.scope,{base,token:"different"}),h.owner);assert.equal(h.writes.length,0);}));
