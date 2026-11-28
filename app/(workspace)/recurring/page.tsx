import { RecurrencesView } from "@/components/features/recurring/recurrences-view";
export default function RecurringPage(){return <RecurrencesView demo={process.env.DEMO === "1"}/>;}

export const metadata = { title: 'Recurring transactions', description: 'Manage recurring transactions.' };
