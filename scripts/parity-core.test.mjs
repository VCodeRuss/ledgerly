import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, report, documentedRoutes } from './parity-core.mjs';
const op=(id,policy,boundary='browser proxy')=>({id,operationId:id,tags:['test'],status:'Verification required',task:'P4',boundary,policy,evidenceLevel:'static',evidence:[boundary==='server-only'?'lib/firefly/connection.ts':'source.ts'],reason:'Test fixture',remaining:'Verify'});
function fixture(){
  const a='GET /v1/accounts', b='GET /v1/preferences/{name}', c='GET /v1/about', d='GET /v1/accounts/{id}/transactions';
  const rows=[op(a,a),op(b,'GET /v1/preferences/convert_to_primary'),op(c,null,'server-only'),op(d,null,'unused')];
  const paths=Object.fromEntries(rows.map(r=>[r.id.split(' ')[1],{get:{operationId:r.operationId,tags:r.tags}}]));
  const policy=[a,'GET /v1/preferences/convert_to_primary'];
  return {document:{info:{version:'v6.7.8'},paths},ledger:{schemaVersion:'v6.7.8',nativeInventoryComplete:false,nativeInventoryEvidence:'Not walked',operations:rows,capabilities:[{id:'account',title:'Accounts',status:'Verification required',task:'P4',operations:[a],evidenceLevel:'static',evidence:['source.ts'],nativeUI:'not walked',reason:'Test fixture',remaining:'Verify'}]},policy,documented:[...policy],serverCalls:[c],exists:()=>true};
}
function rejects(mutator,pattern){const f=fixture();mutator(f);assert.throws(()=>validate(f),pattern);}
test('development gate accepts complete inventory with pending status, exact alias and server-only operation',()=>assert.deepEqual(validate(fixture()),{operations:4,browser:2,server:1,capabilities:1}));
test('rejects newly documented operation absent from ledger',()=>rejects(f=>{f.document.paths['/v1/new']={get:{operationId:'new',tags:[]}};},/Schema \/ ledger/));
test('rejects removed schema operation',()=>rejects(f=>{delete f.document.paths['/v1/accounts'];},/Schema \/ ledger/));
test('rejects duplicate operation and capability identities',()=>{rejects(f=>f.ledger.operations.push(f.ledger.operations[0]),/Duplicate ledger operation/);rejects(f=>f.ledger.capabilities.push(f.ledger.capabilities[0]),/Duplicate capability/);});
test('rejects invalid status, missing evidence, missing closure task and unsupported implementation claims',()=>{rejects(f=>f.ledger.operations[0].status='Unknown',/Invalid status/);rejects(f=>f.exists=()=>false,/Missing evidence file/);rejects(f=>f.ledger.operations[0].task='',/Missing .* task/);rejects(f=>f.ledger.operations[0].status='Implemented',/Implemented without backend evidence/);});
test('rejects mismatched documentation and untracked policy route',()=>{rejects(f=>f.documented.pop(),/Proxy policy \/ documentation/);rejects(f=>{f.policy.push('GET /v1/accounts/{id}/transactions');f.documented.push('GET /v1/accounts/{id}/transactions');},/Untracked proxy route/);});
test('rejects undocumented policy route and wrong mapping',()=>{rejects(f=>{f.policy.push('POST /v1/unknown');f.documented.push('POST /v1/unknown');},/Policy route absent from schema/);rejects(f=>f.ledger.operations[0].policy=f.policy[1],/Policy mapping mismatch/);});
test('rejects unauthorized operation and invalid server-only evidence',()=>{rejects(f=>f.ledger.operations[0].policy='GET /v1/accounts/1',/Not authorized/);rejects(f=>f.serverCalls=[],/Server call not found/);rejects(f=>f.ledger.operations[2].evidence=['source.ts'],/Missing server call evidence/);});
test('rejects capability references absent from schema',()=>rejects(f=>f.ledger.capabilities[0].operations=['GET /v1/unknown'],/Unknown capability operation/));
test('rejects changed operation ID and tags',()=>{rejects(f=>f.ledger.operations[0].operationId='changed',/Operation ID drift/);rejects(f=>f.ledger.operations[0].tags=['changed'],/Tag drift/);});
test('final gate blocks unfinished native walk and pending statuses',()=>{rejects(f=>f.final=true,/Native UI inventory incomplete/);rejects(f=>{f.final=true;f.ledger.nativeInventoryComplete=true;},/Unresolved parity rows/);});
test('final gate accepts resolved rows with evidence and recorded dispositions',()=>{const f=fixture();f.final=true;f.ledger.nativeInventoryComplete=true;f.ledger.nativeInventoryEvidence='Synthetic native UI observations';for(const r of [...f.ledger.operations,...f.ledger.capabilities]){r.status='Implemented';r.evidenceLevel='live-tested';}f.ledger.operations[3].status='Excluded';f.ledger.operations[3].decision='Synthetic owner decision';f.ledger.capabilities[0].nativeUI='Synthetic observed accounts page';assert.equal(validate(f).operations,4);});
test('requires disposition evidence before exclusion or linking out',()=>rejects(f=>f.ledger.operations[3].status='Excluded',/Missing .* disposition evidence/));
test('generated report is deterministic and documents incomplete native inventory',()=>{const f=fixture();assert.equal(report(f.ledger),report(f.ledger));assert.match(report(f.ledger),/Native UI inventory complete: \*\*no\*\*/);assert.deepEqual(documentedRoutes('| GET | `/v1/accounts` | Caller |\r\n| POST | `/v1/accounts` | Caller |\r\n'),['GET /v1/accounts','POST /v1/accounts']);});
