import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { parse } from 'yaml';
import { validate, documentedRoutes, report } from './parity-core.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFileSync(resolve(root,p),'utf8');
const exists=p=>!isAbsolute(p)&&!relative(root,resolve(root,p)).startsWith('..')&&existsSync(resolve(root,p));
const ast=p=>ts.createSourceFile(p,read(p),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
function walk(node,fn){fn(node);ts.forEachChild(node,n=>walk(n,fn));}
// Read the exact exported policy array, rather than matching arbitrary strings/comments.
const policy=[];let declarations=0;
walk(ast('lib/firefly/proxy.ts'),n=>{
  if(!ts.isVariableDeclaration(n)||n.name.getText()!=='reviewedProxyOperations')return;
  declarations++;const init=n.initializer;
  assert.ok(init&&ts.isCallExpression(init)&&init.expression.getText()==='Object.freeze','Unexpected policy declaration');
  let array=init.arguments[0];if(ts.isAsExpression(array))array=array.expression;
  assert.ok(ts.isArrayLiteralExpression(array),'Policy must be literal reviewed operations');
  for(const element of array.elements){assert.ok(ts.isStringLiteral(element),'Nonliteral policy entry');policy.push(element.text);}
});assert.equal(declarations,1,'Expected one reviewedProxyOperations declaration');
const serverCalls=[];
walk(ast('lib/firefly/connection.ts'),n=>{
  if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.expression.getText()==='client'&&/^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|TRACE)$/.test(n.expression.name.text)){
    assert.ok(n.arguments[0]&&ts.isStringLiteral(n.arguments[0]),'Unreviewed dynamic server path');serverCalls.push(`${n.expression.name.text} ${n.arguments[0].text}`);
  }
});
const args=process.argv.slice(2); assert.ok(args.every(a=>['--write','--final'].includes(a)),'Unknown option');
const document=parse(read('lib/firefly/generated/firefly-v6.7.8.yaml'));
const ledger=JSON.parse(read('docs/parity-ledger.json'));
const result=validate({document,ledger,policy,documented:documentedRoutes(read('docs/PROXY-ALLOWLIST.md')),serverCalls,exists,final:args.includes('--final')});
const generated=report(ledger);
if(args.includes('--write'))writeFileSync(resolve(root,'docs/PARITY-LEDGER.md'),generated);
else assert.equal(read('docs/PARITY-LEDGER.md').replaceAll('\r\n','\n'),generated,'Generated ledger stale: npm run check:parity -- --write');
console.log(`Parity inventory integrity: ${result.operations} schema operations, ${result.browser} browser routes, ${result.server} server-only calls, ${result.capabilities} capability rows.`);
console.log(`Native UI walk: ${ledger.nativeInventoryComplete?'recorded complete':'pending'}. ${args.includes('--final')?'Final gate passed.':'Development integrity only; not proof of full parity.'}`);
