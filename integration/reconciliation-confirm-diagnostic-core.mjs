// Diagnostic only: no write transport or authorization path.
import assert from 'node:assert/strict';
export function differingFields(a,b,path='') {
  if (Object.is(a,b)) return [];
  if (a && b && typeof a==='object' && typeof b==='object' && Array.isArray(a)===Array.isArray(b)) {
    return [...new Set([...Object.keys(a),...Object.keys(b)])].sort().flatMap(k=>{
      // Never include values or arbitrary keys in the diagnostic.
      const key=/^[a-zA-Z_][a-zA-Z0-9_]*$|^\d+$/.test(k)?k:'[other]';
      const p=path?`${path}.${key}`:key;
      return Object.hasOwn(a,k)&&Object.hasOwn(b,k)?differingFields(a[k],b[k],p):[p];
    });
  }
  return [path||'[root]'];
}
export function endpointDates(rows){
  return rows.map(r=>({id:/^[1-9]\d*$/.test(r.id)?r.id:null,currentBalanceDate:typeof r.attributes.current_balance_date==='string'&&/^\d{4}-\d{2}-\d{2}T[0-9:+.\-Z]+$/.test(r.attributes.current_balance_date)?r.attributes.current_balance_date:null}));
}
export function readOnlyFetch(base,fetcher=fetch){
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+\/api$/);
  return req=>{
    assert.equal(req.method,'GET','Diagnostic transport refused non-GET');
    assert.equal(req.body,null,'Diagnostic transport refused body');
    assert.ok(req.url.startsWith(`${base}/v1/`),'Diagnostic transport refused destination');
    return fetcher(req,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  };
}
export function validateFailedResume(r,scope){
  assert.equal(r.kind,'M3.2e resumed disposable guarded browser apply');assert.equal(r.version,'6.7.8');assert.deepEqual(r.scope,scope);assert.equal(r.run,scope.run);
  assert.equal(r.checkpoint,'compare-selected-flag-only');assert.equal(r.passed,false);assert.equal(r.browserPassed,false);assert.equal(r.reservationVerified,false);assert.equal(r.evidencePreserved,true);assert.equal(r.originalFixturePreserved,true);assert.deepEqual(r.setup,[]);
  assert.ok(r.before&&r.after);assert.deepEqual(r.before,r.after);assert.deepEqual(r.after.target.attributes.transactions.map(j=>[j.transaction_journal_id,j.reconciled]),[[scope.journal,false],[scope.sibling,false]]);
}
export const safeReason=r=>['invalid-request','unsupported-statement','difference','stale-statement','existing-correction','unsupported-endpoint','stale-detail','read-incomplete','unsupported-group','unverified-associations'].includes(r)?r:null;
