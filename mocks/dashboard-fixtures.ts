// Mock-only summaries of the fictional seed dataset. Never imported by the live API client.
import fixtures from "./fixtures.json";
import { addDecimal, negateDecimal, decimalString } from "../lib/money/decimal";

const snapshots = [
  {date:"2026-09-01",value:"7500.00"}, {date:"2026-09-15",value:"8100.00"}, {date:"2026-09-30",value:"8800.00"},
  {date:"2026-10-15",value:"9100.00"}, {date:"2026-10-30",value:"9525.00"}, {date:"2026-11-06",value:"9186.75"},
  {date:"2026-11-13",value:"11795.15"}, {date:"2026-11-20",value:"11480.53"}, {date:"2026-11-27",value:"11415.28"},
];
function splits(request:Request) {
  const q=new URL(request.url).searchParams, start=q.get("start")??"", end=q.get("end")??"9999-12-31";
  return fixtures.transactions.flatMap<(typeof fixtures.transactions)[number]["attributes"]["transactions"][number]>(t=>t.attributes.transactions).filter(s=>s.date.slice(0,10)>=start&&s.date.slice(0,10)<=end);
}
export function demoSummary(request:Request) {
  const end=new URL(request.url).searchParams.get("end")??"2026-11-28";
  const rows=splits(request);let incoming=decimalString("0"),outgoing=decimalString("0");
  for(const r of rows){if(r.type==="deposit")incoming=addDecimal(incoming,r.amount);if(r.type==="withdrawal")outgoing=addDecimal(outgoing,negateDecimal(r.amount));}
  const snapshot=snapshots.filter(s=>s.date<=end).at(-1)?.value??"0";
  return Object.fromEntries(Object.entries({"net-worth":snapshot,earned:incoming,spent:outgoing,balance:addDecimal(incoming,outgoing)}).map(([metric,value])=>[`${metric}-in-USD`,{key:`${metric}-in-USD`,currency_code:"USD",currency_id:"1",currency_symbol:"$",currency_decimal_places:2,monetary_value:value}]));
}
export function demoCategoryInsight(request:Request, uncategorized:boolean) {
  const groups=new Map<string,string>();
  for(const r of splits(request)){
    if(r.type!=="withdrawal" || (!r.category_name)!==uncategorized)continue;
    const name=r.category_name??"Uncategorized";groups.set(name,addDecimal(groups.get(name)??"0",negateDecimal(r.amount)));
  }
  return [...groups].map(([name,value],i)=>({id:String(i+1),name,currency_code:"USD",currency_id:"1",difference:value}));
}

