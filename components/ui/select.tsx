import type { ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return <span className="relative block w-full min-w-0"><select data-slot="select" className={cn("h-11 w-full appearance-none rounded-md border border-input bg-card px-3 pr-10 text-base text-foreground aria-invalid:border-destructive disabled:opacity-50 sm:text-sm", className)} {...props}>{children}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /></span>;
}
