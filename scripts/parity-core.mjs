// Development-only inventory validation. Does not authorize routes or contact Firefly.
import assert from 'node:assert/strict';
export const statuses = ['Implemented', 'Partially implemented', 'Planned', 'Verification required', 'Linked out', 'Impossible via API', 'Excluded'];
const methods = new Set(['get','post','put','delete','patch','head','options','trace']);
const pending = new Set(statuses.slice(1,4));
// Exact reviewed mappings, NOT a wildcard normalizer. Parameter restrictions remain in proxy.ts.
const aliases = new Map([
  ...['GET','PUT','DELETE'].map(m => [`${m} /v1/budgets/{id}/limits/{id}`, `${m} /v1/budgets/{id}/limits/{limitId}`]),
  ...['PUT','DELETE'].map(m => [`${m} /v1/tags/{id}`, `${m} /v1/tags/{tag}`]),
  ['GET /v1/preferences/convert_to_primary','GET /v1/preferences/{name}'],
]);
const same = (a,b,msg) => assert.deepEqual([...a].sort(),[...b].sort(),msg);
function unique(items,label) { assert.equal(new Set(items).size,items.length,`Duplicate ${label}`); return new Set(items); }
function nonempty(value,label) { assert.ok(typeof value === 'string' && value.trim(),`Missing ${label}`); }
export function schemaOperations(document) {
  assert.ok(document?.paths && typeof document.paths === 'object','Missing OpenAPI paths');
  return Object.entries(document.paths).flatMap(([path,item]) => Object.entries(item).filter(([method]) => methods.has(method)).map(([method,op])=>({id:`${method.toUpperCase()} ${path}`,operationId:op.operationId??null,tags:op.tags??[]})));
}
export function documentedRoutes(markdown) {
  return [...markdown.matchAll(/^\| (GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|TRACE) \| `([^`]+)` \|/gm)].map(m=>`${m[1]} ${m[2]}`);
}
export function validate({document,ledger,policy,documented,serverCalls,exists,final=false}) {
  assert.equal(ledger.schemaVersion,document.info.version,'Schema version mismatch');
  const schema=schemaOperations(document), ids=unique(schema.map(x=>x.id),'schema identity');
  unique(ledger.operations.map(x=>x.id),'ledger operation'); unique(ledger.capabilities.map(x=>x.id),'capability');
  same(ids,ledger.operations.map(x=>x.id),'Schema / ledger operation mismatch');
  assert.ok(ledger.capabilities.length>0,'Missing capability inventory');
  assert.equal(typeof ledger.nativeInventoryComplete,'boolean'); nonempty(ledger.nativeInventoryEvidence,'native inventory evidence');
  const allowed=unique(policy,'policy route'); unique(documented,'documented route'); same(allowed,documented,'Proxy policy / documentation mismatch');
  const mapped=policy.map(route=>aliases.get(route)??route); unique(mapped,'policy schema mapping');
  for(const id of mapped) assert.ok(ids.has(id),`Policy route absent from schema: ${id}`);
  const schemaMap=new Map(schema.map(x=>[x.id,x]));
  const levels=['schema','static','maintainer-reported','fixture-tested','live-tested','owner-verified'];
  function metadata(row){
    assert.ok(statuses.includes(row.status),`Invalid status: ${row.id}`);
    assert.ok(levels.includes(row.evidenceLevel),`Invalid evidence level: ${row.id}`);
    nonempty(row.task,`${row.id} task`); nonempty(row.reason,`${row.id} reason`); nonempty(row.remaining,`${row.id} remaining`);
    assert.ok(Array.isArray(row.evidence)&&row.evidence.length>0,`Missing evidence: ${row.id}`);
    for(const path of row.evidence) {nonempty(path,'evidence path');assert.ok(exists(path),`Missing evidence file: ${path}`);}
    if(row.status==='Implemented') assert.ok(['maintainer-reported','live-tested','owner-verified'].includes(row.evidenceLevel),`Implemented without backend evidence: ${row.id}`);
    if(['Excluded','Linked out','Impossible via API'].includes(row.status)) nonempty(row.decision,`${row.id} disposition evidence`);
  }
  const seen=[]; const servers=[];
  for(const row of ledger.operations){
    metadata(row); const op=schemaMap.get(row.id); assert.equal(row.operationId,op.operationId,`Operation ID drift: ${row.id}`); same(row.tags,op.tags,`Tag drift: ${row.id}`);
    assert.ok(['browser proxy','server-only','unused'].includes(row.boundary),`Invalid boundary: ${row.id}`);
    if(row.boundary==='browser proxy'){
      assert.ok(allowed.has(row.policy),`Not authorized: ${row.id}`); assert.equal(aliases.get(row.policy)??row.policy,row.id,`Policy mapping mismatch: ${row.id}`); seen.push(row.policy);
    } else {assert.equal(row.policy,null,`Unexpected proxy route: ${row.id}`); if(row.boundary==='server-only'){assert.ok(serverCalls.includes(row.id),`Server call not found: ${row.id}`);assert.ok(row.evidence.includes('lib/firefly/connection.ts'),`Missing server call evidence: ${row.id}`);servers.push(row.id);}}
    if(row.status==='Implemented') assert.notEqual(row.boundary,'unused',`Implemented operation without execution boundary: ${row.id}`);
  }
  same(unique(seen,'ledger policy route'),allowed,'Untracked proxy route'); same(unique(servers,'server-only operation'),unique(serverCalls,'server call'),'Untracked server-only call');
  for(const row of ledger.capabilities){metadata(row);nonempty(row.title,'capability title');nonempty(row.nativeUI,'native UI evidence');unique(row.operations,`capability references ${row.id}`);for(const id of row.operations)assert.ok(ids.has(id),`Unknown capability operation: ${id}`);}
  if(final){assert.ok(ledger.nativeInventoryComplete,'Native UI inventory incomplete');assert.ok(![...ledger.operations,...ledger.capabilities].some(r=>pending.has(r.status)),'Unresolved parity rows remain');assert.ok(ledger.capabilities.every(r=>r.nativeUI!=='not walked'),'Native capability evidence incomplete');}
  return {operations:schema.length,browser:allowed.size,server:servers.length,capabilities:ledger.capabilities.length};
}
export function report(ledger){
  const escape=s=>String(s??'').replaceAll('|','\\|').replaceAll('\n',' ');
  const table=(head,rows)=>[head.join(' | '),head.map(()=> '---').join(' | '),...rows.map(r=>r.map(escape).join(' | '))].map(l=>`| ${l} |`).join('\n');
  const counts=table(['Status','API operations','Capabilities'],statuses.map(s=>[s,ledger.operations.filter(r=>r.status===s).length,ledger.capabilities.filter(r=>r.status===s).length]));
  return ['# Firefly III parity ledger', '', 'Generated by `npm run check:parity -- --write`. Edit `docs/parity-ledger.json`, not this view.', '', `Schema: ${ledger.schemaVersion}. Baseline: Ledgerly v1.1.0. No proxy permission is granted by this inventory.`, '', `Native UI inventory complete: **${ledger.nativeInventoryComplete?'yes':'no'}**. ${ledger.nativeInventoryEvidence}`, '', 'Counts are inventory classifications, not a percentage of functional parity. Maintainer-reported evidence is historical, not a fresh test.', '', counts, '', '## API operations', '', table(['Method and schema path','Operation ID','Tags','Status','Task','Boundary / policy','Evidence level / files','Reason / remaining'],ledger.operations.map(r=>[r.id,r.operationId,r.tags.join(', '),r.status,r.task,`${r.boundary}${r.policy?': '+r.policy:''}`,`${r.evidenceLevel}: ${r.evidence.join(', ')}`,`${r.reason} ${r.remaining}`])), '', '## Capability seed and carry-over backlog', '', table(['Capability','Status','Task','Operations','Evidence / native UI','Reason / remaining'],ledger.capabilities.map(r=>[`${r.id}: ${r.title}`,r.status,r.task,r.operations.join('; '),`${r.evidenceLevel}: ${r.evidence.join(', ')}; ${r.nativeUI}`,`${r.reason} ${r.remaining}`])), ''].join('\n');
}
