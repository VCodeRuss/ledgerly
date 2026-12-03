import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { it } from "vitest";
import { withLedgerlyMutationLock } from "../lib/firefly/reconciliation-production-config";
import { createBatchStore } from "../lib/firefly/reconciliation-batch-store";
it("cooperative filesystem lock excludes overlapping requests and never removes abandoned locks",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"ledgerly-shared-lock-"));
  try {
    await withLedgerlyMutationLock(dir,async()=>{await assert.rejects(withLedgerlyMutationLock(dir,async()=>{throw Error("must not execute");}));});
    assert.deepEqual(await readdir(dir),[]);
    await writeFile(join(dir,"ledgerly-mutation.lock"),"");
    await assert.rejects(withLedgerlyMutationLock(dir,async()=>{}));
    assert.deepEqual(await readdir(dir),["ledgerly-mutation.lock"]);
  } finally {await rm(dir,{recursive:true,force:true});}
});
it("offline provisioner creates a readable signed store exactly once, never resets it",async()=>{
  const root=await mkdtemp(join(tmpdir(),"ledgerly-provision-")),directory=join(root,"evidence"),checkpointDirectory=join(root,"checkpoint"),storeId="11111111-1111-4111-8111-111111111111",secret="a".repeat(64);
  await mkdir(directory); await mkdir(checkpointDirectory);
  const env={...process.env,LEDGERLY_BATCH_DIRECTORY:directory,LEDGERLY_BATCH_CHECKPOINT_DIRECTORY:checkpointDirectory,LEDGERLY_BATCH_STORE_ID:storeId,LEDGERLY_BATCH_STORE_SECRET:secret,LEDGERLY_SESSION_SECRET:"b".repeat(64),LEDGERLY_BATCH_PRODUCTION:"0"};
  const run=()=>spawnSync(process.execPath,[resolve("scripts/provision-reconciliation-store.mjs")],{env,encoding:"utf8"});
  try {
    assert.equal(run().status,0);
    assert.deepEqual(await createBatchStore({directory,checkpointDirectory,storeId,secret}).list("c".repeat(64),"22"),[]);
    assert.equal(run().status,1);
    assert.deepEqual(await createBatchStore({directory,checkpointDirectory,storeId,secret}).list("c".repeat(64),"22"),[]);
  } finally {await rm(root,{recursive:true,force:true});}
});

it("checkpoint directory cannot be the evidence directory or a nested directory",async()=>{
  const root=await mkdtemp(join(tmpdir(),"ledgerly-provision-overlap-")), nested=join(root,"nested");
  try {
    await mkdir(nested);
    const storeId="11111111-1111-4111-8111-111111111111", secret="a".repeat(64);
    for (const checkpointDirectory of [root,nested]) {
      const env={...process.env,LEDGERLY_BATCH_DIRECTORY:root,LEDGERLY_BATCH_CHECKPOINT_DIRECTORY:checkpointDirectory,LEDGERLY_BATCH_STORE_ID:storeId,LEDGERLY_BATCH_STORE_SECRET:secret,LEDGERLY_SESSION_SECRET:"b".repeat(64),LEDGERLY_BATCH_PRODUCTION:"0"};
      assert.equal(spawnSync(process.execPath,[resolve("scripts/provision-reconciliation-store.mjs")],{env,encoding:"utf8"}).status,1);
    }
    assert.deepEqual(await readdir(root),["nested"]);
    assert.deepEqual(await readdir(nested),[]);
  } finally {await rm(root,{recursive:true,force:true});}
});
