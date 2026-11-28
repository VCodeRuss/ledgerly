import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
const tones = { neutral: "bg-muted text-muted-foreground", accent: "bg-accent text-accent-foreground", success: "bg-success-surface text-success", warning: "bg-warning-surface text-warning", destructive: "bg-destructive-surface text-destructive" };
export function IconChip({ icon: Icon, tone = "neutral", className }: { icon: LucideIcon; tone?: keyof typeof tones; className?: string }) { return <span aria-hidden="true" data-slot="icon-chip" className={cn("inline-grid size-10 shrink-0 place-items-center rounded-lg", tones[tone], className)}><Icon className="size-5" strokeWidth={1.75} /></span>; }
