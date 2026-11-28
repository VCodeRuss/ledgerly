import { SubscriptionsView } from "@/components/features/subscriptions/subscriptions-view";
export default function SubscriptionsPage() { return <SubscriptionsView demo={process.env.DEMO === "1"}/>; }

export const metadata = { title: 'Subscriptions', description: 'Track expected subscription payments.' };
