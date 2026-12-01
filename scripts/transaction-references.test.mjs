import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
function load(name,replace=x=>x){
 const source=replace(readFileSync(new URL(`../lib/firefly/${name}.ts`,import.meta.url),'utf8'));
 const result=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal(result.diagnostics.length,0);
 return `data:text/javascript;base64,${Buffer.from(result.outputText).toString('base64')}`;
}
const calendar=load('calendar-date');
const {referenceFields,referenceDateFields,referenceForm,referenceError,referencePatch,validReferenceUrl}=await import(load('transaction-references',s=>s.replace('"./calendar-date"',JSON.stringify(calendar))));
const stored=Object.fromEntries(referenceFields.map(key=>[key,referenceDateFields.includes(key)?'2025-02-03T23:59:59-05:00':key==='external_url'?'https://example.invalid/record':key]));
const timestamp=day=>`${day}T12:00:00+08:00`;
test('blank create omits every optional field',()=>{assert.equal(Object.keys(referenceForm()).length,9);assert.deepEqual(referencePatch(referenceForm(),undefined,timestamp),{});});
test('unchanged date fields do not lose timestamp or timezone',()=>{const draft=referenceForm(stored);assert.equal(draft.due_date,'2025-02-03');assert.deepEqual(referencePatch(draft,stored,()=>{throw Error('untouched dates must not be rewritten');}),{});});
test('new text and valid dates only appear as changed fields',()=>{const draft={...referenceForm(stored),external_id:'new ID',due_date:'2028-02-29'};assert.equal(referenceError(draft,stored),null);assert.deepEqual(referencePatch(draft,stored,timestamp),{external_id:'new ID',due_date:'2028-02-29T12:00:00+08:00'});});
test('each explicit clear is null while other fields are omitted',()=>{for(const key of referenceFields)assert.deepEqual(referencePatch({...referenceForm(stored),[key]:''},stored,timestamp),{[key]:null});});
test('legacy non-http URL and malformed date are not silently rewritten by an unrelated edit',()=>{const legacy={...stored,external_url:'file:///legacy',due_date:'unavailable'};const draft=referenceForm(legacy);assert.equal(referenceError(draft,legacy),null);assert.deepEqual(referencePatch(draft,legacy,timestamp),{});});
test('new URLs accept only absolute HTTP(S) without credentials or whitespace',()=>{for(const value of ['https://example.invalid/a?b=c#d','http://example.invalid'])assert.equal(validReferenceUrl(value),true);for(const value of ['javascript:alert(1)','file:///x','//example.invalid','https://','https://user:secret@example.invalid','https://example.invalid/a b','https://example.invalid\\x'])assert.equal(validReferenceUrl(value),false);assert.equal(referenceError({...referenceForm(),external_url:'javascript:alert(1)'}).field,'external_url');});
test('impossible dates are rejected, including nonleap days',()=>{for(const value of ['2025-02-29','2025-04-31','0000-01-01','2025-01-01T12:00:00Z'])assert.equal(referenceError({...referenceForm(),book_date:value}).field,'book_date');});
