import {describe,it,expect} from "vitest";
import {evaluateWorth,mapDatedBalance,nativeBreakdown,nativeSummaryRows,netWorthEntries} from "../lib/firefly/combined-net-worth-model";
import {mapSummary} from "../lib/firefly/mappers/dashboard";
import {allowedOperation} from "../lib/firefly/proxy";
const date="2026-11-28";
const account=(id:string,code:string,balance:unknown,overrides:Record<string,unknown>={})=>mapDatedBalance({type:"accounts",id,attributes:{type:"asset",active:true,currency_code:code,current_balance:balance,current_balance_date:`${date}T00:00:00+08:00`,...overrides}});
const rows=mapSummary({"net-worth-in-USD":{currency_code:"USD",currency_decimal_places:2,monetary_value:"100.00"},"net-worth-in-PHP":{currency_code:"PHP",currency_decimal_places:2,monetary_value:"1000.00"},"net-worth-in-EUR":{currency_code:"EUR",currency_decimal_places:2,monetary_value:"-5.00"},"earned-in-PHP":{currency_code:"PHP",currency_decimal_places:2,monetary_value:"12.00"}});
describe("T4A.3 native net worth by currency",()=>{
  it("shows each server-reported native net worth without merging",()=>{const s=evaluateWorth(rows,null,false,date);expect(s.mode).toBe("native");expect(netWorthEntries(s.rows,"PHP").map(r=>[r.currency.code,r.value])).toEqual([["PHP","1000.00"],["EUR","-5.00"],["USD","100.00"]]);});
  it("keeps historical currencies even if no longer enabled",()=>{expect(netWorthEntries(rows,"PHP").map(r=>r.currency.code)).toContain("EUR");});
  it("does not invent a zero for unreported currencies or include income as net worth",()=>{expect(netWorthEntries(rows,"JPY")).toHaveLength(3);expect(netWorthEntries([])).toEqual([]);});
  it("preserves missing exact values rather than substituting zero",()=>{const r=mapSummary({"net-worth-in-USD":{currency_code:"USD",monetary_value:12}});expect(netWorthEntries(r)[0].value).toBeNull();});
  it("withholds converted and uncertain native summaries",()=>{expect(nativeSummaryRows(rows,true)).toEqual([]);expect(nativeSummaryRows(rows,null)).toEqual([]);expect(evaluateWorth(rows,null,true,date).mode).toBe("converted");expect(evaluateWorth(rows,null,null,date).mode).toBe("unknown");});
  it("shows distinct native account balance fallback, not converted fields",()=>{const s=evaluateWorth(rows,[account("1","USD","100.00",{pc_current_balance:"5800"}),account("2","PHP","1000.00")],true,date);expect(s.rows).toEqual([]);expect(s.nativeBalances).toEqual([{code:"PHP",value:"1000"},{code:"USD",value:"100"}]);});
  it("does not include inactive or nonfinancial accounts in balance fallback",()=>{expect(nativeBreakdown([account("1","USD","100"),account("2","USD","999",{active:false}),account("3","USD","999",{type:"expense"})],date).nativeBalances).toEqual([{code:"USD",value:"100"}]);});
  it("excludes the internal cash counterparty but includes an ordinary cash wallet asset",()=>{expect(nativeBreakdown([account("1","USD","100",{account_role:"cashWalletAsset"}),account("2","USD","-100",{type:"cash"}),account("3","USD","999",{type:"Cash account"})],date).nativeBalances).toEqual([{code:"USD",value:"100"}]);});
  it("does not count duplicate accounts or incomplete dates as valid",()=>{const a=account("1","USD","100");expect(nativeBreakdown([a,a],date)).toEqual({nativeBalances:[],nativeComplete:false});expect(nativeBreakdown([account("1","USD","100",{current_balance_date:"2026-11-27"}),account("2","USD","25")],date)).toEqual({nativeBalances:[{code:"USD",value:null}],nativeComplete:false});});
  it("preserves precision and negative balances in same-currency fallback totals",()=>{expect(nativeBreakdown([account("1","USD","9007199254740993.12"),account("2","USD","-0.11")],date).nativeBalances[0].value).toBe("9007199254740993.01");});
  it("withholds every subtotal when an active account has unrecognized type or unknown currency",()=>{
    for(const overrides of [{type:"new-type"},{currency_code:null},{currency_code:""}])expect(nativeBreakdown([account("1","USD","100"),account("2","PHP","5",overrides)],date)).toEqual({nativeBalances:[],nativeComplete:false});
  });
  it("keeps only known complete currencies and does not subtract liabilities twice",()=>{
    expect(nativeBreakdown([account("1","PHP","100",{include_net_worth:false}),account("2","PHP","-25",{type:"loan",liability_direction:"debit"}),account("3","PHP","10",{type:"loan",liability_direction:"credit"}),account("4","USD",null),account("5","USD","50")],date)).toEqual({nativeBalances:[{code:"PHP",value:"85"},{code:"USD",value:null}],nativeComplete:false});
  });
  it("withholds a known currency for malformed timestamps or unknown active status",()=>{
    for(const overrides of [{current_balance_date:date+"invalid"},{active:null}])expect(nativeBreakdown([account("1","USD","100",overrides)],date)).toEqual({nativeBalances:[{code:"USD",value:null}],nativeComplete:false});
  });
  it("blocks exchange-rate routes and keeps only the conversion preference read",()=>{for(const method of ["GET","POST","PUT","DELETE"])expect(allowedOperation(["exchange-rates","USD","PHP",date],method)).toBe(false);expect(allowedOperation(["preferences","convert_to_primary"],"GET")).toBe(true);expect(allowedOperation(["preferences","convert_to_primary"],"PUT")).toBe(false);expect(allowedOperation(["preferences","anything_else"],"GET")).toBe(false);});
});
