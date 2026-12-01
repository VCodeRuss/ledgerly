import { http, HttpResponse } from "msw";
import { demoRecurrences } from "./recurrence-fixtures";
import fixtures from "./fixtures.json";
import history from "./account-history.json";
import { demoSummary, demoCategoryInsight } from "./dashboard-fixtures";
import { demoTotal } from "./report-fixtures";
import { compareDecimal, absoluteDecimal } from "../lib/money/decimal";

export const demoOrigin = "https://ledgerly.invalid/api/v1";
const resources = {
  budgets: fixtures.budgets,
  bills: fixtures.bills,
  "piggy-banks": fixtures["piggy-banks"],
};

function pageOf<T>(rows: T[], request: Request) {
  const query = new URL(request.url).searchParams;
  const positive = (key: string, fallback: number) => {
    const value = Number(query.get(key) ?? fallback);
    return Number.isSafeInteger(value) && value > 0 ? value : fallback;
  };
  const limit = Math.min(positive("limit", 50), 100);
  const page = positive("page", 1);
  const data = rows.slice((page - 1) * limit, page * limit);
  return HttpResponse.json({ data, meta: { pagination: {
    total: rows.length, count: data.length, per_page: limit,
    current_page: page, total_pages: Math.ceil(rows.length / limit),
  } } });
}

