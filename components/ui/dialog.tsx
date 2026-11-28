"use client";

import { useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/utils";

export interface OverlayProps {
  trigger: string;
  title: string;
  description: string;
  children?: ReactNode;
  confirmLabel?: string;
  onConfirm?: () => void;
}

/** Native modal provides focus containment, Escape and focus restoration. */
export function Overlay({ trigger, title, description, children, confirmLabel = "Done", onConfirm, sheet = false }: OverlayProps & { sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  return <>
    <Button variant="outline" onClick={() => ref.current?.showModal()}>{trigger}</Button>
    <dialog ref={ref} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} className={cn("ledgerly-overlay fixed max-h-[90dvh] overflow-y-auto border border-border bg-card p-6 text-foreground shadow-card", sheet ? "inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-xl sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:max-h-dvh sm:w-[440px] sm:rounded-none sm:border-y-0 sm:border-r-0" : "inset-0 m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl")}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0"><h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">{title}</h2><p id={`${id}-description`} className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p></div>
        <Button size="icon" variant="ghost" aria-label="Close" onClick={() => ref.current?.close()}><X /></Button>
      </div>
      {children && <div className="mt-6">{children}</div>}
      <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-border pt-4"><Button variant="outline" onClick={() => ref.current?.close()}>Cancel</Button><Button onClick={() => { onConfirm?.(); ref.current?.close(); }}>{confirmLabel}</Button></div>
    </dialog>
  </>;
}
export function Dialog(props: OverlayProps) { return <Overlay {...props} />; }
