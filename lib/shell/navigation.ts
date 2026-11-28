export const sections = [
  { id: "dashboard", label: "Dashboard", description: "Your financial overview, all in one place.", task: "T2.3", shortcut: "d", group: "Money" },
  { id: "transactions", label: "Transactions", description: "Browse and manage money moving in and out.", task: "T1.3", shortcut: "t", group: "Money" },
  { id: "accounts", label: "Accounts", description: "See your accounts and their balances.", task: "T1.2", shortcut: "a", group: "Money" },
  { id: "budgets", label: "Budgets", description: "Plan your spending and follow your progress.", task: "T2.2", shortcut: "b", group: "Money" },
  { id: "subscriptions", label: "Subscriptions", description: "Track upcoming subscription payments.", task: "T3.1", shortcut: null, group: "Planning" },
  { id: "goals", label: "Goals", description: "Track progress toward your goals.", task: "T3.3", shortcut: null, group: "Planning" },
  { id: "reports", label: "Reports", description: "Understand your finances over time.", task: "T2.4", shortcut: null, group: "Planning" },
  { id: "rules", label: "Rules", description: "Manage your Firefly III rules.", task: "T3.4", shortcut: null, group: "Planning" },
  { id: "settings", label: "Settings", description: "Manage your Ledgerly preferences and connection.", task: "T4.1", shortcut: null, group: "Preferences" },
] as const;
export type Section = typeof sections[number];
export type SectionId = Section["id"];
export function findSection(id: string): Section | undefined { return sections.find(section => section.id === id); }
export function filterSections(query: string): Section[] {
  const term = query.trim().toLowerCase();
  return sections.filter(section => `${section.label} ${section.description}`.toLowerCase().includes(term));
}
export function shortcutSection(key: string): Section | undefined {
  return sections.find(section => section.shortcut === key.toLowerCase());
}
export const mobileSections = ["dashboard", "transactions", "accounts", "budgets"] as const;
export const periods = ["This month", "Last 30 days", "This year"] as const;
export type Period = typeof periods[number];
