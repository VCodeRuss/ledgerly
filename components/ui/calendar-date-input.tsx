"use client";
import {useId,useRef,useState} from "react";
import {CalendarDays,ChevronLeft,ChevronRight} from "lucide-react";
import {Input} from "./input";
import {Button} from "./button";
import {useDisplayPreferences} from "@/lib/shell/display-context";
import {calendarDays,formatDisplayDate,weekdayOrder} from "@/lib/shell/display-preferences";
export function CalendarDateInput({label,value,onChange,max,min,today}:{label:string;value:string;onChange:(day:string)=>void;max?:string;min?:string;today:string}){
  const id=useId();const trigger=useRef<HTMLButtonElement>(null);const {weekStart,dateFormat}=useDisplayPreferences();
  const initialMonth=()=>/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(value)&&value.slice(0,4)!=="0000"?value.slice(0,7):today.slice(0,7);
  const [open,setOpen]=useState(false),[month,setMonth]=useState(initialMonth);
  function move(by:number){const d=new Date(`${month}-01T12:00:00Z`);d.setUTCMonth(d.getUTCMonth()+by);setMonth(d.toISOString().slice(0,7));}
  function toggle(){if(!open)setMonth(initialMonth());setOpen(!open);}
  function close(){setOpen(false);trigger.current?.focus();}
  const days=calendarDays(month,weekStart);
  const title=new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(`${month}-01T12:00:00Z`));
  return <div className="relative min-w-0 space-y-1"><label htmlFor={id} className="text-sm">{label}</label><div className="flex gap-2"><Input id={id} type="date" required value={value} min={min} max={max} onChange={e=>onChange(e.target.value)}/><Button ref={trigger} variant="outline" size="icon" onClick={toggle} aria-label={`Choose ${label.toLowerCase()} from calendar`} aria-expanded={open} aria-controls={`${id}-calendar`}><CalendarDays/></Button></div>
  {open&&<section id={`${id}-calendar`} aria-label={`${label} calendar`} className="absolute left-0 top-full z-20 mt-2 w-[min(19rem,100%)] min-w-[min(17rem,100%)] rounded-xl border border-border bg-card p-3 shadow-card" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();}}}><div className="mb-2 flex items-center justify-between gap-1"><Button size="icon" variant="ghost" aria-label="Previous month" disabled={month<="0001-01"} onClick={()=>move(-1)}><ChevronLeft/></Button><p className="text-center text-sm font-medium" aria-live="polite">{title}</p><Button size="icon" variant="ghost" aria-label="Next month" disabled={month>="9999-12"} onClick={()=>move(1)}><ChevronRight/></Button></div><div className="grid grid-cols-7 gap-1 text-center">{weekdayOrder(weekStart).map(w=><span className="py-1 text-xs text-muted-foreground" key={w}>{w}</span>)}{days.map((day,i)=>day?<button key={day} type="button" aria-label={formatDisplayDate(day,dateFormat,{weekday:true})} aria-pressed={day===value} disabled={!!((min&&day<min)||(max&&day>max))} className={`min-h-9 rounded-md text-sm tabular-nums disabled:opacity-30 ${day===value?"bg-primary text-primary-foreground":"hover:bg-muted"}`} onClick={()=>{onChange(day);close();}}>{day.slice(-2).replace(/^0/,"")}</button>:<span key={`empty-${i}`} aria-hidden="true"/>)}</div><div className="mt-2 flex justify-end"><Button variant="ghost" size="sm" onClick={close}>Close</Button></div></section>}</div>;
}
