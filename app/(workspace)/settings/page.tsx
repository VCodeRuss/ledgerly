import { publicBase, envCredentials, dataImporterUrl } from "@/lib/firefly/config";
import { SettingsView } from "@/components/features/settings/settings-view";
export default async function SettingsPage(){
  const demo=process.env.DEMO==="1";
  // Only public links and booleans reach the browser. Never pass credentials.
  return <SettingsView demo={demo} managed={!demo&&!!envCredentials()} publicUrl={demo?null:publicBase()} importerUrl={demo?null:dataImporterUrl()}/>;
}

export const metadata = { title: 'Settings', description: 'Manage your preferences and connection.' };
