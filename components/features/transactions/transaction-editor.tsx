"use client";

import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Toast, useToast } from "@/components/ui/toast";

const TransactionEditorDialog = lazy(() => import("./transaction-editor-dialog"));
type EditorTarget = { id: string | null; clone?: string };
const EditorContext = createContext<{openNew:()=>void;openEdit:(id:string)=>void;openClone:(id:string)=>void}|null>(null);
export function useTransactionEditor(){const ctx=useContext(EditorContext);if(!ctx)throw new Error("Transaction editor provider is missing");return ctx;}

function EditorLoading({close}:{close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  const title=useId();
  useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close();};},[]);
  return <dialog ref={ref} aria-labelledby={title} onCancel={event=>{event.preventDefault();close();}} className="ledgerly-overlay ledgerly-editor fixed inset-x-0 bottom-0 top-auto m-0 max-h-[92dvh] w-full max-w-none rounded-t-xl border border-border bg-card p-5 text-foreground shadow-card sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[520px] sm:rounded-none sm:border-y-0 sm:border-r-0 sm:p-6">
    <h2 id={title} className="text-xl font-semibold tracking-tight">Loading transaction editor</h2>
    <p role="status" className="my-4 text-sm text-muted-foreground">Preparing the form…</p>
    <Button variant="outline" onClick={close}>Cancel</Button>
  </dialog>;
}
export function TransactionEditorProvider({children,demo}:{children:ReactNode;demo:boolean}){
  const [target,setTarget]=useState<EditorTarget|null>(null);
  const {message,dismiss,show}=useToast();
  const close=useCallback(()=>setTarget(null),[]);
  const actions=useMemo(()=>({openNew:()=>setTarget({id:null}),openEdit:(id:string)=>setTarget({id}),openClone:(id:string)=>setTarget({id,clone:crypto.randomUUID()})}),[]);
  const notify=useCallback((title:string,description?:string,warning?:boolean)=>show({title,description,tone:warning?"error":"success"}),[show]);
  return <EditorContext.Provider value={actions}>
    {children}
    <div className="fixed bottom-24 right-4 z-40 w-[calc(100%-2rem)] max-w-sm lg:bottom-6"><Toast message={message} onDismiss={dismiss}/></div>
    {target&&<Suspense fallback={<EditorLoading close={close}/>}><TransactionEditorDialog target={target} demo={demo} close={close} notify={notify}/></Suspense>}
  </EditorContext.Provider>;
}
