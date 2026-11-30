// Standalone regression, no network. Intentionally fails until the proposed proxy policy is applied.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'..');
const require=createRequire(resolve(root,'package.json'));
const ts=require('typescript');
function load(file){
  const source=readFileSync(file,'utf8');
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const mod={exports:{}};
  const local=createRequire(file);
  // Only resolve actual source files/JSON; no replacement policy or mocked authorization.
  new Function('require','module','exports',js)(name=>name==='./currency-management-model'?load(resolve(dirname(file),'currency-management-model.ts')):local(name),mod,mod.exports);
  return mod.exports;
}
const {allowedOperation,normalizedPath}=load(resolve(root,'lib/firefly/proxy.ts'));
const inventory=JSON.parse(readFileSync(resolve(here,'proxy-audit-inventory.json'),'utf8'));
const actual=inventory.map(row=>({...row,allowed:allowedOperation(normalizedPath(row.path.split('/').slice(1)),row.method),expected:row.callers.length>0}));
// Special cases: literal aliases and methods that must not be forwarded.
const extras=[['DELETE','/v1/accounts/123'],['POST','/v1/recurrences/123/trigger'],['POST','/v1/rule-groups/123/trigger'],['POST','/v1/data/bulk/transactions'],['DELETE','/v1/transactions'],['PUT','/v1/preferences/convert_to_primary'],['GET','/v1/preferences/anything_else'],['GET','/v1/exchange-rates/USD/PHP/2025-01-02'],['GET','/v1/accounts/not-an-id'],['GET','/v1/rules/validate-expression'],['PATCH','/v1/accounts/123']];
const violations=actual.filter(r=>r.allowed!==r.expected);
for(const r of violations)console.log(`${r.allowed?'EXPOSED':'MISSING'} ${r.method} ${r.template}`);
const positive=new Set(actual.filter(r=>r.expected).map(r=>`${r.method} ${r.path}`));
const matrix=[];for(const path of new Set(actual.map(r=>r.path)))for(const method of ['GET','POST','PUT','DELETE','PATCH','HEAD','OPTIONS']){const allowed=allowedOperation(normalizedPath(path.split('/').slice(1)),method);const expected=positive.has(`${method} ${path}`);if(allowed!==expected)matrix.push({method,path,allowed,expected});}
const extraMatrix=matrix.filter(r=>!actual.some(x=>x.method===r.method&&x.path===r.path));
for(const r of extraMatrix)console.log(`${r.allowed?'EXPOSED':'MISSING'} undocumented-method case ${r.method} ${r.path}`);
const badExtras=extras.filter(([method,path])=>allowedOperation(normalizedPath(path.split('/').slice(1)),method));
for(const [method,path] of badExtras)console.log(`EXPOSED extra ${method} ${path}`);
console.log(`Schema cases: ${actual.length}; expected UI operations: ${actual.filter(x=>x.expected).length}; allowed: ${actual.filter(x=>x.allowed).length}; unexpected allowed: ${violations.filter(x=>x.allowed).length}; missing UI: ${violations.filter(x=>!x.allowed).length}`);
console.log(`Method matrix: ${new Set(actual.map(r=>r.path)).size*7} cases; extra mismatches beyond schema cases: ${extraMatrix.length}`);
assert.ok(violations.length===0&&extraMatrix.length===0&&badExtras.length===0,'Runtime proxy exceeds reviewed browser UI surface (see above)');
