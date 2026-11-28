import { ReportsView } from "@/components/features/reports/reports-view";
export default function ReportsPage() { return <ReportsView demo={process.env.DEMO === "1"}/>; }

export const metadata = { title: 'Reports', description: 'Review your financial reports.' };
