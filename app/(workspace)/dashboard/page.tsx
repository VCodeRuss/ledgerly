import { DashboardView } from "@/components/features/dashboard/dashboard-view";
export default function DashboardPage() { return <DashboardView demo={process.env.DEMO === "1"}/>; }

export const metadata = { title: 'Dashboard', description: 'View your balances, spending and upcoming payments.' };
