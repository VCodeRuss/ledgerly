"use client";
import { useSyncExternalStore } from "react";
import { Tag, ShoppingBasket, Coffee, House, Car, HeartPulse, Zap, Wallet, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { IconChip } from "@/components/ui/icon-chip";
import { appearanceKey, parseAppearance, colorFromHex, type Appearance, type Kind, type IconName, type Color } from "@/lib/firefly/classification-model";
const prefix = "ledgerly.appearance.";
const eventName = "ledgerly-appearance";
const iconMap: Record<IconName, LucideIcon> = { default: Tag, basket: ShoppingBasket, coffee: Coffee, home: House, car: Car, health: HeartPulse, zap: Zap, wallet: Wallet, tag: Tag };
const toneMap = { neutral: "neutral", indigo: "accent", green: "success", amber: "warning", rose: "destructive" } as const;
function subscribe(notify: () => void) {
  window.addEventListener("storage", notify); window.addEventListener(eventName, notify);
  return () => { window.removeEventListener("storage", notify); window.removeEventListener(eventName, notify); };
}
export function useAppearance(kind: Kind, id: string, demo: boolean) {
  const key = prefix + appearanceKey(kind, id, demo);
  const raw = useSyncExternalStore(subscribe, () => { try { return localStorage.getItem(key); } catch { return null; } }, () => null);
  return parseAppearance(raw);
}
export function writeAppearance(kind: Kind, id: string, demo: boolean, value: Appearance | null): boolean {
  try {
    const key = prefix + appearanceKey(kind, id, demo);
    if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key);
    window.dispatchEvent(new Event(eventName)); return true;
  } catch { return false; }
}
export function AppearanceChip({ kind, id, demo, serverColor = null, fallback = Tag, fallbackTone = "neutral", preview, className }: { kind: Kind; id: string; demo: boolean; serverColor?: string | null; fallback?: LucideIcon; fallbackTone?: keyof typeof toneMap; preview?: Appearance; className?: string }) {
  const saved = useAppearance(kind, id, demo);
  const current = preview ?? saved;
  const color: Color = preview ? preview.color : kind === "category" ? colorFromHex(serverColor) : saved.color;
  return <IconChip icon={current.icon === "default" ? fallback : iconMap[current.icon]} tone={toneMap[color === "neutral" ? fallbackTone : color]} className={className}/>;
}

export function TagLabel({ id, name, demo }: { id: string; name: string; demo: boolean }) {
  const saved = useAppearance("tag", id, demo);
  const Icon = iconMap[saved.icon];
  return <Badge tone={toneMap[saved.color]} className="gap-1">{saved.icon !== "default" && <Icon size={12} aria-hidden="true"/>}{name}</Badge>;
}
