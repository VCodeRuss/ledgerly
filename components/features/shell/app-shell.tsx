"use client";
import { TESTED_VERSION } from "@/lib/firefly/version";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PanelLeftClose, PanelLeftOpen, Search, Plus, X, Menu, Keyboard } from "lucide-react";
import { LedgerlyMark, LedgerlyWordmark } from "@/components/ui/ledgerly-brand";
import { DashboardGlyph, TransactionsGlyph, AccountsGlyph, BudgetsGlyph, SubscriptionsGlyph, GoalsGlyph, ReportsGlyph, RulesGlyph, SettingsGlyph, RecurringGlyph, CategoriesGlyph, type LedgerGlyphProps } from "@/components/ui/ledgerly-glyphs";
import { useTransactionEditor } from "../transactions/transaction-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { filterSections, findSection, mobileSections, periods, sections, shortcutSection, type Period, type SectionId } from "@/lib/shell/navigation";
import { useDisplayPreferences, WorkspaceThemeContext } from "@/lib/shell/display-context";
import { PeriodContext } from "@/lib/shell/period-context";
import { preferenceCookie, sidebarCookie, themeCookie, shortcutsCookie, themes, type Theme } from "@/lib/shell/preferences";

const icons: Record<SectionId, (props: LedgerGlyphProps) => ReactNode> = {
  dashboard: DashboardGlyph, transactions: TransactionsGlyph, accounts: AccountsGlyph, budgets: BudgetsGlyph,
  subscriptions: SubscriptionsGlyph, goals: GoalsGlyph, reports: ReportsGlyph, rules: RulesGlyph, settings: SettingsGlyph,
};
const groups = ["Money", "Planning", "Preferences"] as const;
const mobileLabels: Partial<Record<SectionId, string>> = { dashboard: "Home", transactions: "Activity", accounts: "Accounts", budgets: "Budgets" };
const themeLabels: Record<Theme, string> = { system: "System", light: "Light", dark: "Dark" };

function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return <Link prefetch={false} href="/dashboard" aria-label="Ledgerly home" className={cn("flex min-h-11 shrink-0 items-center gap-3 rounded-md px-3 text-sm font-semibold tracking-tight", collapsed && "justify-center px-0")}>
    <span className="grid size-8 shrink-0 place-items-center"><LedgerlyMark /></span>{!collapsed && <LedgerlyWordmark />}
  </Link>;
}
function isEditing(target: EventTarget | null) {
  return target instanceof Element && !!target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']");
}

