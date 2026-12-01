import { compareDecimal, decimalString } from "../money/decimal";
import type { SubscriptionDetail } from "./mappers/subscriptions";
import type { DateRange } from "./budgets-model";
import { validDay, shiftDay } from "./calendar-date";
export { validDay } from "./calendar-date";

export const frequencies = ["weekly", "monthly", "quarterly", "half-year", "yearly"] as const;
export type Frequency = typeof frequencies[number];
export const frequencyLabels: Record<Frequency, string> = { weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly", "half-year": "Every six months", yearly: "Yearly" };
export type SubscriptionForm = { name: string; minimum: string; maximum: string; currency: string; date: string; frequency: string; skip: string; active: boolean; notes: string };
export type FormErrors = Partial<Record<keyof SubscriptionForm, string>>;
export function subscriptionRange(today: string): DateRange {
  if (!validDay(today)) throw new Error("Invalid current date.");
  return { start: shiftDay(today,-90), end: shiftDay(today,30) };
}
export function scheduleLabel(frequency: string | null, skip: number | null) {
  if (!frequency || !frequencies.includes(frequency as Frequency)) return "Schedule unavailable";
  if (skip === null) return `${frequencyLabels[frequency as Frequency]} · interval unavailable`;
  if (!skip) return frequencyLabels[frequency as Frequency];
  const unit = {weekly:"weeks",monthly:"months",quarterly:"quarters","half-year":"six-month periods",yearly:"years"}[frequency as Frequency];
  return `Every ${skip+1} ${unit}`;
}
export type BillStatus = "Overdue" | "Due today" | "Upcoming" | "No due date in range" | "Inactive" | "Ended" | "Unavailable";
/** Classify the server's expected dates only. Never compute a recurrence or infer a payment. */
export function dueInfo(bill: SubscriptionDetail, today: string, range: DateRange): { status: BillStatus; date: string | null } {
  if (bill.active === false) return { status:"Inactive", date:null };
  if (bill.active !== true) return { status:"Unavailable", date:null };
  const end = bill.endDate?.slice(0,10);
  const start = bill.date.slice(0,10);
  const days = (bill.expectedDates ?? (bill.nextExpectedMatch ? [bill.nextExpectedMatch] : [])).map(v=>v.slice(0,10))
    .filter(v=>validDay(v) && v>=range.start && v<=range.end && v>=start && (!end || v<=end)).sort();
  const date = days[0] ?? null;
  if (date) return {status:date<today?"Overdue":date===today?"Due today":"Upcoming",date};
  if (end && end<today) return {status:"Ended",date:null};
  return {status:bill.expectedDates===null && !bill.nextExpectedMatch?"Unavailable":"No due date in range",date:null};
}
export function validateSubscription(form: SubscriptionForm, existing?: SubscriptionDetail): FormErrors {
  const errors: FormErrors = {};
  if (!form.name.trim() || form.name.trim().length>255) errors.name="Enter a name of 1–255 characters.";
  if (!form.currency.trim() || form.currency.length<3 || form.currency.length>51) errors.currency="Choose a currency.";
  if (existing && form.currency!==existing.currency.code) errors.currency="Changing an existing subscription currency is not supported by this editor.";
  for (const key of ["minimum","maximum"] as const) {
    try { if (compareDecimal(decimalString(form[key]),"0")<=0) throw new Error(); } catch { errors[key]="Enter a positive decimal amount."; }
  }
  if (!errors.minimum && !errors.maximum && compareDecimal(form.minimum,form.maximum)>0) errors.maximum="Maximum must be at least the minimum.";
  if (!validDay(form.date) || form.date<="1970-01-02" || form.date>="2038-01-17") errors.date="Choose a supported start date.";
  if (existing && [existing.endDate,existing.renewalDate].some(v=>v && form.date>=v.slice(0,10))) errors.date="Start must precede the existing end and renewal dates.";
  if (!frequencies.includes(form.frequency as Frequency)) errors.frequency="Choose a frequency.";
  if (!/^\d{1,2}$/.test(form.skip) || Number(form.skip)>31) errors.skip="Enter a whole number from 0 to 31.";
  if (form.notes.length>32768) errors.notes="Notes are too long.";
  return errors;
}
export function subscriptionBody(form: SubscriptionForm, existing?: SubscriptionDetail) {
  if (Object.keys(validateSubscription(form,existing)).length) throw new Error("Check the highlighted fields.");
  return { name:form.name.trim(), currency_code:form.currency, amount_min:decimalString(form.minimum), amount_max:decimalString(form.maximum),
    date:existing && form.date===existing.date.slice(0,10)?existing.date:form.date,
    repeat_freq:form.frequency as Frequency, skip:Number(form.skip), active:form.active, notes:form.notes.trim()||null };
}
/** v6.7.8's update service disables a currency when that field is supplied. Omit it entirely. */
export function subscriptionUpdateBody(form: SubscriptionForm, existing: SubscriptionDetail) {
  if (existing.active === null) throw new Error("The subscription status is unavailable. Refresh it before saving.");
  const body = subscriptionBody(form,existing);
  const {name,amount_min,amount_max,date,repeat_freq,skip,active,notes} = body;
  return {name,amount_min,amount_max,date,repeat_freq,skip,active,notes};
}
export function initialSubscription(today: string, currency: string, existing?: SubscriptionDetail): SubscriptionForm {
  return existing ? {name:existing.name,minimum:existing.minimumAmount,maximum:existing.maximumAmount,currency:existing.currency.code??"",date:existing.date.slice(0,10),frequency:existing.repeatFrequency??"",skip:existing.skip===null?"":String(existing.skip),active:existing.active===true,notes:existing.notes??""}
    : {name:"",minimum:"",maximum:"",currency,date:today,frequency:"monthly",skip:"0",active:true,notes:""};
}

/** Compare persisted fields, not date-range-dependent payment forecasts. */
export function subscriptionEditSnapshot(b: SubscriptionDetail) {
  return {id:b.id,name:b.name,currency:b.currency.code,minimum:b.minimumAmount,maximum:b.maximumAmount,date:b.date,frequency:b.repeatFrequency,skip:b.skip,active:b.active,notes:b.notes,endDate:b.endDate,renewalDate:b.renewalDate};
}
