// Run only by the guarded parent with a random GET-only relay credential.
import {test} from 'vitest';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import createClient from 'openapi-fetch';
import {loadReconciliationStatement} from '../lib/firefly/reconciliation-api';
import {prepareFlagReview,observeFlagReview,revalidateFlagReview} from '../lib/firefly/reconciliation-preflight-api';
import {sameStatementPreview,samePreflightData,sameUndatedEndpoints} from '../lib/firefly/reconciliation-preflight';
import {shiftDay} from '../lib/firefly/calendar-date';
import {differingFields,endpointDates,readOnlyFetch,safeReason} from './reconciliation-confirm-diagnostic-core.mjs';
test('M3.2 actual preflight functions, GET only',async()=>{
 const {M32_DIAG_BASE:base,M32_DIAG_RELAY_KEY:key,M32_DIAG_OUT:out}=process.env;
 assert.match(key??'',/^[a-f0-9]{64}$/);assert.ok(out);assert.match(base??'',/^http:\/\/127\.0\.0\.1:\d+\/api$/);
 const report={checkpoint:'load-statement',review:null,comparisons:null,revalidation:null,readOnly:true};
 const transport=createClient({baseUrl:base,headers:{Authorization:`Bearer ${key}`,Accept:'application/json'},fetch:readOnlyFetch(base)});
 const client={GET:transport.GET};
 try{
  const request={accountId:'412',range:{start:'2025-06-01',end:'2025-06-30'},today:shiftDay(new Date().toISOString().slice(0,10),-1),statementEndingBalance:'60',selectedJournalIds:['332']};
  const preview=await loadReconciliationStatement(request.accountId,request.range,request.today,undefined,client);
  report.checkpoint='prepare-review';const prepared=await prepareFlagReview(preview,request,undefined,client);
  report.review={status:prepared.status,reason:safeReason(prepared.reason)};
  if(prepared.status!=='review')return;
  const review=prepared.review;
  assert.equal(review.detail.id,'313');assert.deepEqual(review.endpoints.map(e=>e.id),['411','412']);
  report.checkpoint='observe-before-confirm';if(process.env.M32_DIAG_CORRECTED==='1')await new Promise(r=>setTimeout(r,1200));const before=await observeFlagReview(review,client);
  report.comparisons={statement:sameStatementPreview(review.statement,before.statement),detail:samePreflightData(review.detail,before.detail),endpoints:samePreflightData(review.endpoints,before.endpoints),normalizedEndpoints:sameUndatedEndpoints(review.endpoints,before.endpoints),associations:samePreflightData(review.associations,before.associations),endpointFields:differingFields(review.endpoints,before.endpoints),reviewDates:endpointDates(review.endpoints),observedDates:endpointDates(before.endpoints)};
  report.checkpoint='revalidate-review';if(process.env.M32_DIAG_CORRECTED==='1')await new Promise(r=>setTimeout(r,1200));const result=await revalidateFlagReview(review,undefined,client);
  report.revalidation={status:result.status,reason:safeReason(result.reason)};
  report.checkpoint='complete';
 }catch{report.failed=true;}finally{await writeFile(out,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});}
});
