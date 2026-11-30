"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import {useDateLabels} from "@/lib/shell/display-context";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw, ChartNoAxesCombined, ChartPie, Wallet, ChartColumn } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CalendarDateInput } from "@/components/ui/calendar-date-input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { AccountValue, ErrorCard } from "../accounts/shared";
import { loadCurrencies } from "@/lib/firefly/accounts-api";
import { loadReport } from "@/lib/firefly/reports-api";
import { reportNames, reportKinds, reportPresets, reportRange, validateRange, reportCoordinates, reportCsv, type ReportData, type ReportKind, type ReportPreset } from "@/lib/firefly/reports-model";
import type { DateRange } from "@/lib/firefly/budgets-model";
import type { Currency } from "@/lib/firefly/mappers";
import { useGlobalPeriod } from "@/lib/shell/period-context";
import { compareDecimal } from "@/lib/money/decimal";

const icons={categories:ChartPie,cashflow:ChartColumn,networth:ChartNoAxesCombined,budgets:Wallet};
const descriptions={categories:"Net expenses by category, including uncategorized spending.",cashflow:"Income and expenses as classified by Firefly III for the selected period. Loan and debt principal movements can appear as income or spending.",networth:"Account balances over time.",budgets:"Performance of every budget limit overlapping the range. Spending covers each full limit period, not just the selected dates."};
function exportReport(kind:ReportKind,data:ReportData,range:DateRange,code:string){
  const url=URL.createObjectURL(new Blob(["\uFEFF",reportCsv(data,range,code)],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a"); link.href=url; link.download=`ledgerly-${kind}-${code}-${range.start}-${range.end}.csv`;
  document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function ReportChart({kind,data,currency}:{kind:ReportKind;data:ReportData;currency:Currency}){
  const {dateLabel,shortDateLabel}=useDateLabels();
  const line=kind==="networth", columns=kind==="budgets"?2:data.series.length;
  // Full data is always available in the table and CSV, even when chart labels are bounded.
  const rows=data.rows.slice(0,12), points=reportCoordinates(rows,columns,line);
  const any=rows.some(r=>r.values.slice(0,columns).some(v=>v!==null));
  if(!any)return <p className="rounded-lg border border-border p-5 text-sm text-muted-foreground">No exact amounts reported for this range and currency.</p>;
  const negative=rows.some(r=>r.values.slice(0,columns).some(v=>v!==null&&compareDecimal(v,"0")<0));
  const color=(i:number)=>kind==="cashflow"?(i===0?"var(--success)":"var(--primary)"):i===0?"var(--primary)":"var(--muted-foreground)";
  const tooltip=({active,label}:{active?:boolean;label?:string|number})=>{
    const r=rows.find(row=>row.key===String(label));
    return active&&r?<div className="max-w-xs space-y-2 rounded-lg border border-border bg-card p-3 text-sm shadow-card"><p className="font-medium">{line?dateLabel(r.label):r.label}</p>{r.detail&&<p className="text-xs text-muted-foreground">{r.detail}</p>}{data.series.map((s,i)=><div key={s} className="flex justify-between gap-4"><span className="text-muted-foreground">{s}</span><AccountValue value={r.values[i]??null} currency={currency}/></div>)}</div>:null;
  };
  const tick=(key:string)=>{const r=rows.find(row=>row.key===key);const text=r?.label??key;return line?shortDateLabel(text):text.length>22?`${text.slice(0,20)}…`:text;};
  const axes=[<CartesianGrid key="grid" stroke="var(--border)" vertical={false} strokeDasharray="3 5"/>,<XAxis key="x" dataKey="key" tickFormatter={tick} tick={{fill:"var(--muted-foreground)",fontSize:11}} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} padding={line?{left:24,right:24}:undefined}/>,<YAxis key="y" hide domain={line?[0,100]:[negative?-100:0,100]}/>,<Tooltip key="tip" content={tooltip} cursor={{fill:"var(--muted)",opacity:0.45}}/>];
  return <div className="space-y-3"><div className="flex flex-wrap gap-4 text-xs text-muted-foreground">{data.series.slice(0,columns).map((s,i)=><span className="inline-flex items-center gap-2" key={s}><svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" fill={color(i)}/></svg>{s}</span>)}</div><div className="h-64 min-w-0 w-full sm:h-72" aria-label="Interactive report chart; exact values in table below"><ResponsiveContainer width="100%" height="100%">{line?<LineChart data={points} margin={{top:15,right:20,bottom:12,left:20}}>{axes}<Line dataKey="v0" type="linear" stroke={color(0)} strokeWidth={2.5} dot={{r:4,fill:color(0)}} connectNulls={false} isAnimationActive={false}/></LineChart>:<BarChart data={points} margin={{top:12,right:16,bottom:12,left:16}} barGap={6}>{axes}<ReferenceLine y={0} stroke="var(--muted-foreground)"/>{data.series.slice(0,columns).map((s,i)=><Bar key={s} dataKey={`v${i}`} fill={color(i)} radius={[5,5,0,0]} maxBarSize={76} isAnimationActive={false}/>)}</BarChart>}</ResponsiveContainer></div><p className="text-xs text-muted-foreground">{line?"Gaps indicate dates without available balances.":"Bars use a shared zero-based scale. Hover for exact values."}{data.rows.length>rows.length?` Chart shows first ${rows.length} of ${data.rows.length} rows; the table and export include all.`:""}</p></div>;
}
function ReportTable({data,currency,kind}:{data:ReportData;currency:Currency;kind:ReportKind}){
  const {dateLabel}=useDateLabels();
  const hasStatus=data.rows.some(row=>row.status);
  return <div tabIndex={0} role="region" aria-label="Report data table" className="overflow-x-auto rounded-lg border border-border"><table className="w-full border-collapse text-sm"><thead className="bg-muted text-xs text-muted-foreground"><tr><th className="p-3 text-left font-medium" scope="col">Name / date</th>{data.series.map(s=><th key={s} scope="col" className="p-3 text-right font-medium">{s}</th>)}{hasStatus&&<th scope="col" className="p-3 text-right font-medium">Status</th>}</tr></thead><tbody className="divide-y divide-border">{data.rows.map(r=><tr key={r.key}><th scope="row" className="p-3 text-left font-medium"><div>{kind==="networth"?dateLabel(r.label):r.label}</div>{r.detail&&<div className="mt-1 text-xs font-normal text-muted-foreground">{r.detail}</div>}</th>{r.values.map((v,i)=><td key={i} className="whitespace-nowrap p-3 text-right"><AccountValue value={v} currency={currency}/></td>)}{hasStatus&&<td className="p-3 text-right">{r.status?<Badge tone={r.status==="Over budget"?"destructive":r.status==="Over pace"?"warning":r.status==="On track"?"success":"neutral"}>{r.status}</Badge>:<span className="text-muted-foreground">—</span>}</td>}</tr>)}</tbody></table></div>;
}
export function ReportsView({demo}:{demo:boolean}){
  const {dateLabel}=useDateLabels();
  const globalPeriod=useGlobalPeriod();
  const [kind,setKind]=useState<ReportKind>("categories");
  const [preset,setPreset]=useState<ReportPreset|null>(null);
  const [draft,setDraft]=useState<DateRange|null>(null);
  const [custom,setCustom]=useState<DateRange|null>(null);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState("");
  const now=new Date(),today=reportRange("Last 30 days",now).end;
  const activePreset=preset??globalPeriod;
  const baseRange=reportRange(activePreset==="Custom"?"This month":activePreset,now);
  const range=activePreset==="Custom"?(custom??baseRange):baseRange;
  const dates=draft??range;
  const currencies=useQuery({queryKey:["reports","currencies"],queryFn:({signal})=>loadCurrencies(signal)});
  const options=currencies.data??[];
  const currency=options.find(c=>c.code===selected)??options.find(c=>c.primary)??options[0];
  const code=currency?.code??"";
  const query=useQuery({queryKey:["reports",kind,range.start,range.end,code,today],queryFn:({signal})=>loadReport(kind,validateRange(range,today),code,today,signal),enabled:!!code});
  function apply(e:FormEvent<HTMLFormElement>){e.preventDefault();try{setCustom(validateRange(dates,today));setPreset("Custom");setError("");}catch(e){setError(userErrorMessage(e,"read","validation"));}}
  return <div className="mx-auto max-w-7xl space-y-5"><header><h1 className="text-[28px] font-semibold tracking-tight sm:text-[40px]">Reports</h1><p className="mt-1 text-sm text-muted-foreground">Understand your finances over time.</p>{demo&&<Badge className="mt-2">Demo data</Badge>}</header>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" aria-label="Report selection">{reportKinds.map(k=>{const Icon=icons[k];return <Button key={k} variant={kind===k?"default":"outline"} className="h-auto min-w-0 justify-start whitespace-normal text-left" aria-pressed={kind===k} onClick={()=>setKind(k)}><Icon aria-hidden="true"/>{reportNames[k]}</Button>;})}</div>
    <Card className="space-y-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label className="space-y-1 text-sm"><span>Date range</span><Select value={activePreset} onChange={e=>{const v=e.target.value as ReportPreset;setPreset(v);setDraft(null);setError("");if(v==="Custom")setCustom(range);}}>{reportPresets.map(p=><option key={p}>{p}</option>)}</Select></label><label className="space-y-1 text-sm"><span>Currency</span><Select value={code} disabled={!options.length} onChange={e=>setSelected(e.target.value)}>{!options.length&&<option value="">{currencies.isPending?"Loading…":"No currencies"}</option>}{options.map(c=><option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}</Select></label><div className="flex flex-wrap items-end gap-2"><Button variant="outline" disabled={!code||query.isFetching} onClick={()=>void query.refetch()}><RefreshCw/>Refresh</Button><Button disabled={!query.isSuccess||query.isFetching||!query.data.rows.length||!code} onClick={()=>{if(query.data)exportReport(kind,query.data,range,code);}}><Download/>Export CSV</Button></div></div>
    {activePreset==="Custom"&&<form onSubmit={apply} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"><CalendarDateInput label="Start date" value={dates.start} max={today} today={today} onChange={day=>setDraft({...dates,start:day})}/><CalendarDateInput label="End date" value={dates.end} max={today} today={today} onChange={day=>setDraft({...dates,end:day})}/><Button type="submit">Apply range</Button></form>}
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<p className="text-xs text-muted-foreground">Showing {dateLabel(range.start)} – {dateLabel(range.end)}{code?` · ${code}`:""}. Currencies are never combined.</p></Card>
    {currencies.isError?<ErrorCard error={currencies.error} retry={()=>void currencies.refetch()}/>:currencies.isPending||query.isPending&&!!code?<Card aria-busy="true" aria-label="Loading report" className="space-y-4"><Skeleton className="h-6 w-48"/><Skeleton className="h-64 w-full"/><Skeleton className="h-12 w-full"/></Card>:!currency?<Card>No enabled currencies. Check your currency settings.</Card>:query.isError?<ErrorCard error={query.error} retry={()=>void query.refetch()}/>:query.data?<Card className="min-w-0 space-y-5"><div><h2 className="text-xl font-semibold tracking-tight">{reportNames[kind]}</h2><p className="mt-1 text-sm text-muted-foreground">{descriptions[kind]}</p></div>{query.data.rows.length?<><ReportChart kind={kind} data={query.data} currency={currency}/><ReportTable kind={kind} data={query.data} currency={currency}/><p className="text-xs text-muted-foreground">{query.data.rows.length} rows · CSV preserves exact amounts; unavailable values are blank.</p></>:<div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No report data for this period and currency. Try changing the filters.</div>}</Card>:null}
    </div>;
}
