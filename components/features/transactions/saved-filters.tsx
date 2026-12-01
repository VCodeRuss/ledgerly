"use client";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { addSavedFilter, parseSavedFilters } from "@/lib/firefly/saved-transaction-filters";
import type { Filters } from "@/lib/firefly/transactions-model";

const eventName="ledgerly-transaction-filters";
function subscribe(notify:()=>void){window.addEventListener("storage",notify);window.addEventListener(eventName,notify);return()=>{window.removeEventListener("storage",notify);window.removeEventListener(eventName,notify);};}
export function SavedFilters({scope,draft,disabled,apply}:{scope:string;draft:Filters;disabled:boolean;apply:(f:Filters)=>void}){
  const key=`ledgerly.transaction-filters.v1.${scope}`;
  const raw=useSyncExternalStore(subscribe,()=>{try{return localStorage.getItem(key);}catch{return null;}},()=>null);
  const rows=parseSavedFilters(raw);
  const [name,setName]=useState("");const [selected,setSelected]=useState("");const [error,setError]=useState("");
  const current=rows.find(r=>r.name===selected);
  function write(next:typeof rows){localStorage.setItem(key,JSON.stringify(next));window.dispatchEvent(new Event(eventName));setError("");}
  return <section className="space-y-2 border-t border-border pt-3" aria-label="Saved filters">
    <p className="text-xs text-muted-foreground">Save the current filters on this browser for this connection. Search text and dates are stored locally; avoid saving sensitive text on a shared device.</p>
    <div className="flex flex-wrap gap-2"><Input className="min-w-0 flex-1 basis-40" aria-label="Filter name" maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="Filter name"/><Button variant="outline" disabled={disabled||!name.trim()} onClick={()=>{try{write(addSavedFilter(rows,name,draft));setName("");}catch{setError("Could not save filter. Choose a unique name and valid filters; browser storage must be available (up to 20 filters).");}}}>Save filter</Button></div>
    <div className="flex flex-wrap gap-2"><Select className="min-w-0 flex-1 basis-40" aria-label="Saved filter" value={current?.name??""} onChange={e=>setSelected(e.target.value)}><option value="">Choose saved filter</option>{rows.map(r=><option key={r.name} value={r.name}>{r.name}</option>)}</Select><Button variant="outline" disabled={disabled||!current} onClick={()=>{if(current)apply({...current.filters});}}>Load filter</Button><Button variant="outline" disabled={disabled||!current} onClick={()=>{try{write(rows.filter(r=>r.name!==selected));setSelected("");}catch{setError("Could not remove filter.");}}}>Remove filter</Button></div>
    {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  </section>;
}
