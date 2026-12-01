import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root=fileURLToPath(new URL('../lib/firefly/',import.meta.url));
function setup(){
  const groups=[{id:'1',splits:[{journalId:'101',type:'withdrawal',reconciled:false},{journalId:'102',type:'withdrawal',reconciled:false}]},{id:'2',splits:[{journalId:'201',type:'deposit',reconciled:false}]}];
  const type={id:'3',type:'link_types',attributes:{name:'Paid',inward:'is (partially) paid for by',outward:'(partially) pays for'}};
  const links=[],calls=[];let ignoreCreate=false,ignoreDelete=false;
  const row=(id,attrs)=>({id,type:'transactionLinks',attributes:attrs});
  const page=items=>({data:items,meta:{pagination:{total:items.length,count:items.length,per_page:50,current_page:1,total_pages:1}}});
  const response=(data,status=200)=>({data,response:{ok:status>=200&&status<300,status}});
  const client={GET:async(path,o)=>{calls.push(['GET',path,o.params?.path?.id]);const id=o.params?.path?.id;if(path==='/v1/link-types')return response(page([type]));if(path==='/v1/transaction-journals/{id}/links')return response(page(links.filter(l=>[l.attributes.inward_id,l.attributes.outward_id].includes(id))));if(path==='/v1/transaction-links/{id}'){const link=links.find(l=>l.id===id);return link?response({data:link}):response(undefined,404);}throw Error('Unexpected GET '+path);},POST:async(path,{body})=>{calls.push(['POST',path,body]);const link=row('50',{...body,notes:body.notes??null});if(!ignoreCreate)links.push(link);return response({data:link});},DELETE:async(path,o)=>{calls.push(['DELETE',path,o.params.path.id]);const i=links.findIndex(l=>l.id===o.params.path.id);if(i>=0&&!ignoreDelete)links.splice(i,1);return response(undefined,204);}};
  const modules=new Map();
  function load(file){
    if(file===resolve(root,'client.ts'))return {createFireflyClient:()=>client};
    if(file===resolve(root,'transactions-api.ts'))return {loadTransaction:async id=>structuredClone(groups.find(g=>g.id===id))};
    if(file===resolve(root,'accounts-api.ts'))return {AccountApiError:class extends Error{constructor(status){super('API failure');this.status=status;}}};
    if(modules.has(file))return modules.get(file).exports;
    const result=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(result.diagnostics.length,0);
    const mod={exports:{}};modules.set(file,mod);
    new Function('require','module','exports',result.outputText)(name=>{assert.ok(name.startsWith('.'));return load(resolve(dirname(file),name+'.ts'));},mod,mod.exports);return mod.exports;
  }
  const model=load(resolve(root,'transaction-links-model.ts')),api=load(resolve(root,'transaction-links-api.ts'));
  return {model,api,groups,links,calls,type:model.mapLinkType(type),current:{groupId:'1',journalId:'102'},target:{groupId:'2',journalId:'201'},ignoreCreate:()=>{ignoreCreate=true;},ignoreDelete:()=>{ignoreDelete=true;}};
}
test('resource mappers validate IDs, notes and both directions',()=>{const {model,type}=setup();assert.equal(type.inward,'is (partially) paid for by');const l=model.mapTransactionLink({type:'transaction_links',id:'9',attributes:{link_type_id:'3',inward_id:'102',outward_id:'201',notes:null}});assert.deepEqual(model.relatedJournal(l,'102'),{other:'201',direction:'inward'});assert.deepEqual(model.relatedJournal(l,'201'),{other:'102',direction:'outward'});assert.throws(()=>model.relatedJournal(l,'101'));for(const id of ['0','1e2',null,12])assert.throws(()=>model.linkId(id));});
test('direction is explicit and group IDs are not sent as journal IDs',()=>{const {model,current,target,type}=setup();assert.deepEqual(model.linkBody(current,target,type,'outward',' note ',[]),{link_type_id:'3',inward_id:'201',outward_id:'102',notes:'note'});assert.throws(()=>model.linkBody(current,{groupId:'1',journalId:'101'},type,'inward','',[]));});
test('create reads back both journals and never writes to transactions',async()=>{const {api,current,target,type,calls,links}=setup();await api.createTransactionLink(current,target,type,'inward','note');assert.deepEqual(calls.filter(c=>c[0]==='POST'),[['POST','/v1/transaction-links',{link_type_id:'3',inward_id:'102',outward_id:'201',notes:'note'}]]);assert.equal(links.length,1);assert.ok(calls.some(c=>c[0]==='GET'&&c[2]==='201'));assert.deepEqual(await api.loadJournalLinks('101'),[]);});
test('duplicate link, including reversed direction, is rejected before a second POST',async()=>{const {api,current,target,type,calls}=setup();await api.createTransactionLink(current,target,type,'inward','');await assert.rejects(api.createTransactionLink(current,target,type,'outward',''),/already linked/);assert.equal(calls.filter(c=>c[0]==='POST').length,1);});
test('fresh group checks reject reconciled sibling and missing selected journal before write',async()=>{for(const change of [g=>{g.splits[0].reconciled=true;},g=>{g.splits.pop();}]){const {api,current,target,type,groups,calls}=setup();change(groups[0]);await assert.rejects(api.createTransactionLink(current,target,type,'inward',''));assert.equal(calls.filter(c=>c[0]==='POST').length,0);}});
test('ignored create fails read-back without retrying POST',async()=>{const {api,current,target,type,calls,ignoreCreate}=setup();ignoreCreate();await assert.rejects(api.createTransactionLink(current,target,type,'inward',''));assert.equal(calls.filter(c=>c[0]==='POST').length,1);});
test('remove verifies link ID and both endpoints then deletes only that link',async()=>{const {api,current,target,type,calls,links}=setup();await api.createTransactionLink(current,target,type,'inward','');const [link]=await api.loadJournalLinks(current.journalId);await api.removeTransactionLink(current,target,link);assert.deepEqual(calls.filter(c=>c[0]==='DELETE'),[['DELETE','/v1/transaction-links/{id}','50']]);assert.equal(links.length,0);});
test('changed link or ignored delete is not reported successful',async()=>{const {api,current,target,type,calls,links,ignoreDelete}=setup();await api.createTransactionLink(current,target,type,'inward','');const [link]=await api.loadJournalLinks(current.journalId);links[0].attributes.notes='changed';await assert.rejects(api.removeTransactionLink(current,target,link));assert.equal(calls.filter(c=>c[0]==='DELETE').length,0);ignoreDelete();await assert.rejects(api.removeTransactionLink(current,target,(await api.loadJournalLinks(current.journalId))[0]));assert.equal(calls.filter(c=>c[0]==='DELETE').length,1);});
