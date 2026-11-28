export type Kind = "category" | "tag";
export const colors = { neutral: "", indigo: "6366F1", green: "16805D", amber: "B7791F", rose: "B45370" } as const;
export type Color = keyof typeof colors;
export const iconNames = ["default", "basket", "coffee", "home", "car", "health", "zap", "wallet", "tag"] as const;
export type IconName = typeof iconNames[number];
export type Appearance = { icon: IconName; color: Color };
export const defaultAppearance: Appearance = { icon: "default", color: "neutral" };
export function colorFromHex(hex: string | null): Color {
  const normalized = (hex ?? "").replace(/^#/, "").toUpperCase();
  return (Object.keys(colors) as Color[]).find(key => colors[key] === normalized) ?? "neutral";
}
export function cleanName(name: string) {
  const result = name.trim();
  if (!result) throw new Error("Enter a name.");
  if (result.length > 255) throw new Error("Use 255 characters or fewer.");
  return result;
}
export function categoryBody(name: string, notes: string, color: Color, existingColor?: string | null) {
  // Preserve an external color if the user has not changed the displayed selection.
  return { name: cleanName(name), notes: notes.trim() || null, color: existingColor !== undefined && color === colorFromHex(existingColor) ? existingColor : colors[color] || null };
}
export function tagBody(name: string, description: string) {
  return { tag: cleanName(name), description: description.trim() || null };
}
export function appearanceKey(kind: Kind, id: string, demo: boolean) { return `${demo ? "demo" : "live"}:${kind}:${id}`; }
export function parseAppearance(raw: string | null): Appearance {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<Appearance> | null;
    return { icon: value && iconNames.includes(value.icon as IconName) ? value.icon! : "default", color: value && Object.hasOwn(colors, value.color ?? "") ? value.color! : "neutral" };
  } catch { return defaultAppearance; }
}
