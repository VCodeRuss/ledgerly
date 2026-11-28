import { AccountsView } from "@/components/features/accounts/accounts-view";
export default function AccountsPage() { return <AccountsView demo={process.env.DEMO === "1"} />; }

export const metadata = { title: 'Accounts', description: 'Manage your accounts and balances.' };
