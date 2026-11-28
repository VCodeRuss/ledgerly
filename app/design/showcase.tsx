"use client";

import { useId } from "react";
import { ArrowDownLeft, ArrowUpRight, Coffee, CreditCard, Plus, Wallet, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Card, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Sheet } from "@/components/ui/sheet";
import { Dialog } from "@/components/ui/dialog";
import { Toast, useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { MoneyText } from "@/components/ui/money-text";
import { IconChip } from "@/components/ui/icon-chip";

function SectionLabel({ children }: { children: string }) { return <h3 className="mb-3 text-xs font-medium uppercase tracking-[0.1em] text-muted-foreground">{children}</h3>; }
const swatches = [{ name: "Canvas", cls: "bg-background" }, { name: "Surface", cls: "bg-card" }, { name: "Accent", cls: "bg-primary" }, { name: "Positive", cls: "bg-success-surface" }, { name: "Warning", cls: "bg-warning-surface" }, { name: "Negative", cls: "bg-destructive-surface" }];

export function DesignShowcase({ theme }: { theme: "light" | "dark" }) {
  const id = useId();
  const toast = useToast();
  const notify = () => toast.show({ title: "Transaction saved", description: "A showcase notification. No financial data changed.", tone: "success" });
  return <section data-theme={theme} aria-label={`${theme} theme components`} className="min-w-0 rounded-xl border border-border bg-background p-4 text-foreground sm:p-6">
    <div className="mb-6 flex items-center justify-between gap-3"><h2 className="text-xl font-semibold tracking-tight">{theme === "light" ? "Light theme" : "Dark theme"}</h2><Badge>Indigo</Badge></div>
    <div className="grid gap-6">
      <Card className="space-y-4"><SectionLabel>Typography &amp; money</SectionLabel><div><p className="text-sm text-muted-foreground">Net worth · Example</p><MoneyText amount="124580.00" currency="PHP" decimalPlaces={2} size="hero" /><p className="mt-1 flex items-center gap-1 text-sm text-success"><ArrowUpRight aria-hidden="true" className="size-4" />Illustrative balance</p></div><div className="grid grid-cols-2 gap-3 border-t border-border pt-4"><div><p className="text-xs text-muted-foreground">Income</p><MoneyText amount="2600.00" currency="USD" decimalPlaces={2} tone="positive" size="large" /></div><div><p className="text-xs text-muted-foreground">Spending</p><MoneyText amount="-840.25" currency="USD" decimalPlaces={2} size="large" /></div></div><div className="flex flex-wrap items-baseline gap-x-4 gap-y-2 border-t border-border pt-4"><span className="text-xs">12</span><span className="text-sm">14</span><span className="text-base">16</span><span className="text-xl">20</span><span className="text-[28px]">28</span><span className="text-[40px] font-light">40</span></div></Card>
      <Card><SectionLabel>Palette</SectionLabel><div className="grid grid-cols-3 gap-3 sm:grid-cols-6">{swatches.map(s => <div key={s.name} className="min-w-0"><div className={`h-10 rounded-md border border-border ${s.cls}`} /><p className="mt-2 text-xs text-muted-foreground">{s.name}</p></div>)}</div></Card>
      <Card className="space-y-4"><SectionLabel>Buttons &amp; badges</SectionLabel><div className="flex flex-wrap gap-2"><Button onClick={notify}><Plus />Add transaction</Button><Button variant="outline" onClick={notify}>Secondary</Button><Button variant="ghost" onClick={notify}>Ghost</Button><Button variant="destructive" onClick={() => toast.show({ title: "No transaction deleted", description: "This is a design preview.", tone: "neutral" })}>Delete</Button><Button disabled>Disabled</Button></div><div className="flex flex-wrap gap-2 border-t border-border pt-4"><Badge>Neutral</Badge><Badge tone="accent">Transfer</Badge><Badge tone="success">On track</Badge><Badge tone="warning">Over pace</Badge><Badge tone="destructive">Over budget</Badge></div></Card>
      <Card className="space-y-4"><SectionLabel>Inputs &amp; select</SectionLabel><div className="grid gap-2"><label className="text-sm font-medium" htmlFor={`${id}-description`}>Description</label><Input id={`${id}-description`} placeholder="Coffee, groceries, rent…" /></div><div className="grid gap-2"><label className="text-sm font-medium" htmlFor={`${id}-category`}>Category</label><Select id={`${id}-category`} defaultValue="groceries"><option value="groceries">Groceries</option><option value="dining">Dining</option><option value="utilities">Utilities</option></Select></div><div className="grid gap-2"><label className="text-sm font-medium" htmlFor={`${id}-amount`}>Amount</label><Input id={`${id}-amount`} inputMode="decimal" defaultValue="0.00" aria-invalid="true" aria-describedby={`${id}-amount-error`} /><p id={`${id}-amount-error`} className="text-xs text-destructive">Enter an amount greater than zero.</p></div></Card>
      <Card className="space-y-4"><SectionLabel>Card &amp; icon chips</SectionLabel><CardTitle>Recent transactions</CardTitle><CardDescription>Illustrative list, not live account data.</CardDescription><div className="divide-y divide-border">{[{ icon: Coffee, tone: "warning" as const, label: "Coffee shop", meta: "Dining · Cash", amount: "-4.50" },{ icon: CreditCard, tone: "accent" as const, label: "Groceries", meta: "Groceries · Checking", amount: "-65.25" },{ icon: ArrowDownLeft, tone: "success" as const, label: "Salary", meta: "Income · Checking", amount: "1800.00" }].map(t => <div key={t.label} className="flex items-center gap-3 py-3"><IconChip icon={t.icon} tone={t.tone} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{t.label}</p><p className="truncate text-xs text-muted-foreground">{t.meta}</p></div><MoneyText amount={t.amount} currency="USD" decimalPlaces={2} /></div>)}</div></Card>
      <Card className="space-y-4"><SectionLabel>Sheet, dialog &amp; toast</SectionLabel><div className="flex flex-wrap gap-2"><Sheet trigger="Open sheet" title="Quick add preview" description="A responsive sheet: bottom on phones, side on larger screens." onConfirm={notify} confirmLabel="Done"><div className="grid gap-2"><label htmlFor={`${id}-sheet-note`} className="text-sm font-medium">Description</label><Input id={`${id}-sheet-note`} placeholder="Example transaction" /></div></Sheet><Dialog trigger="Open dialog" title="Confirm action" description="This is a design-only confirmation. No data will be modified." confirmLabel="Confirm" onConfirm={notify} /><Button variant="outline" onClick={notify}>Show toast</Button></div><Toast message={toast.message} onDismiss={toast.dismiss} /></Card>
      <Card className="space-y-4"><SectionLabel>Skeleton &amp; empty state</SectionLabel><div role="status" aria-label="Example loading state" className="flex items-center gap-3"><Skeleton className="size-10 shrink-0" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-2/3" /><Skeleton className="h-3 w-1/3" /></div><Skeleton className="h-5 w-16" /></div><EmptyState icon={ReceiptText} title="No transactions yet" description="Your transactions will appear here once you add your first expense." action={<Button onClick={notify}><Wallet />Add transaction</Button>} /></Card>
    </div>
  </section>;
}
