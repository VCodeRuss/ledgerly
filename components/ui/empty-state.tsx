import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { IconChip } from "./icon-chip";
export function EmptyState({ icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) { return <div data-slot="empty-state" className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-background/50 px-4 py-10 text-center"><IconChip icon={icon} tone="accent" /><h3 className="text-base font-semibold">{title}</h3><p className="max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>{action && <div className="mt-1">{action}</div>}</div>; }
