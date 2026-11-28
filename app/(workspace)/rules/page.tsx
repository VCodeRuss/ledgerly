import { RulesView } from "@/components/features/rules/rules-view";
export default function RulesPage(){return <RulesView demo={process.env.DEMO==="1"}/>;}

export const metadata = { title: 'Rules', description: 'Manage automatic transaction rules.' };
