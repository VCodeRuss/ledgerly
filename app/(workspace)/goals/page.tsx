import { GoalsView } from "@/components/features/goals/goals-view";
export default function GoalsPage() { return <GoalsView demo={process.env.DEMO === "1"}/>; }

export const metadata = { title: 'Goals', description: 'Track progress toward your goals.' };
