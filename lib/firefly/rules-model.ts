import type { components } from "./generated/schema";

// Presentation and request validation only. The backend evaluates every live rule.
export const triggerTypes = ["description_contains","description_is","description_starts","description_ends","from_account_is","to_account_is","category_is","budget_is","tag_is","currency_is","amount_less","amount_more","amount_exactly","transaction_type"] as const;
export const actionTypes = ["set_category","clear_category","set_budget","clear_budget","add_tag","remove_tag","set_description","append_description","prepend_description","set_notes","append_notes","prepend_notes","clear_notes"] as const;
export const moments = ["store-journal","update-journal","manual-activation"] as const;
type Moment = typeof moments[number];
type TriggerType = typeof triggerTypes[number];
type ActionType = typeof actionTypes[number];
export type Clause = {type:string;value:string|null;active:boolean;stopProcessing:boolean;prohibited:boolean;order:number};
export type Rule = {id:string;title:string;description:string|null;groupId:string;order:number;active:boolean;strict:boolean;stopProcessing:boolean;moment:string;conditions:Clause[];actions:Clause[]};
export type RuleGroup = {id:string;title:string;description:string|null;order:number;active:boolean};
export type Range = {start:string;end:string};
function obj(v:unknown):Record<string,unknown>{if(!v||typeof v!=="object"||Array.isArray(v))throw new Error("Invalid rule response.");return v as Record<string,unknown>;}
function str(v:unknown):string{if(typeof v!=="string")throw new Error("Invalid rule text.");return v;}
function flag(v:unknown):boolean{if(typeof v!=="boolean")throw new Error("Invalid rule flag.");return v;}
function order(v:unknown):number{if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0)throw new Error("Invalid rule order.");return v;}
function nullable(v:unknown){return v==null?null:str(v);}
function resource(v:unknown,types:string[]){const r=obj(v);if(!types.includes(str(r.type)))throw new Error(`Expected ${types[0]} resource.`);return {id:str(r.id),a:obj(r.attributes)};}
function clauses(v:unknown,condition:boolean):Clause[]{if(!Array.isArray(v))throw new Error("Missing rule clauses.");return v.map(x=>{const a=obj(x);return {type:str(a.type),value:nullable(a.value),active:flag(a.active),stopProcessing:flag(a.stop_processing),prohibited:condition?flag(a.prohibited):false,order:order(a.order)};}).sort((a,b)=>a.order-b.order);}
export function mapRule(v:unknown):Rule{const {id,a}=resource(v,["rules"]);return {id,title:str(a.title),description:nullable(a.description),groupId:str(a.rule_group_id),order:order(a.order),active:flag(a.active),strict:flag(a.strict),stopProcessing:flag(a.stop_processing),moment:str(a.trigger),conditions:clauses(a.triggers,true),actions:clauses(a.actions,false)};}
export function mapRuleGroup(v:unknown):RuleGroup{const {id,a}=resource(v,["rule-groups","rule_groups","rules_group","ruleGroups"]);return {id,title:str(a.title),description:nullable(a.description),order:order(a.order),active:flag(a.active)};}
export function includes<T extends string>(list:readonly T[],value:string):value is T{return (list as readonly string[]).includes(value);}
export function editableLogic(rule:Rule){return includes(moments,rule.moment)&&rule.conditions.every(c=>includes(triggerTypes,c.type))&&rule.actions.every(c=>includes(actionTypes,c.type));}
const labels:Record<string,string>={description_contains:"description contains",description_is:"description is",description_starts:"description starts with",description_ends:"description ends with",from_account_is:"source account is",to_account_is:"destination account is",category_is:"category is",budget_is:"budget is",tag_is:"has tag",currency_is:"currency is",amount_less:"amount is less than",amount_more:"amount is greater than",amount_exactly:"amount equals",transaction_type:"transaction type is",set_category:"set category to",clear_category:"clear category",set_budget:"set budget to",clear_budget:"clear budget",add_tag:"add tag",remove_tag:"remove tag",set_description:"set description to",append_description:"append to description",prepend_description:"prepend to description",set_notes:"set notes to",append_notes:"append to notes",prepend_notes:"prepend to notes",clear_notes:"clear notes",delete_transaction:"DELETE transaction"};
export function clauseLabel(type:string){return labels[type]??type.replaceAll("_"," ");}
export function sentence(c:Clause){return `${c.active?"":"[Disabled] "}${c.prohibited?"NOT ":""}${clauseLabel(c.type)}${c.value?` “${c.value}”`:""}${c.stopProcessing?" · stop processing":""}`;}
export function momentLabel(value:string){return value==="store-journal"?"On creation":value==="update-journal"?"On update":value==="manual-activation"?"Manual only":value;}
export function blankClause(condition:boolean):Clause{return {type:condition?"description_contains":"set_category",value:"",active:true,stopProcessing:false,prohibited:false,order:0};}
export function needsValue(type:string){return !["clear_category","clear_budget","clear_notes"].includes(type);}
function validDay(s:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(`${s}T00:00:00Z`);return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===s;}
export function validateRange(range:Range){if(!validDay(range.start)||!validDay(range.end)||range.start>range.end)throw new Error("Choose a valid start and end date.");}
export function fingerprint(rule:Rule){return JSON.stringify(rule);}
function checkedType<T extends string>(list:readonly T[],value:string):T{if(!includes(list,value))throw new Error("This rule uses an advanced operator. Edit its logic in Firefly III.");return value;}
export function ruleBody(original:Rule,draft:Rule):components["schemas"]["RuleUpdate"]{
  const title=draft.title.trim();if(!title||title.length>100)throw new Error("Enter a rule name of 1–100 characters.");
  const description=draft.description?.trim()??"";
  if(original.description?.trim()&&!description)throw new Error("To clear an existing description, use Firefly III. Other edits can be saved without changing it.");
  const base={title,description:description||undefined,active:draft.active,stop_processing:original.stopProcessing};
  // Omit arrays and trigger moment entirely on metadata-only edits.
  if(!editableLogic(original))return base;
  const changed=JSON.stringify([original.moment,original.strict,original.stopProcessing,original.conditions,original.actions])!==JSON.stringify([draft.moment,draft.strict,draft.stopProcessing,draft.conditions,draft.actions]);
  if(!changed)return base;
  return {...base,...logicBody(draft)};
}
function logicBody(draft:Rule){
  if(!draft.conditions.some(c=>c.active)||!draft.actions.some(c=>c.active))throw new Error("Keep at least one enabled condition and action.");
  for(const c of [...draft.conditions,...draft.actions])if(needsValue(c.type)&&!c.value?.trim())throw new Error("Enter a value for each condition and action that requires one.");
  const triggers=draft.conditions.map((c,i)=>({type:checkedType<TriggerType>(triggerTypes,c.type),value:c.value??"",active:c.active,prohibited:c.prohibited,stop_processing:c.stopProcessing,order:i+1}));
  const actions=draft.actions.map((c,i)=>({type:checkedType<ActionType>(actionTypes,c.type),value:needsValue(c.type)?c.value??"":"",active:c.active,stop_processing:c.stopProcessing,order:i+1}));
  return {trigger:checkedType<Moment>(moments,draft.moment),strict:draft.strict,stop_processing:draft.stopProcessing,triggers,actions};
}

