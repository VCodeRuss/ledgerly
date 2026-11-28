import { displayCookie } from "./display-preferences";

export const themes = ["system", "light", "dark"] as const;
export type Theme = typeof themes[number];
export const themeCookie = "ledgerly_theme";
export const sidebarCookie = "ledgerly_sidebar";
export const shortcutsCookie = "ledgerly_shortcuts";
export function readTheme(value: string | undefined): Theme {
  return value === "light" || value === "dark" ? value : "system";
}
export function preferenceCookie(name: typeof themeCookie | typeof sidebarCookie | typeof shortcutsCookie | typeof displayCookie, value: string, secure: boolean) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=31536000; SameSite=Lax${secure ? "; Secure" : ""}`;
}
