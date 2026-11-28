"use client";
import {useState} from "react";
import {AccountValue} from "../accounts/shared";
import {useDateLabels} from "@/lib/shell/display-context";
import {sparklineGeometry} from "@/lib/shell/sparkline";
import type {SummaryEntry} from "@/lib/firefly/mappers/dashboard";

type Point={date:string;value:string|null;coordinate:number|null};
export function NetWorthSparkline({points,currency}:{points:Point[];currency:SummaryEntry["currency"]}) {
  const {dateLabel,shortDateLabel}=useDateLabels();
  const [selected,setSelected]=useState<string|null>(null);
  const {positions,path}=sparklineGeometry(points);
  const current=points.find(p=>p.date===selected)??[...points].reverse().find(p=>p.value!==null);
  return <div className="min-w-0 space-y-2">
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-2" aria-live="polite"><span className="text-xs text-muted-foreground">{current?dateLabel(current.date):"Net worth history"}</span>{current&&<AccountValue value={current.value} currency={currency}/>}</div>
    <div className="relative h-28 sm:h-32" role="group" aria-label="Net worth history. Select a snapshot for the exact balance.">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {[10,50,90].map(y=><path key={y} d={`M0 ${y} H100`} stroke="var(--border)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" fill="none"/>)}
        <path d={path} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
      </svg>
      {points.map((point,i)=>{const p=positions[i];if(p.y===null)return null;return <button type="button" key={point.date} aria-label={`Show balance for ${dateLabel(point.date)}`} aria-pressed={current?.date===point.date} onClick={()=>setSelected(point.date)} onFocus={()=>setSelected(point.date)} onPointerEnter={()=>setSelected(point.date)} className="absolute grid size-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full" style={{left:`${p.x}%`,top:`${p.y}%`}}><span aria-hidden="true" className={`block size-2.5 rounded-full bg-primary ${current?.date===point.date?"ring-4 ring-primary/20":""}`}/></button>;})}
    </div>
    <div className="flex justify-between gap-1 text-[11px] text-muted-foreground" aria-hidden="true">{points.map((p,i)=><span className={i!==0&&i!==points.length-1?"hidden sm:inline":""} key={p.date}>{shortDateLabel(p.date)}</span>)}</div>
    <p className="text-xs text-muted-foreground">Relative trend · select a point for the exact balance</p>
    <details className="text-xs text-muted-foreground"><summary className="cursor-pointer rounded-sm py-1">View all net-worth snapshots</summary><dl className="mt-2 divide-y divide-border">{points.map(p=><div className="flex justify-between gap-3 py-2" key={p.date}><dt>{dateLabel(p.date)}</dt><dd><AccountValue value={p.value} currency={currency}/></dd></div>)}</dl></details>
  </div>;
}
