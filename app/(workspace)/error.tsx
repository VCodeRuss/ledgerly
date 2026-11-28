"use client";
import Link from "next/link";
import {AlertCircle} from "lucide-react";
import {Card} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {IconChip} from "@/components/ui/icon-chip";
export default function WorkspaceError({reset}:{error:Error & {digest?:string};reset:()=>void}) {
  return <Card role="alert" className="mx-auto max-w-xl space-y-4"><IconChip icon={AlertCircle} tone="destructive"/><h1 className="text-xl font-semibold">This page could not be displayed</h1><p className="text-sm text-muted-foreground">Try loading the page again. If the problem persists, check your Firefly III connection in Settings. If you were saving a change, check the original record before retrying.</p><div className="flex flex-wrap items-center gap-3"><Button onClick={reset}>Try again</Button><Link className="rounded-md px-3 py-2 text-sm font-medium text-accent-foreground hover:bg-accent" href="/settings">Settings</Link></div></Card>;
}
