import { demoSummary } from "./dashboard-fixtures";
/** Mock-only representation of the existing fictional summary data. */
export function demoTotal(request:Request,metric:"earned"|"spent") {
  return Object.values(demoSummary(request)).filter(r=>r.key===`${metric}-in-${r.currency_code}`).map(r=>({currency_code:r.currency_code,currency_id:r.currency_id,difference:r.monetary_value}));
}
