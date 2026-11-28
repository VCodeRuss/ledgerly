import { userErrorMessage } from "@/lib/ui/error-messages";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { credentials } from "@/lib/firefly/session";
import { TESTED_VERSION, errorMessages, envCredentials, publicBase, type ErrorCode } from "@/lib/firefly/config";
import { validateConnection, type ConnectionInfo } from "@/lib/firefly/connection";
import { assertSessionConfigured } from "@/lib/firefly/session-crypto";

export const dynamic = "force-dynamic";
type Search = Promise<{ error?: string | string[]; change?: string | string[]; connection?: string | string[] }>;
const secondaryStyle = buttonVariants({ variant: "outline" });
function message(code: unknown): string | null {
  return typeof code === "string" && Object.hasOwn(errorMessages, code) ? errorMessages[code as ErrorCode] : null;
}
export default async function Home({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  const demo = process.env.DEMO === "1";
  let info: ConnectionInfo | null = null;
  let managed = false;
  let defaultUrl = "http://localhost:8080";
  let error = message(query.error);
  let hasSession = false;
  if (!demo) {
    try {
      defaultUrl = publicBase();
      managed = !!envCredentials();
      if (!managed) assertSessionConfigured();
      const session = await credentials();
      hasSession = !!session;
      if (session) info = await validateConnection(session);
    } catch (e) { error ||= userErrorMessage(e); }
  }
  const connected = !!info;
  if ((demo || connected) && !error && query.change !== "1" && query.connection !== "1") redirect("/dashboard");
  const showForm = !demo && !managed && (!connected || query.change === "1");
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-12 sm:px-8">
      <section className="w-full max-w-[440px]" aria-labelledby="page-title">
        <div className="mb-8 flex items-center gap-3">
          <div aria-hidden="true" className="h-1 w-8 rounded-full bg-primary" />
          <span className="text-sm font-semibold tracking-tight">Ledgerly</span>
        </div>
        <Card className="p-6 sm:p-8">
          <p className="mb-3 text-xs font-medium text-muted-foreground">{demo ? "Demo mode" : "Firefly III connection"}</p>
          <h1 id="page-title" className="text-[28px] leading-tight font-semibold tracking-tight">{demo ? "Explore Ledgerly" : connected && !showForm ? "You’re connected" : "Connect to Firefly III"}</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{demo ? "Explore with sample data. No personal records are used." : connected && !showForm ? "Your accounts are ready to view." : "Enter your Firefly III address and Personal Access Token. Your token is stored securely."}</p>
          {error && <p role="alert" className="mt-5 rounded-lg border border-[var(--connection-error)] px-3 py-3 text-sm leading-5 text-[var(--connection-error)]">{error}</p>}
          {demo && <div className="mt-6 rounded-lg border border-border p-4 text-sm text-muted-foreground">Read-only demo</div>}
          {info && !showForm && <dl className="mt-6 space-y-4 rounded-lg border border-border p-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted-foreground">Status</dt><dd className="font-medium text-[var(--connection-success)]">Connected</dd></div>
            <div className="flex flex-wrap justify-between gap-2"><dt className="text-muted-foreground">Server</dt><dd className="break-all font-medium">{defaultUrl}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Firefly III</dt><dd className="font-medium">{info.version}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Authentication</dt><dd className="font-medium">{managed ? "Environment" : "Secure session"}</dd></div>
          </dl>}
          {info?.warning && <p role="status" className="mt-4 text-sm text-[var(--connection-warning)]">Connected: Firefly III {info.version}. Tested: Firefly III {TESTED_VERSION}. Some features may not work.</p>}
          {showForm && <form className="mt-6 grid gap-5" method="post" action="/api/session/connect">
            <div className="grid gap-2">
              <label htmlFor="url" className="text-sm font-medium">Firefly III URL</label>
              <Input id="url" name="url" type="url" defaultValue={defaultUrl} required maxLength={1024} spellCheck={false} />
              <p className="text-xs leading-5 text-muted-foreground">Enter the Firefly III home address, without /api/v1.</p>
            </div>
            <div className="grid gap-2">
              <label htmlFor="token" className="text-sm font-medium">Personal Access Token</label>
              <Input id="token" name="token" type="password" autoComplete="off" required maxLength={3000} placeholder="Paste your token" />
              <p className="text-xs leading-5 text-muted-foreground">Create one under Profile → OAuth in Firefly III.</p>
            </div>
            <Button type="submit">Connect</Button>
            {connected && <Link href="/" className="text-center text-sm text-muted-foreground underline underline-offset-4">Cancel</Link>}
          </form>}
          {(demo || (connected && !showForm)) && <div className="mt-5"><Link href="/dashboard" className={buttonVariants({ className: "w-full" })}>Open Ledgerly</Link></div>}
          {managed && <p className="mt-5 text-xs leading-5 text-muted-foreground">Change FIREFLY_URL or FIREFLY_TOKEN in your Ledgerly environment, then restart Ledgerly to update the connection.</p>}
          {!demo && !managed && hasSession && <div className="mt-6 flex flex-wrap gap-2">
            {!showForm && <Link className={secondaryStyle} href="/?change=1">Change connection</Link>}
            <form method="post" action="/api/session/disconnect"><Button variant="outline" type="submit">Disconnect</Button></form>
          </div>}
        </Card>
      </section>
    </main>
  );
}

export const metadata = { title: 'Connect', description: 'Connect Ledgerly to Firefly III.' };
