"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Info, X } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/utils";
export type ToastMessage = { title: string; description?: string; tone?: "success" | "error" | "neutral"; action?: { label: string; run: () => void } };
export function useToast() {
  const [message, setMessage] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dismiss = useCallback(() => { if (timer.current) clearTimeout(timer.current); timer.current = null; setMessage(null); }, []);
  const show = useCallback((next: ToastMessage) => { if (timer.current) clearTimeout(timer.current); setMessage(next); timer.current = next.action ? null : setTimeout(() => setMessage(null), 6000); }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { message, show, dismiss };
}
export function Toast({ message, onDismiss }: { message: ToastMessage | null; onDismiss: () => void }) {
  const Icon = message?.tone === "success" ? CheckCircle2 : Info;
  let contents: ReactNode = null;
  if (message) contents = <><Icon aria-hidden="true" className={cn("mt-1 size-5 shrink-0", message.tone === "success" ? "text-success" : message.tone === "error" ? "text-destructive" : "text-muted-foreground")} /><div className="min-w-0 flex-1"><p className="text-sm font-medium">{message.title}</p>{message.description && <p className="mt-1 text-xs leading-5 text-muted-foreground">{message.description}</p>}{message.action && <Button variant="ghost" size="sm" onClick={() => { message.action?.run(); onDismiss(); }}>{message.action.label}</Button>}</div><Button variant="ghost" size="icon" aria-label="Dismiss notification" onClick={onDismiss}><X /></Button></>;
  return <div data-slot="toast" role="status" aria-live="polite" aria-atomic="true" className={cn(message && "flex items-start gap-3 rounded-lg border border-border bg-card p-3 shadow-card")}>{contents}</div>;
}
