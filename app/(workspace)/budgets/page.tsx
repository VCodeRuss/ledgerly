import { BudgetsView } from "@/components/features/budgets/budgets-view";
export default function BudgetsPage() { return <BudgetsView demo={process.env.DEMO === "1"} />; }

export const metadata = { title: 'Budgets', description: 'Plan spending and track budget progress.' };