export function newRule(groupId:string):Rule{
  return {id:"",title:"",description:null,groupId,order:0,active:false,strict:true,stopProcessing:false,moment:"manual-activation",conditions:[blankClause(true)],actions:[blankClause(false)]};
}
export function createRuleBody(draft:Rule):components["schemas"]["RuleStore"]{
  const title=draft.title.trim();
  if(!title||title.length>100)throw new Error("Enter a rule name of 1–100 characters.");
  if(!/^\d+$/.test(draft.groupId))throw new Error("Choose an existing rule group.");
  const description=draft.description?.trim();
  if(description&&description.length>32768)throw new Error("Description is too long.");
  return {title,description:description||undefined,rule_group_id:draft.groupId,active:draft.active,...logicBody(draft)};
}
export type GroupDraft=Pick<RuleGroup,"title"|"description"|"active">;
export function groupBody(draft:GroupDraft):components["schemas"]["RuleGroupStore"]{
  const title=draft.title.trim(),description=draft.description?.trim()||null;
  if(!title||title.length>100)throw new Error("Enter a group name of 1–100 characters.");
  if(description&&description.length>32768)throw new Error("Description is too long.");
  return {title,description,active:draft.active};
}
export function requireEmptyGroup(rules:readonly Rule[],groupId:string){
  if(rules.some(r=>r.groupId===groupId))throw new Error("Delete the rules in this group individually before deleting the group.");
}
