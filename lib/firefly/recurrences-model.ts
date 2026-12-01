import { hasUniqueEditIds } from "./edit-preservation";
import { decimalString, compareDecimal } from "../money/decimal";
import type { Recurrence } from "./mappers/recurrences";
import { validDay } from "./subscriptions-model";
export const recurrenceTypes = ["withdrawal", "deposit", "transfer"] as const;
export const repetitionTypes = ["daily", "weekly", "monthly", "ndom", "yearly"] as const;
export type RecurrenceType = typeof recurrenceTypes[number];
export type RepetitionType = typeof repetitionTypes[number];
export const typeLabels: Record<RecurrenceType,string> = {withdrawal:"Expense",deposit:"Income",transfer:"Transfer"};
export const repetitionLabels: Record<RepetitionType,string> = {daily:"Daily",weekly:"Weekly",monthly:"Monthly",ndom:"Nth weekday of month",yearly:"Yearly"};
export type RecurrenceForm = {title:string; type:RecurrenceType; description:string; amount:string; sourceId:string; destinationId:string; currency:string; categoryId:string; firstDate:string; repeatUntil:string; frequency:RepetitionType; moment:string; skip:string; weekend:string; active:boolean; applyRules:boolean; notes:string};
export type RecurrenceErrors = Partial<Record<keyof RecurrenceForm,string>>;
export function isSimple(r: Recurrence) {
  return r.transactions.length===1 && r.repetitions.length===1 && recurrenceTypes.includes(r.type as RecurrenceType) && repetitionTypes.includes(r.repetitions[0].type as RepetitionType) && !r.transactions[0].foreignCurrency && !r.transactions[0].foreignAmount && !r.count && !!r.transactions[0].currency.code && r.active!==null && r.applyRules!==null && r.repetitions[0].skip!==null && r.repetitions[0].weekend!==null;
}
export function nextOccurrence(r:Recurrence,today:string) {
  if(r.active!==true) return null;
  return r.repetitions.flatMap(rep=>rep.occurrences).map(v=>v.slice(0,10)).filter(v=>validDay(v)&&v>=today).sort()[0]??null;
}
export function initialRecurrence(tomorrow:string,r?:Recurrence):RecurrenceForm {
  const t=r?.transactions[0],p=r?.repetitions[0];
  return {title:r?.title??"",type:recurrenceTypes.includes(r?.type as RecurrenceType)?r!.type as RecurrenceType:"withdrawal",description:t?.description??"",amount:t?.amount??"",sourceId:t?.sourceId??"",destinationId:t?.destinationId??"",currency:t?.currency.code??"",categoryId:t?.categoryId??"",firstDate:r?.firstDate.slice(0,10)??tomorrow,repeatUntil:r?.repeatUntil?.slice(0,10)??"",frequency:repetitionTypes.includes(p?.type as RepetitionType)?p!.type as RepetitionType:"monthly",moment:p?.moment??String(new Date(`${tomorrow}T12:00:00Z`).getUTCDate()),skip:String(p?.skip??0),weekend:String(p?.weekend??1),active:r?.active??false,applyRules:r?.applyRules??true,notes:r?.notes??""};
}
export function validMoment(f:RepetitionType,m:string) {
  if(f==="daily") return m==="";
  if(f==="weekly") return /^[1-7]$/.test(m);
  if(f==="monthly") return /^(?:[1-9]|[12][0-9]|3[01])$/.test(m);
  if(f==="ndom") return /^[1-5],[1-7]$/.test(m);
  return f==="yearly"&&validDay(m);
}
export function validateRecurrence(f:RecurrenceForm,today:string,r?:Recurrence):RecurrenceErrors {
  const errors:RecurrenceErrors={};
  if(!f.title.trim()||f.title.trim().length>255)errors.title="Enter a title of 1–255 characters.";
  if(f.notes.length>32768)errors.notes="Notes are too long.";
  if(r&&!isSimple(r))return errors;
  if(!recurrenceTypes.includes(f.type)||r&&f.type!==r.type)errors.type="Choose a supported transaction type.";
  if(!f.description.trim()||f.description.trim().length>255)errors.description="Enter a transaction description.";
  try{if(compareDecimal(decimalString(f.amount),"0")<=0)throw new Error();}catch{errors.amount="Enter a positive decimal amount.";}
  if(!/^\d+$/.test(f.sourceId))errors.sourceId="Choose a source account.";
  if(!/^\d+$/.test(f.destinationId)||f.sourceId===f.destinationId)errors.destinationId="Choose a different destination account.";
  if(!f.currency||r&&f.currency!==r.transactions[0].currency.code)errors.currency="Choose the account currency; existing currency cannot be changed.";
  if(r?.transactions[0]?.categoryId && !f.categoryId)errors.categoryId="Clear this category in Firefly III.";
  if(!validDay(f.firstDate)||f.firstDate<="1970-01-02"||f.firstDate>="2038-01-17"||(!r&&f.firstDate<=today))errors.firstDate="Choose a valid start date (future date for new recurrences).";
  if(f.repeatUntil&&(!validDay(f.repeatUntil)||f.repeatUntil<f.firstDate))errors.repeatUntil="End date must be on or after the start date.";
  if(!validMoment(f.frequency,f.moment))errors.moment="Enter a valid day or date for this frequency.";
  if(!/^\d{1,2}$/.test(f.skip)||Number(f.skip)>31)errors.skip="Enter a whole number from 0 to 31.";
  if(!/^[1-4]$/.test(f.weekend))errors.weekend="Choose a weekend behavior.";
  return errors;
}
function repetition(f:RecurrenceForm){return {type:f.frequency,moment:f.moment,skip:Number(f.skip),weekend:Number(f.weekend)};}
export function createRecurrenceBody(f:RecurrenceForm,today:string){
  if(Object.keys(validateRecurrence(f,today)).length)throw new Error("Check the highlighted fields.");
  return {type:f.type,title:f.title.trim(),first_date:f.firstDate,repeat_until:f.repeatUntil||null,active:f.active,apply_rules:f.applyRules,notes:f.notes.trim(),repetitions:[repetition(f)],transactions:[{description:f.description.trim(),amount:decimalString(f.amount),source_id:f.sourceId,destination_id:f.destinationId,currency_code:f.currency,...(f.categoryId?{category_id:f.categoryId}:{})}]};
}
export function updateRecurrenceBody(f:RecurrenceForm,today:string,r:Recurrence){
  if(Object.keys(validateRecurrence(f,today,r)).length||!hasUniqueEditIds(r.transactions.map(t=>t.id))||r.active===null||r.applyRules===null)throw new Error("Check the highlighted fields or edit this record in Firefly III.");
  // v6.7.8 requires all existing template IDs even for metadata changes. Missing IDs can delete templates.
  const base={title:f.title.trim(),notes:f.notes.trim(),active:f.active,apply_rules:f.applyRules};
  if(!isSimple(r))return {...base,transactions:r.transactions.map(t=>({id:t.id}))};
  const t=r.transactions[0],p=r.repetitions[0];
  const changes={id:t.id,...(f.description!==t.description?{description:f.description.trim()}:{}),...(f.amount!==t.amount?{amount:decimalString(f.amount)}:{}),...(f.sourceId!==t.sourceId||f.destinationId!==t.destinationId?{source_id:f.sourceId,destination_id:f.destinationId}:{}),...(f.categoryId&&f.categoryId!==t.categoryId?{category_id:f.categoryId}:{})};
  return {...base,...(f.firstDate!==r.firstDate.slice(0,10)?{first_date:f.firstDate}:{}),...(f.repeatUntil!==(r.repeatUntil?.slice(0,10)??"")?{repeat_until:f.repeatUntil||null}:{}),...(f.frequency!==p.type||f.moment!==p.moment||Number(f.skip)!==p.skip||Number(f.weekend)!==p.weekend?{repetitions:[repetition(f)]}:{}),transactions:[changes]};
}

/** Generated occurrences and latest execution date can change without an editor changing the definition. */
export function recurrenceEditSnapshot(r: Recurrence) {
  return { id:r.id,title:r.title,type:r.type,description:r.description,firstDate:r.firstDate,repeatUntil:r.repeatUntil,count:r.count,active:r.active,applyRules:r.applyRules,notes:r.notes,
    repetitions:r.repetitions.map(({type,moment,skip,weekend,description})=>({type,moment,skip,weekend,description})),transactions:r.transactions };
}
