import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
const tones = { neutral: "bg-muted text-muted-foreground", accent: "bg-accent text-accent-foreground", success: "bg-success-surface text-success", warning: "bg-warning-surface text-warning", destructive: "bg-destructive-surface text-destructive" };
export function Badge({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: keyof typeof tones }) { return <span data-slot="badge" className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium", tones[tone], className)} {...props} />; }
