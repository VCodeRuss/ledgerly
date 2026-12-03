// Explicit offline provisioning. Never create/replace a store on ordinary reads.
import { createHmac } from 'node:crypto';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
const hex = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
try {
  const { LEDGERLY_BATCH_DIRECTORY: directory, LEDGERLY_BATCH_CHECKPOINT_DIRECTORY: checkpointDirectory, LEDGERLY_BATCH_STORE_ID: storeId, LEDGERLY_BATCH_STORE_SECRET: secret, LEDGERLY_SESSION_SECRET: ownerSecret } = process.env;
  if (!checkpointDirectory || !isAbsolute(checkpointDirectory) || !directory || !isAbsolute(directory) || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(storeId ?? '') || !hex(secret) || !hex(ownerSecret) || secret === ownerSecret || process.env.LEDGERLY_BATCH_PRODUCTION === '1') throw new Error();
  const info = await lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error();
  const dir = await realpath(directory);
  const anchorInfo = await lstat(checkpointDirectory);
  if (!anchorInfo.isDirectory() || anchorInfo.isSymbolicLink()) throw new Error();
  const anchor = await realpath(checkpointDirectory);
  const outside = (from,to) => { const r=relative(from,to); return r==='..' || r.startsWith(`..${sep}`) || isAbsolute(r); };
  if (!outside(dir,anchor) || !outside(anchor,dir) || (await readdir(dir)).length || (await readdir(anchor)).length) throw new Error();
  const seq = 0, prev = '0'.repeat(64), event = {kind:'genesis'};
  const mac = createHmac('sha256', Buffer.from(secret,'hex')).update(JSON.stringify(['ledgerly-batch-store-v1',storeId,seq,prev,event])).digest('hex');
  for (const file of [join(dir,'operations-a.jsonl'),join(dir,'operations-b.jsonl'),join(anchor,'operations-checkpoint.jsonl')]) {
    const h = await open(file,'wx',0o600);
    try {await h.writeFile(JSON.stringify({seq,prev,event,mac})+'\n'); await h.sync();} finally {await h.close();}
  }
  if (process.platform !== 'win32') { for (const path of [dir,anchor]) { const h = await open(path,'r'); try { await h.sync(); } finally { await h.close(); } } }
  console.log('PASS: reconciliation store provisioned');
} catch { console.error('Store provisioning blocked. Do not retry or replace an existing or partially created store.'); process.exitCode=1; }
