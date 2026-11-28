import Link from "next/link";
import { notFound } from "next/navigation";
import { DesignShowcase } from "./showcase";
export const dynamic = "force-dynamic";
export default function DesignPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-8 sm:py-12 lg:px-12">
    <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div><div className="mb-6 flex items-center gap-3 text-sm font-semibold"><span aria-hidden="true" className="h-1 w-8 rounded-full bg-primary" />Ledgerly</div><p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Foundation / T0.4</p><h1 className="mt-2 text-[28px] font-semibold tracking-tight sm:text-[40px]">Design system</h1><p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">A calm, precise visual language for money. Explore every component in both themes, with interactive states and keyboard support.</p></div>
      <Link href="/dashboard" className="rounded-md border border-input bg-card px-4 py-3 text-sm font-medium hover:bg-muted">Back to Ledgerly</Link>
    </header>
    <div className="grid min-w-0 gap-6 xl:grid-cols-2"><DesignShowcase theme="light" /><DesignShowcase theme="dark" /></div>
    <footer className="mt-8 border-t border-border pt-4 text-xs text-muted-foreground">Illustrative data only · No Firefly III requests or writes are made from this page.</footer>
  </main>;
}
