"use client";
import { useDisplayPreferences } from "@/lib/shell/display-context";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/money/format";
export function MoneyText({ amount, currency, decimalPlaces, locale, symbol, tone = "neutral", size = "body", className }: { amount: string; currency: string; decimalPlaces: number; locale?: string; symbol?: string | null; tone?: "neutral" | "positive" | "negative"; size?: "body" | "large" | "hero"; className?: string }) {
  const {numberLocale} = useDisplayPreferences();
  return <span data-slot="money-text" className={cn("money-text inline-block max-w-full break-words", { neutral: "text-foreground", positive: "text-success", negative: "text-destructive" }[tone], { body: "text-base font-medium", large: "text-[28px] font-normal tracking-tight", hero: "text-[40px] leading-tight font-light tracking-[-0.04em]" }[size], className)}>{formatMoney(amount, currency, decimalPlaces, locale??numberLocale,symbol)}</span>;
}
