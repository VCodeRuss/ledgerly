"use client";
import { userErrorMessage } from "@/lib/ui/error-messages";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { deleteEverydayRecord } from "@/lib/firefly/everyday-delete-api";
import { deletionDetails, type DeleteTarget } from "@/lib/firefly/everyday-delete-model";

export function EverydayDeleteDialog({target,close,onDeleted}:{target:DeleteTarget;close:()=>void;onDeleted:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null),lock=useRef(false),id=useId(),qc=useQueryClient();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const details=deletionDetails(target);
  useEffect(()=>{const el=ref.current;el?.showModal();return()=>{el?.close();};},[]);
  async function submit(e:FormEvent) {
    e.preventDefault();if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try {await deleteEverydayRecord(target);void qc.invalidateQueries();onDeleted();}
    catch(err) {setError(userErrorMessage(err,"write"));void qc.invalidateQueries();}
    finally {lock.current=false;setBusy(false);}
  }
  return <dialog ref={ref} aria-labelledby={`${id}-title`} aria-describedby={`${id}-warning`} onCancel={e=>{e.preventDefault();if(!lock.current)close();}} className="ledgerly-overlay fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-xl border border-border bg-card p-5 text-foreground shadow-card sm:p-6">
    <form onSubmit={submit} className="space-y-4"><h2 id={`${id}-title`} className="text-xl font-semibold">Delete {details.label}?</h2><p className="break-words rounded-lg border border-border bg-muted p-3 text-sm font-medium">{details.name}</p><p id={`${id}-warning`} className="text-sm leading-6 text-muted-foreground">{details.warning} This cannot be undone.</p>
    {error&&<div role="alert" className="break-words text-sm text-destructive">{error} Close and refresh to verify the current state before trying again.</div>}
    <footer className="flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button autoFocus variant="outline" disabled={busy} onClick={close}>Cancel</Button><Button type="submit" variant="destructive" disabled={busy||!!error}>{busy?"Deleting…":`Delete ${details.label}`}</Button></footer></form>
  </dialog>;
}
