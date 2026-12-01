"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Keep native disclosure and form controls mounted; reveal a section on a new validation failure. */
export function FormDisclosure({label,children,revealError}:{label:ReactNode;children:ReactNode;revealError?:object}) {
  const ref=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{if(revealError&&ref.current)ref.current.open=true;},[revealError]);
  return <details ref={ref} className="rounded-md border border-border px-3 py-2"><summary className="cursor-pointer text-xs text-muted-foreground">{label}</summary><div className="mt-3 space-y-3">{children}</div></details>;
}
