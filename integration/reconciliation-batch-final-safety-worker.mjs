// Child process for the guarded final safety test. No upstream PAT is supplied.
import {createRequire} from 'node:module';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
let service;
if(!process.send||process.argv.length!==3)throw Error('Use guarded parent runner');
process.on('message',async message=>{
  const {id,init,input}=message;
  try{
    if(init){
      assert.equal(service,undefined);
      const {createProductionBatchService}=require(join(process.argv[2],'lib/firefly/reconciliation-production-service.js'));
      process.env.FIREFLY_URL=init.session.base;
      process.env.DEMO='0';
      service=createProductionBatchService(init.account,{session:init.session,store:init.store,ownerSecret:init.ownerSecret,enabled:()=>true});
      process.send({id,value:{ready:true,pid:process.pid}});return;
    }
    assert.equal(typeof service,'function');
    const value=await service(input);
    process.send({id,value});
  }catch(e){process.send({id,error:e?.code==='EEXIST'&&String(e.path).endsWith('ledgerly-mutation.lock')?'mutation-lock-held':'blocked'});}
});
