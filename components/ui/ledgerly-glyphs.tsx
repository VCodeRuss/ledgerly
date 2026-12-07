import type { SVGProps } from "react";

export type LedgerGlyphProps = Omit<SVGProps<SVGSVGElement>, "width" | "height" | "viewBox" | "children"> & { size?: number };

function Glyph({ size = 18, paths, ...props }: LedgerGlyphProps & { paths: readonly string[] }) {
  return <svg {...props} data-ledger-glyph="" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
    {paths.map((d, index) => <path key={d} d={d} fillRule="evenodd" opacity={[1, .75, .60, .8][index]} className={index === 2 ? "opacity-[.74] [html[data-theme=dark]_&]:opacity-60 dark:[html:not([data-theme])_&]:opacity-60" : undefined} />)}
  </svg>;
}

export function DashboardGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M3 3H10L15 7H8Z", "M12 3H16L22 7H18Z", "M3 10H8L14 14V22H3Z", "M17 10L22 14V22H17Z"]} />;
}

export function TransactionsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 4H16V1L23 7L16 13V10H8Z", "M22 14H8V11L1 17L8 23V20H16Z"]} />;
}

export function AccountsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 3H16L22 7H8Z", "M2 9H16L22 13H8Z", "M2 15H16L22 19H8Z"]} />;
}

export function BudgetsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 3H16L22 7H8Z", "M2 10H11L17 14H8Z", "M2 17H6L12 21H8Z"]} />;
}

export function SubscriptionsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M3 3H16L22 9H9Z", "M22 11V20H9L3 14H16V11Z"]} />;
}

export function GoalsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 21L11 4L15 11L9 21Z", "M12 21L17 11L23 21Z", "M11 1L14 4L11 7L8 4Z"]} />;
}

export function ReportsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 15H6L9 18V22H2Z", "M10 9H14L17 12V22H10Z", "M18 2H21L24 5V22H18Z"]} />;
}

export function RulesGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 2H10L14 6H6Z", "M10 9H18L22 13H14Z", "M2 16H10L14 20H6Z", "M14 16H18L22 20H18Z"]} />;
}

export function SettingsGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 4H16L22 8H8Z", "M2 10H8L14 14H8Z", "M16 10H22V14H20Z", "M2 16H12L18 20H8Z"]} />;
}

export function RecurringGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M3 3H16L22 9H12V6H6Z", "M21 21H8L2 15H12V18H18Z", "M18 10H22V15L18 12Z", "M2 9L6 12V14H2Z"]} />;
}

export function CategoriesGlyph(props: LedgerGlyphProps) {
  return <Glyph {...props} paths={["M2 3H11L19 11L11 19L2 10Z M5 6H8V9H5Z", "M14 3H17L24 10L16 18L14 16L21 9Z"]} />;
}