// Demo search is intentionally limited to operators emitted by Ledgerly.
const names = [...new Set(fixtures.transactions.flatMap(t => t.attributes.transactions.map(s => s.category_name).filter((v): v is string => typeof v === "string" && !!v)))].sort();
const categoryRows = names.map((name, i) => ({ type: "categories", id: String(i + 1), attributes: { name } }));
const tagNames: string[] = [...new Set<string>(fixtures.transactions.flatMap(t => t.attributes.transactions.flatMap(s => s.tags)))];
const standardTransactions = fixtures.transactions.map(t => ({...t, attributes: {...t.attributes, transactions: t.attributes.transactions.map(s => ({...s, category_id: categoryRows.find(c => c.attributes.name === s.category_name)?.id ?? null}))}}));
// Opt-in load test only. Normal demo fixtures remain unchanged.
export function makeStressRows(count = 1000) {
  return Array.from({length:count}, (_,i) => {
    const source = standardTransactions[i % standardTransactions.length];
    return {...source,id:String(100000+i),attributes:{...source.attributes,transactions:source.attributes.transactions.map((split,j)=>({...split,transaction_journal_id:`${100000+i}${String(j).padStart(3,"0")}`}))}};
  });
}
const demoTransactions = process.env.DEMO_TRANSACTION_STRESS === "1" ? makeStressRows() : standardTransactions;
function queryTerms(query: string) {
  const terms = [...query.matchAll(/([a-z_]+):("(?:[^"\\]|\\.)*"|[^\s]+)/g)];
  return terms.map(match => [match[1], match[2].startsWith('"') ? JSON.parse(match[2]) as string : match[2]] as const);
}
function matchingTransactions(request: Request, search: boolean) {
  const q = new URL(request.url).searchParams;
  const terms = search ? queryTerms(q.get("query") ?? "") : [];
  return demoTransactions.filter(t => t.attributes.transactions.some(s => {
    const day = s.date.slice(0, 10);
    if (q.get("start") && day < q.get("start")!) return false;
    if (q.get("end") && day > q.get("end")!) return false;
    return terms.every(([key, value]) => {
      switch (key) {
        case "description_contains": return s.description.toLowerCase().includes(value.toLowerCase());
        case "description_is": return s.description.toLowerCase()===value.toLowerCase();
        case "notes_contains": return String((s as {notes?:string|null}).notes??"").toLowerCase().includes(value.toLowerCase());
        case "internal_reference_is": return String((s as {internal_reference?:string|null}).internal_reference??"").toLowerCase()===value.toLowerCase();
        case "external_id_is": return String((s as {external_id?:string|null}).external_id??"").toLowerCase()===value.toLowerCase();
        case "account_id": return s.source_id === value || s.destination_id === value;
        case "category_is": return s.category_name === value;
        case "tag_is": return (s.tags as string[]).includes(value);
        case "type": return s.type === value;
        case "currency_is": return s.currency_code === value;
        case "amount_more": return compareDecimal(absoluteDecimal(s.amount), value) >= 0;
        case "amount_less": return compareDecimal(absoluteDecimal(s.amount), value) <= 0;
        case "date_after": return day >= value;
        case "date_before": return day <= value;
        default: return false;
      }
    });
  }));
}

const demoRuleGroup={type:"rule-groups",id:"1",attributes:{title:"Everyday organization",description:"Categorize everyday transactions.",order:1,active:true}};
const demoRule={type:"rules",id:"1",attributes:{title:"Classify groceries",description:"Categorize grocery expenses.",rule_group_id:"1",order:1,active:true,strict:true,stop_processing:false,trigger:"manual-activation",triggers:[{type:"description_contains",value:"Groceries",order:1,active:true,prohibited:false,stop_processing:false}],actions:[{type:"set_category",value:"Groceries",order:1,active:true,stop_processing:false}]}};
export const handlers = [
  http.get(`${demoOrigin}/preferences/convert_to_primary`,()=>HttpResponse.json({data:{type:"preferences",id:"1",attributes:{name:"convert_to_primary",data:false}}})),
  http.get(`${demoOrigin}/rule-groups`, ({request})=>pageOf([demoRuleGroup],request)),
  http.get(`${demoOrigin}/rules`, ({request})=>pageOf([demoRule],request)),
  http.get(`${demoOrigin}/rules/1`, ()=>HttpResponse.json({data:demoRule})),
  http.get(`${demoOrigin}/rules/1/test`, ({request})=>pageOf(matchingTransactions(request,false).filter(t=>t.attributes.transactions.some(s=>s.description.toLowerCase().includes("groceries"))),request)),
  http.get(`${demoOrigin}/recurrences`, ({request}) => pageOf(demoRecurrences,request)),
  http.get(`${demoOrigin}/recurrences/:id`, ({params}) => { const row=demoRecurrences.find(r=>r.id===params.id); return row?HttpResponse.json({data:row}):HttpResponse.json({message:"Recurrence not found"},{status:404}); }),
  http.get(`${demoOrigin}/insight/income/total`, ({request}) => HttpResponse.json(demoTotal(request,"earned"))),
  http.get(`${demoOrigin}/insight/expense/total`, ({request}) => HttpResponse.json(demoTotal(request,"spent"))),
  http.get(`${demoOrigin}/summary/basic`, ({request}) => HttpResponse.json(demoSummary(request))),
  http.get(`${demoOrigin}/insight/expense/category`, ({request}) => HttpResponse.json(demoCategoryInsight(request,false))),
  http.get(`${demoOrigin}/insight/expense/no-category`, ({request}) => HttpResponse.json(demoCategoryInsight(request,true))),
  http.get(`${demoOrigin}/transactions`, ({request}) => pageOf(matchingTransactions(request, false), request)),
  http.get(`${demoOrigin}/search/transactions`, ({request}) => pageOf(matchingTransactions(request, true), request)),
  http.get(`${demoOrigin}/transactions/:id`, ({params}) => { const row = demoTransactions.find(t => t.id === params.id); return row ? HttpResponse.json({data: row}) : HttpResponse.json({message: "Transaction not found"}, {status: 404}); }),
  http.get(`${demoOrigin}/categories`, ({request}) => pageOf(categoryRows, request)),
  http.get(`${demoOrigin}/tags`, ({request}) => pageOf(tagNames.map((tag,i) => ({type:"tags",id:String(i+1),attributes:{tag}})),request)),
  http.get(`${demoOrigin}/accounts`, ({ request }) => {
    const query = new URL(request.url).searchParams;
    const date = query.get("date");
    const snapshots = date ? (history as Record<string, Record<string, string>>)[date] : undefined;
    const rows = fixtures.accounts.map(account => date ? { ...account, attributes: { ...account.attributes, current_balance: snapshots?.[account.id] ?? null, current_balance_date: date, pc_current_balance: null, primary_currency_code: "USD", virtual_balance: "0" } } : account);
    return pageOf(rows.filter(account => query.get("active") === null || String(account.attributes.active) === query.get("active")), request);
  }),
  http.get(`${demoOrigin}/search/accounts`, ({ request }) => {
    const name = (new URL(request.url).searchParams.get("query") ?? "").toLowerCase();
    return pageOf(fixtures.accounts.filter(a => a.attributes.name.toLowerCase().includes(name)), request);
  }),
  http.get(`${demoOrigin}/accounts/:id`, ({ params, request }) => {
    const account = fixtures.accounts.find(a => a.id === params.id);
    if (!account) return HttpResponse.json({ message: "Account not found" }, { status: 404 });
    const date = new URL(request.url).searchParams.get("date");
    const snapshot = date ? (history as Record<string, Record<string, string>>)[date]?.[account.id] : undefined;
    return HttpResponse.json({ data: date ? { ...account, attributes: { ...account.attributes, current_balance: snapshot ?? null, current_balance_date: date, pc_current_balance: null } } : account });
  }),
  http.get(`${demoOrigin}/accounts/:id/transactions`, ({ params, request }) => {
    if (!fixtures.accounts.some(a => a.id === params.id)) return HttpResponse.json({ message: "Account not found" }, { status: 404 });
    const q = new URL(request.url).searchParams;
    if (q.get("start") && q.get("end") && q.get("start")! >= q.get("end")!) return HttpResponse.json({ message: "The end date must be after the start date." }, { status: 422 });
    return pageOf(fixtures.transactions.filter(t => t.attributes.transactions.some(s => {
      const day = s.date.slice(0,10);
      return (s.source_id === params.id || s.destination_id === params.id) && (!q.get("start") || day >= q.get("start")!) && (!q.get("end") || day <= q.get("end")!);
    })), request);
  }),
  http.get(`${demoOrigin}/currencies`, ({ request }) => pageOf([{ type: "currencies", id: "1", attributes: { code: "USD", name: "US Dollar", symbol: "$", decimal_places: 2, enabled: true, primary: true } }], request)),
  ...Object.entries(resources).map(([path, rows]) =>
    http.get(`${demoOrigin}/${path}`, ({ request }) => pageOf<unknown>(rows, request)),
  ),
  http.get(`${demoOrigin}/bills/:id/transactions`, ({params,request}) => {
    if (!fixtures.bills.some(b=>b.id===params.id)) return HttpResponse.json({message:"Subscription not found"},{status:404});
    return pageOf(standardTransactions.filter(t=>t.attributes.transactions.some(s=>s.bill_id===params.id)),request);
  }),
  http.get(`${demoOrigin}/budgets/:id/limits`, ({ params, request }) => {
    const id = String(params.id);
    if (!Object.hasOwn(fixtures.limits, id)) {
      return HttpResponse.json({ message: "Budget not found" }, { status: 404 });
    }
    return pageOf(fixtures.limits[id as keyof typeof fixtures.limits], request);
  }),
];
