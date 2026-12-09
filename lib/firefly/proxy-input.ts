import { validReferenceUrl, referenceDateFields } from "./transaction-references";
import { validDay } from "./calendar-date";
import { currencyActionRoute, isManagedCurrencyCode } from "./currency-management-model";
import { actionTypes, triggerTypes, moments } from "./rules-model";

// This is the current Ledgerly wire contract, NOT the full Firefly store schema.
// A future capability must explicitly extend both the route and input policies.
type Check = (value: unknown) => boolean;
type Fields = Record<string, Check>;
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const text: Check = v => typeof v === "string";
const nonempty: Check = v => typeof v === "string" && v.trim().length > 0;
const flag: Check = v => typeof v === "boolean";
const integer = (min: number, max = Number.MAX_SAFE_INTEGER): Check => v => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const oneOf = (values: readonly string[]): Check => v => typeof v === "string" && values.includes(v);
const nullable = (check: Check): Check => v => v === null || check(v);
const id: Check = v => typeof v === "string" && /^[1-9]\d*$/.test(v);
// Some existing forms support upstream currency codes beyond the three-letter management routes.
const code: Check = v => typeof v === "string" && v.length >= 3 && v.length <= 51 && !/[\s\x00-\x1f\x7f]/.test(v);
const managedCode: Check = v => typeof v === "string" && isManagedCurrencyCode(v);
const decimal: Check = v => typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v);
const positive: Check = v => typeof v === "string" && /^\d+(?:\.\d+)?$/.test(v) && /[1-9]/.test(v);
const day: Check = v => typeof v === "string" && validDay(v);
const dateTime: Check = v => typeof v === "string" && validDay(v.slice(0,10)) && (v.length === 10 || /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(v));
const array = (check: Check, min = 0, max = 10_000): Check => v => Array.isArray(v) && v.length >= min && v.length <= max && v.every(check);
const shape = (fields: Fields, required: string[] = []): Check => v => object(v) && required.every(k=>Object.hasOwn(v,k)) && Object.entries(v).every(([k,x])=>Object.hasOwn(fields,k) && fields[k](x));
const unique = (key: string, check: Check, max = 10_000): Check => v => Array.isArray(v) && array(check,1,max)(v) && new Set(v.map(x=>x[key])).size === v.length;
const ordinary = oneOf(["withdrawal","deposit","transfer"]);
const notes = nullable(text);
const accountMetadata: Fields = {name:nonempty,active:flag,include_net_worth:flag,notes,account_role:oneOf(["defaultAsset","savingAsset","sharedAsset","cashWalletAsset","ccAsset"]),credit_card_type:oneOf(["monthlyFull"]),monthly_payment_date:dateTime,iban:notes,bic:notes,account_number:notes,virtual_balance:decimal,liability_type:oneOf(["loan","debt","mortgage"]),interest:decimal,interest_period:oneOf(["daily","weekly","monthly","quarterly","half-year","yearly"])};
const splitFields: Fields = {date:dateTime,amount:positive,description:nonempty,currency_code:code,source_id:id,source_name:nonempty,destination_id:id,destination_name:nonempty,foreign_currency_code:code,foreign_amount:positive,bill_id:nullable(id),category_name:notes,category_id:nullable(id),budget_id:nullable(id),tags:array(nonempty),notes,internal_reference:notes,external_id:notes,external_url:nullable(validReferenceUrl),...Object.fromEntries(referenceDateFields.map(key=>[key,nullable(dateTime)]))};
const cashNames = {source_name:(v:unknown)=>v===""||nonempty(v),destination_name:(v:unknown)=>v===""||nonempty(v)};
const cashGeometry = (v:Record<string,unknown>) => v.source_name==="" ? v.destination_name===undefined&&v.source_id===undefined&&id(v.destination_id) : v.destination_name==="" ? v.source_name===undefined&&v.destination_id===undefined&&id(v.source_id) : true;
const splitStore = shape({...splitFields,...cashNames,piggy_bank_id:integer(1,2147483647),type:ordinary,reconciled:v=>v===false},["type","date","amount","description","currency_code"]);
const splitCreate: Check = v => splitStore(v) && object(v) && cashGeometry(v) && (v.source_name!==""||v.type==="deposit") && (v.destination_name!==""||v.type==="withdrawal") && (Object.hasOwn(v,"source_id") !== Object.hasOwn(v,"source_name")) && (Object.hasOwn(v,"destination_id") !== Object.hasOwn(v,"destination_name")) && (Object.hasOwn(v,"foreign_amount") === Object.hasOwn(v,"foreign_currency_code")) && (!Object.hasOwn(v,"foreign_currency_code") || v.currency_code !== v.foreign_currency_code);
const splitUpdateShape = shape({...splitFields,...cashNames,transaction_journal_id:id},["transaction_journal_id"]);
const splitUpdate: Check = v => splitUpdateShape(v) && object(v) && cashGeometry(v) && (Object.hasOwn(v,"foreign_amount") === Object.hasOwn(v,"foreign_currency_code")) && (!Object.hasOwn(v,"currency_code") || !Object.hasOwn(v,"foreign_currency_code") || v.currency_code !== v.foreign_currency_code);
const bill: Fields = {name:nonempty,amount_min:positive,amount_max:positive,date:dateTime,repeat_freq:oneOf(["weekly","monthly","quarterly","half-year","yearly"]),skip:integer(0,31),active:flag,notes};
const budget: Fields = {name:nonempty,active:flag,fire_webhooks:flag};
const limit: Fields = {amount:positive,start:day,end:day,currency_code:code,notes,fire_webhooks:flag};
const goalAccounts = unique("account_id",shape({account_id:id,current_amount:decimal},["account_id","current_amount"]));
const goalMetadata: Fields = {name:nonempty,target_amount:positive,start_date:day,target_date:nullable(day)};
const recurrenceTemplate: Fields = {description:nonempty,amount:positive,source_id:id,destination_id:id,category_id:id};
const repetition = shape({type:oneOf(["daily","weekly","monthly","ndom","yearly"]),moment:text,skip:integer(0,31),weekend:integer(1,4)},["type","moment","skip","weekend"]);
const recurrence: Fields = {title:nonempty,notes:text,active:flag,apply_rules:flag,first_date:day,repeat_until:nullable(day),repetitions:array(repetition,1,1)};
const clause = {value:text,active:flag,stop_processing:flag,order:integer(1)};
const ruleLogic: Fields = {trigger:oneOf(moments),strict:flag,triggers:array(shape({...clause,type:oneOf(triggerTypes),prohibited:flag},["type","value","active","stop_processing","order","prohibited"]),1),actions:array(shape({...clause,type:oneOf(actionTypes)},["type","value","active","stop_processing","order"]),1)};
const rule: Fields = {title:nonempty,description:text,active:flag,stop_processing:flag,...ruleLogic};
const group = shape({title:nonempty,description:notes,active:flag},["title","active"]);
const category = shape({name:nonempty,notes,color:notes},["name"]);
const tag = shape({tag:nonempty,description:notes},["tag"]);
const transactionFlags: Fields = {group_title:notes,apply_rules:flag,fire_webhooks:flag};