export function AppShell({ children, demo, version, warning, initialTheme, initialCollapsed, initialShortcuts }: {
  children: ReactNode; demo: boolean; version?: string; warning: boolean; initialTheme: Theme; initialCollapsed: boolean; initialShortcuts: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const route = pathname.split("/")[1] || "dashboard";
  const active = findSection(route === "recurring" ? "subscriptions" : route === "categories" ? "settings" : route);
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [shortcuts, setShortcuts] = useState(initialShortcuts);
  const [theme, setTheme] = useState(initialTheme);
  const {dashboardRange} = useDisplayPreferences();
  const [period, setPeriod] = useState<Period>(dashboardRange);
  const [query, setQuery] = useState("");
  const palette = useRef<HTMLDialogElement>(null);
  const { openNew } = useTransactionEditor();
  const search = useRef<HTMLInputElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const prefixAt = useRef<number | null>(null);
  const results = filterSections(query);
  const additionalPages = [{href:"/recurring",label:"Recurring transactions",icon:RecurringGlyph},{href:"/categories",label:"Categories & tags",icon:CategoriesGlyph}].filter(page=>page.label.toLowerCase().includes(query.trim().toLowerCase()));

  const openPalette = useCallback(() => {
    if (document.querySelector("dialog[open]:not([aria-labelledby=palette-title])")) return;
    setQuery("");
    if (palette.current && !palette.current.open) palette.current.showModal();
    search.current?.focus();
  }, []);
  const openAdd = useCallback(() => {
    if (palette.current?.open) palette.current.close();
    openNew();
  }, [openNew]);
  const go = useCallback((id: SectionId) => {
    palette.current?.close();
    router.push(id === "transactions" ? `/transactions?period=${encodeURIComponent(period)}` : `/${id}`);
  }, [router, period]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing) return;
      if (typeof event.key !== "string") return;
      const key = event.key.toLowerCase();
      if ((event.metaKey || event.ctrlKey) && !event.altKey && key === "k") {
        event.preventDefault();
        if (palette.current?.open) palette.current.close(); else openPalette();
        prefixAt.current = null;
        return;
      }
      if (!shortcuts || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || isEditing(event.target) || document.querySelector("dialog[open]")) {
        prefixAt.current = null;
        return;
      }
      const pending = prefixAt.current !== null && Date.now() - prefixAt.current < 1200;
      prefixAt.current = null;
      if (pending) {
        const section = shortcutSection(key);
        if (section) { event.preventDefault(); go(section.id); return; }
      }
      if (key === "g") prefixAt.current = Date.now();
      else if (key === "n") { event.preventDefault(); openAdd(); }
      else if (key === "/") { event.preventDefault(); openPalette(); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, openAdd, openPalette, shortcuts]);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const update = () => document.documentElement.style.setProperty("--ledgerly-header-height", `${header.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => { observer.disconnect(); document.documentElement.style.removeProperty("--ledgerly-header-height"); };
  }, []);

  function changeTheme(value: Theme) {
    setTheme(value);
    if (value === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    document.cookie = preferenceCookie(themeCookie, value, location.protocol === "https:");
  }
  function searchTransactions() {
    const term = query.trim();
    palette.current?.close();
    router.push(`/transactions?q=${encodeURIComponent(term)}&period=${encodeURIComponent(period)}`);
  }
  function changePeriod(value: Period) {
    setPeriod(value);
    if (active?.id === "transactions") {
      const params = new URLSearchParams(window.location.search);
      params.set("period", value);
      router.push(`/transactions?${params.toString()}`);
    }
  }
  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = preferenceCookie(sidebarCookie, next ? "collapsed" : "expanded", location.protocol === "https:");
  }

  return <div className="min-h-dvh bg-background text-foreground">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">Skip to content</a>
    <div className="ledgerly-workspace lg:min-h-dvh" data-sidebar={collapsed ? "collapsed" : "expanded"}>
      <aside id="desktop-sidebar" className="sticky top-0 hidden h-dvh max-h-dvh min-h-0 min-w-0 flex-col self-start overflow-hidden border-r border-border bg-card p-3 lg:flex" aria-label="Sidebar">
        <Brand collapsed={collapsed} />
        <nav aria-label="Main navigation" className="ledgerly-sidebar-scroll mt-2 min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden px-0.5 py-1">
          {groups.map(group => <div key={group}>
            {!collapsed && <p className="ledgerly-shell-group mb-1 px-3 text-xs font-medium text-muted-foreground">{group}</p>}
            <div className="space-y-0.5">{sections.filter(section => section.group === group).map(section => {
              const Icon = icons[section.id];
              const selected = active?.id === section.id;
              return <div key={section.id}><Link prefetch={false} href={section.id === "transactions" ? `/transactions?period=${encodeURIComponent(period)}` : `/${section.id}`} title={collapsed ? section.label : undefined} aria-label={section.label} aria-current={selected ? (route === section.id ? "page" : "location") : undefined} className={cn("ledgerly-nav-link flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-200", collapsed && "justify-center px-0", selected ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
                <Icon size={18} aria-hidden="true" className="shrink-0" />{!collapsed && <span className="min-w-0 truncate">{section.label}</span>}
              </Link>
              {section.id === "subscriptions" && !collapsed && <Link prefetch={false} href="/recurring" aria-current={route === "recurring" ? "page" : undefined} className={cn("ml-6 mt-1 flex min-h-9 items-center gap-2 rounded-md px-2 text-xs font-medium",route === "recurring" ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}><RecurringGlyph size={15} aria-hidden="true"/>Recurring transactions</Link>}
              </div>;
            })}</div>
          </div>)}
        </nav>
        <div className="mt-2 shrink-0 border-t border-border pt-2">
          <div className={cn("flex min-h-9 items-center gap-2 px-3 text-xs text-muted-foreground", collapsed && "justify-center px-0")} title={demo ? "Demo mode" : `Firefly III ${version || ""}`}>
            <span className={cn("size-2 shrink-0 rounded-full", warning ? "bg-warning" : "bg-success")} aria-hidden="true" />{collapsed ? <span className="sr-only">{demo ? "Demo mode" : "Firefly III connected"}</span> : <span>{demo ? "Demo mode" : "Firefly III connected"}</span>}
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header ref={headerRef} className="ledgerly-topbar sticky top-0 z-20 border-b border-border">
          <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-3 sm:gap-3 sm:px-6 lg:px-6 lg:py-2">
            <div className="flex min-w-0 items-center gap-2 lg:hidden"><Brand /></div>
            <Button variant="ghost" size="icon" onClick={toggleSidebar} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-controls="desktop-sidebar" aria-expanded={!collapsed} className="hidden text-muted-foreground lg:inline-flex">
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
            <Button variant="outline" onClick={openPalette} className="hidden min-w-0 flex-1 justify-start gap-3 text-muted-foreground lg:flex lg:max-w-[360px]" aria-label="Search or jump to… Ctrl K"><Search /><span className="min-w-0 flex-1 truncate text-left">Search or jump to…</span><kbd className="rounded-sm border border-border px-1.5 py-0.5 text-xs">Ctrl K</kbd></Button>
            <div className="flex shrink-0 items-center gap-2 lg:ml-auto">
              <Button variant="ghost" size="icon" aria-label="Search or navigate" onClick={openPalette} className="lg:hidden"><Search /></Button>
              <div className="w-[100px] sm:w-[116px]"><Select aria-label="Color theme" value={theme} onChange={event => changeTheme(event.target.value as Theme)}>{themes.map(item => <option value={item} key={item}>{themeLabels[item]}</option>)}</Select></div>
              <Button variant="ghost" size="icon" aria-label="All pages" className="lg:hidden" onClick={openPalette}><Menu /></Button>
              <div className="hidden w-[142px] sm:block"><Select aria-label="Global date range" value={period} onChange={event => changePeriod(event.target.value as Period)}>{periods.map(item => <option key={item}>{item}</option>)}</Select></div>
              <Button onClick={openAdd} className="hidden lg:inline-flex"><Plus /> Add transaction</Button>
            </div>
            <div className="w-full sm:hidden"><Select aria-label="Global date range" value={period} onChange={event => changePeriod(event.target.value as Period)}>{periods.map(item => <option key={item}>{item}</option>)}</Select></div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1520px] px-4 pt-5 pb-28 sm:px-6 lg:pb-8">
          {demo && <p role="status" className="mb-4 text-xs font-medium text-muted-foreground">Demo mode · Read-only sample data</p>}
          {warning && <p role="status" className="mb-4 rounded-md border border-border bg-warning-surface p-3 text-sm text-warning">Connected: Firefly III {version}. Tested: Firefly III {TESTED_VERSION}. Some features may not work.</p>}
          <WorkspaceThemeContext.Provider value={theme}><PeriodContext.Provider value={period}>{children}</PeriodContext.Provider></WorkspaceThemeContext.Provider>
        </main>
      </div>
    </div>
    <nav aria-label="Mobile navigation" className="ledgerly-mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-center gap-1 border-t border-border bg-card px-2 pt-2 lg:hidden">
      {mobileSections.map((id, index) => {
        const section = findSection(id)!;
        const Icon = icons[id];
        const selected = active?.id === id;
        return <Link prefetch={false} key={id} href={id === "transactions" ? `/transactions?period=${encodeURIComponent(period)}` : `/${id}`} aria-label={id === "dashboard" ? "Home (Dashboard)" : id === "transactions" ? "Activity (Transactions)" : section.label} aria-current={selected ? "page" : undefined} className={cn("ledgerly-mobile-link flex min-h-12 flex-col items-center justify-center gap-1 rounded-md text-xs font-medium", ["col-start-1", "col-start-2", "col-start-4", "col-start-5"][index], selected ? "text-accent-foreground" : "text-muted-foreground hover:bg-muted", "row-start-1")}><Icon size={20} aria-hidden="true" /><span>{mobileLabels[id]}</span></Link>;
      })}
      <Button aria-label="Add transaction" onClick={openAdd} className="col-start-3 row-start-1 mx-auto -mt-6 size-12 rounded-xl p-0 shadow-card"><Plus className="!size-6" /></Button>
    </nav>
    <dialog ref={palette} aria-labelledby="palette-title" className="ledgerly-overlay fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-xl border border-border bg-card p-4 text-foreground shadow-card lg:inset-0 lg:m-auto lg:w-[calc(100%_-_2rem)] lg:max-w-lg lg:rounded-xl lg:p-6">
      <div className="flex items-center justify-between gap-3"><h2 id="palette-title" className="text-xl font-semibold tracking-tight">Jump to</h2><Button size="icon" variant="ghost" aria-label="Close search" onClick={() => palette.current?.close()}><X /></Button></div>
      <p className="mb-4 text-sm text-muted-foreground">Find a page or search transaction descriptions.</p>
      <Input ref={search} aria-label="Find a page or transaction" placeholder="Search pages or transactions…" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (results[0]) go(results[0].id); else if(additionalPages[0]) {palette.current?.close();router.push(additionalPages[0].href);} else if (query.trim()) searchTransactions(); } }} />
      <div className="mt-4 space-y-1" role="group" aria-label="Available pages">
        {results.map(section => { const Icon = icons[section.id]; return <button key={section.id} type="button" className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => go(section.id)}><Icon size={18} className="text-muted-foreground" aria-hidden="true" /><span className="flex-1">{section.label}</span>{shortcuts && section.shortcut && <kbd className="text-xs text-muted-foreground">G {section.shortcut.toUpperCase()}</kbd>}</button>; })}
        {additionalPages.map(({href,label,icon:Icon})=><button key={href} type="button" className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted" onClick={()=>{palette.current?.close();router.push(href);}}><Icon size={18} className="text-muted-foreground" aria-hidden="true"/>{label}</button>)}
        {query.trim() && <Button variant="ghost" className="w-full justify-start" onClick={searchTransactions}><Search /> Search transactions for “{query.trim()}”</Button>}
      </div>
      <div className="mt-3 border-t border-border pt-3"><Button variant="ghost" className="w-full justify-start" onClick={openAdd}><Plus /> Add transaction {shortcuts&&<kbd className="ml-auto text-xs text-muted-foreground">N</kbd>}</Button><Button variant="ghost" className="w-full justify-start" aria-pressed={shortcuts} onClick={()=>{const next=!shortcuts;setShortcuts(next);prefixAt.current=null;document.cookie=preferenceCookie(shortcutsCookie,next?"on":"off",location.protocol==="https:");}}><Keyboard/> Single-key shortcuts <span className="ml-auto text-xs text-muted-foreground">{shortcuts?"On":"Off"}</span></Button></div>
    </dialog>
  </div>;
}
