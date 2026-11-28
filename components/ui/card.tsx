import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
export function Card({ className, ...props }: ComponentProps<"div">) { return <div data-slot="card" className={cn("rounded-xl border border-border bg-card p-4 text-card-foreground shadow-card sm:p-6", className)} {...props} />; }
export function CardTitle({ className, ...props }: ComponentProps<"h3">) { return <h3 className={cn("text-base font-semibold tracking-tight", className)} {...props} />; }
export function CardDescription({ className, ...props }: ComponentProps<"p">) { return <p className={cn("text-sm leading-6 text-muted-foreground", className)} {...props} />; }