function bodylessAction(path: string[], method: string): boolean {
  return method === "POST" && (currencyActionRoute(path) || path.length === 3 && path[0] === "rules" && path[2] === "trigger");
}
function bodyPolicy(path: string[], method: string): Check | undefined {
  if (method !== "POST" && method !== "PUT" || bodylessAction(path,method)) return undefined;
  const creating = method === "POST";
  switch (path[0]) {
    case "accounts": return creating ? shape({...accountMetadata,type:oneOf(["asset","expense","revenue","liability"]),currency_code:managedCode,opening_balance:decimal,opening_balance_date:dateTime,liability_direction:oneOf(["credit","debit"])},["name","type","currency_code","active","include_net_worth"]) : shape({...accountMetadata,order:integer(0)},["name","active","include_net_worth"]);
    case "bills": return shape(creating?{...bill,currency_code:code}:bill,["name","amount_min","amount_max","date","repeat_freq","skip","active",...(creating?["currency_code"]:[])]);
    case "budgets": return path[2] === "limits" ? (v=>shape(creating?{...limit,budget_id:x=>x===path[1]}:limit,["amount","start","end","currency_code",...(creating?["budget_id"]:[])])(v) && object(v) && String(v.start)<String(v.end)) : shape(budget,["name","active"]);
    case "categories": return category;
    case "tags": return tag;
    case "currencies": return creating ? shape({code:managedCode,name:nonempty,symbol:nonempty,decimal_places:integer(0,12),enabled:v=>v===true},["code","name","symbol","decimal_places","enabled"]) : shape({name:nonempty,symbol:nonempty},["name","symbol"]);
    case "piggy-banks": return creating ? shape({...goalMetadata,notes:text,transaction_currency_code:code,transaction_currency_id:id,accounts:goalAccounts},["name","target_amount","start_date","transaction_currency_code","transaction_currency_id","accounts"]) : v=>shape(goalMetadata,["name","target_amount"])(v)||shape({accounts:goalAccounts},["accounts"])(v);
    case "recurrences": return creating ? shape({...recurrence,type:ordinary,transactions:array(shape({...recurrenceTemplate,currency_code:code},["description","amount","source_id","destination_id","currency_code"]),1,1)},["type","title","first_date","active","apply_rules","repetitions","transactions"]) : shape({...recurrence,transactions:unique("id",shape({...recurrenceTemplate,id},["id"]))},["title","active","apply_rules","transactions"]);
    case "rule-groups": return group;
    case "rules": return creating ? shape({...rule,rule_group_id:id},["title","rule_group_id","active","trigger","strict","stop_processing","triggers","actions"]) : shape(rule,["title","active","stop_processing"]);
    case "transaction-links": return creating ? v=>shape({link_type_id:id,inward_id:id,outward_id:id,notes},["link_type_id","inward_id","outward_id"])(v)&&object(v)&&v.inward_id!==v.outward_id : undefined;
    case "transactions": return creating ? v=>shape({...transactionFlags,error_if_duplicate_hash:flag,transactions:array(splitCreate,1,50)},["transactions","apply_rules","fire_webhooks","error_if_duplicate_hash"])(v)&&object(v)&&Array.isArray(v.transactions)&&(!v.transactions.some(s=>Object.hasOwn(s,"piggy_bank_id"))||(v.transactions.length===1&&v.transactions[0].type==="transfer"&&Object.hasOwn(v.transactions[0],"source_id")&&Object.hasOwn(v.transactions[0],"destination_id")&&v.transactions[0].source_id!==v.transactions[0].destination_id&&!Object.hasOwn(v.transactions[0],"foreign_amount")&&/^\d+(?:\.\d{1,2})?$/.test(v.transactions[0].amount)&&v.apply_rules===false&&v.fire_webhooks===false)) : shape({...transactionFlags,apply_rules:v=>v===false,transactions:unique("transaction_journal_id",splitUpdate)},["transactions","apply_rules","fire_webhooks"]);
    default: return undefined;
  }
}

