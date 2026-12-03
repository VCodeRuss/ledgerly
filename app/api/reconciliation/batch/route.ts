import { createHash, createHmac } from "node:crypto";
import { allowedHost, sameOrigin, upstreamBase } from "@/lib/firefly/config";
import { credentials } from "@/lib/firefly/session";
import { batchId, batchTestScope } from "@/lib/firefly/reconciliation-batch-gate";
import { batchOwner, createBatchService } from "@/lib/firefly/reconciliation-batch-service";
import { createBatchReader } from "@/lib/firefly/reconciliation-batch-reader";

import { productionBatchConfig, productionBatchRequested } from "@/lib/firefly/reconciliation-production-config";
import { createProductionBatchService } from "@/lib/firefly/reconciliation-production-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) => Response.json(data,{status,headers:{"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
let instance: { key: string; handle: ReturnType<typeof createBatchService> } | null = null;
const productionInstances = new Map<string,{handle:ReturnType<typeof createProductionBatchService>;expires:number;busy:boolean}>();
async function production(request: Request) {
  const config=productionBatchConfig(), session=await credentials();
  if (!session || session.base!==config.base) return reply({status:"not-enabled"},404);
  const input=await body(request);
  if (!input || typeof input!=="object" || !("accountId" in input) || !batchId(input.accountId)) return reply({status:"blocked"},400);
  const accountId=input.accountId;
  const key=createHmac("sha256",Buffer.from(config.ownerSecret,"hex")).update(JSON.stringify(["batch-session-v1",config,session,accountId])).digest("hex");
  for (const [id,entry] of productionInstances) if (!entry.busy && entry.expires<=Date.now()) productionInstances.delete(id);
  let entry=productionInstances.get(key);
  if (!entry) {
    if (productionInstances.size>=16) return reply({status:"blocked"},503);
    const enabled=()=>{try{return JSON.stringify(productionBatchConfig())===JSON.stringify(config);}catch{return false;}};
    entry={handle:createProductionBatchService(accountId,{session,store:config.store,ownerSecret:config.ownerSecret,enabled}),expires:Date.now()+300_000,busy:false};
    productionInstances.set(key,entry);
  }
  if (entry.busy) return reply({status:"blocked"},409);
  entry.busy=true;
  try{return reply(await entry.handle(input));} finally {entry.busy=false;entry.expires=Date.now()+300_000;}
}
async function body(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) throw new Error("Invalid request");
  const reader = request.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  while (true) { const p = await reader.read(); if (p.done) break; size += p.value.length; if (size > 16*1024) { await reader.cancel(); throw new Error("Invalid request"); } chunks.push(p.value); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}
export async function POST(request: Request) {
  if (!allowedHost(request) || !sameOrigin(request)) return reply({status:"blocked"},403);
  try {
    if (productionBatchRequested()) return await production(request);
    const scope = batchTestScope(process.env,upstreamBase());
    if (!scope) return reply({status:"not-enabled"},404);
    const session = await credentials();
    if (!session || session.base !== "http://localhost:18080") return reply({status:"not-enabled"},404);
    const owner = batchOwner(scope,session);
    const key = createHash("sha256").update(JSON.stringify([scope,owner])).digest("hex");
    // One isolated credential/scope per process. Never evict an active review.
    if (instance && instance.key !== key) return reply({status:"blocked"},403);
    if (!instance) {
      const reader = createBatchReader(session,scope.sessionSecret);
      // No real PUT transport in this increment, even with an environment opt-in.
      instance = {key,handle:createBatchService(scope,owner,reader.collect,async()=>{throw new Error("Writes disabled");},false)};
    }
    return reply(await instance.handle(await body(request)));
  } catch { return reply({status:"blocked"},409); }
}
