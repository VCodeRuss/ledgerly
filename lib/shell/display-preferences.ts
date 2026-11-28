import { periods, type Period } from "./navigation";

export const displayCookie = "ledgerly_display";
export const dateFormats = ["medium", "day-first", "month-first", "iso"] as const;
export const numberLocales = ["en-US", "en-GB", "de-DE", "fr-FR"] as const;
export const weekStarts = ["sunday", "monday", "saturday"] as const;
export type DisplayPreferences = {
  dateFormat: typeof dateFormats[number];
  numberLocale: typeof numberLocales[number];
  weekStart: typeof weekStarts[number];
  dashboardRange: Period;
};
export const defaultDisplayPreferences: DisplayPreferences = {dateFormat:"medium",numberLocale:"en-US",weekStart:"sunday",dashboardRange:"This month"};
function member<T extends string>(values: readonly T[], value: unknown, fallback:T):T {
  return values.find(v=>v===value)??fallback;
}
export function readDisplayPreferences(raw: string|undefined):DisplayPreferences {
  let parts:string[]=[];
  try {parts=decodeURIComponent(raw??"").split("|");} catch { /* Invalid cookie: use defaults. */ }
  return {dateFormat:member(dateFormats,parts[0],defaultDisplayPreferences.dateFormat),numberLocale:member(numberLocales,parts[1],defaultDisplayPreferences.numberLocale),weekStart:member(weekStarts,parts[2],defaultDisplayPreferences.weekStart),dashboardRange:member(periods,parts[3],defaultDisplayPreferences.dashboardRange)};
}
export function serializeDisplayPreferences(p:DisplayPreferences) {return [p.dateFormat,p.numberLocale,p.weekStart,p.dashboardRange].join("|");}
let shortFormatter: Intl.DateTimeFormat | undefined;
let fullFormatter: Intl.DateTimeFormat | undefined;
let weekdayFormatter: Intl.DateTimeFormat | undefined;
export function formatDisplayDate(value:string|null|undefined, format:DisplayPreferences["dateFormat"], options:{short?:boolean;weekday?:boolean}={}) {
  const day=value?.slice(0,10);
  if(!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return "Not set";
  const date=new Date(`${day}T12:00:00Z`);
  if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==day)return "Not set";
  const [year,month,dom]=day.split("-");
  let label:string;
  if(format==="iso")label=options.short?`${month}-${dom}`:day;
  else if(format==="day-first")label=options.short?`${dom}/${month}`:`${dom}/${month}/${year}`;
  else if(format==="month-first")label=options.short?`${month}/${dom}`:`${month}/${dom}/${year}`;
  else label=(options.short?(shortFormatter??=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",timeZone:"UTC"})):(fullFormatter??=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}))).format(date);
  return options.weekday?`${(weekdayFormatter??=new Intl.DateTimeFormat("en-US",{weekday:"long",timeZone:"UTC"})).format(date)}, ${label}`:label;
}
const weekdays=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
export function weekdayOrder(start:DisplayPreferences["weekStart"]) {
  const index=start==="monday"?1:start==="saturday"?6:0;
  return [...weekdays.slice(index),...weekdays.slice(0,index)];
}
/** UTC calendar days only; this never modifies a transaction or a date range. */
export function calendarDays(month:string,start:DisplayPreferences["weekStart"]): (string|null)[] {
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return [];
  const first=new Date(`${month}-01T12:00:00Z`);
  const next=new Date(first);next.setUTCMonth(next.getUTCMonth()+1);next.setUTCDate(0);
  const index=start==="monday"?1:start==="saturday"?6:0;
  const offset=(first.getUTCDay()-index+7)%7;
  return Array.from({length:Math.ceil((offset+next.getUTCDate())/7)*7},(_,i)=>i<offset||i>=offset+next.getUTCDate()?null:`${month}-${String(i-offset+1).padStart(2,"0")}`);
}
