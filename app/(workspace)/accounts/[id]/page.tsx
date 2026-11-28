import { AccountDetail } from "@/components/features/accounts/account-detail";
import { notFound } from "next/navigation";
export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  return <AccountDetail id={id} demo={process.env.DEMO === "1"} />;
}

export const metadata = { title: 'Account details', description: 'View account balances and activity.' };
