import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn("h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-foreground placeholder:text-muted-foreground transition-colors duration-200 aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm", className)} {...props} />;
}