// Only these read parameters are used by the current client. No generic upstream
// query forwarding, bracket arrays, duplicate keys, or method overrides.
const pageKeys = ["page","limit"];
const rangeKeys = ["start","end"];
function readKeys(path: string[]): string[] {
  if (path[0] === "accounts") return path.length === 1 ? [...pageKeys,"type","active","date"] : path.length === 2 ? ["date"] : path.length === 3 && path[2] === "transactions" ? [...pageKeys,...rangeKeys,"type"] : [];
  if (path[0] === "search") return path[1] === "accounts" ? [...pageKeys,"query","field","type"] : [...pageKeys,"query"];
  if (path[0] === "autocomplete") return ["query","limit"];
  if (path[0] === "summary" || path[0] === "insight") return rangeKeys;
  if (path[0] === "rules" && path[2] === "test") return rangeKeys;
  if (path[0] === "budgets") return path.length === 1 ? [...pageKeys,...rangeKeys] : path.length === 3 ? rangeKeys : [];
  if (path[0] === "bills") return path.length === 1 ? [...pageKeys,...rangeKeys] : path.length === 3 ? pageKeys : [];
  if (path[0] === "transaction-journals" && path[2] === "links") return pageKeys;
  if (path[0] === "transactions" && path[2] === "piggy-bank-events" || path[0] === "piggy-banks" && path[2] === "events") return pageKeys;
  if (path[0] === "transactions") return path.length === 1 ? [...pageKeys,...rangeKeys] : [];
  if (path[0] === "rule-groups" && path.length === 3) return pageKeys;
  return path.length === 1 && ["categories","currencies","piggy-banks","recurrences","rule-groups","rules","tags","link-types"].includes(path[0]) ? pageKeys : [];
}
export function validProxyQuery(url: URL, path: string[], method: string): boolean {
  if (url.search.length > 16_384) return false;
  const trigger = method === "POST" && path[0] === "rules" && path[2] === "trigger";
  const allowed = method === "GET" ? readKeys(path) : trigger ? rangeKeys : [];
  const seen = new Set<string>();
  for (const [k,v] of url.searchParams) {
    if (!allowed.includes(k) || seen.has(k)) return false;
    seen.add(k);
    if (k === "page" || k === "limit") { if (!/^[1-9]\d*$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) > (k === "limit" ? 50 : 1_000_000)) return false; }
    else if (["start","end","date"].includes(k)) { if (!validDay(v)) return false; }
    else if (k === "active") { if (v !== "true" && v !== "false") return false; }
    else if (k === "type") { if (v !== "all") return false; }
    else if (k === "field") { if (v !== "name") return false; }
    else if (k === "query") { if (!v.trim() || v.length > 8192 || /[\x00-\x1f\x7f]/.test(v)) return false; }
  }
  const start=url.searchParams.get("start"), end=url.searchParams.get("end");
  if (start && end && start > end) return false;
  if ((trigger || (method === "GET" && path[0] === "rules" && path[2] === "test")) && (!start || !end)) return false;
  return true;
}

/** Parse once, validate the exact object, then serialize that same object. No
 * unchecked original bytes or numeric money reach the upstream JSON parser. */
export function validatedProxyBody(path: string[], method: string, body?: ArrayBuffer): { ok: true; body?: ArrayBuffer } | { ok: false } {
  const policy = bodyPolicy(path,method);
  const emptyAction = bodylessAction(path,method);
  if (!policy && !emptyAction && method !== "DELETE") return {ok:false};
  if (!body) return policy ? {ok:false} : {ok:true};
  try {
    const value: unknown = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(body));
    if (method === "DELETE") return {ok:false};
    if (policy ? !policy(value) : !object(value) || Object.keys(value).length !== 0) return {ok:false};
    return {ok:true,body:new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer};
  } catch { return {ok:false}; }
}
