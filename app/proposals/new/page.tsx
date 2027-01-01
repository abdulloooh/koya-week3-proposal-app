// app/proposals/new/page.tsx — page holding the intake form. Salespeople only.
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { FailureTesting } from "@/components/failure-testing";
import { NoPermission } from "@/components/no-permission";
import { requirePageUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { findSample, SAMPLE_LINKS } from "@/lib/samples";
import { IntakeForm } from "./intake-form";

export default async function NewProposalPage({ searchParams }: PageProps<"/proposals/new">) {
  const user = await requirePageUser("/proposals/new");
  if (user.role !== "salesperson") {
    await logEvent({ actorId: user.id, step: "open_new_proposal", status: "blocked", message: "Opened a page that needs the salesperson role", errorMessage: "no_permission" });
    return <NoPermission user={user} needs="salesperson" />;
  }
  // Optional ready-made answers for demos, e.g. /proposals/new?sample=complete
  const sampleName = (await searchParams).sample;
  const sample = findSample(sampleName);
  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold">New proposal</h1>
        <p className="mt-1 text-sm text-slate-600">
          Only the three marked fields are required. Anything left blank is marked as missing, never guessed.
        </p>
        <details className="mt-4 rounded-lg border border-slate-200 bg-slate-100 p-4 text-sm" open={Boolean(sample)}>
          <summary className="cursor-pointer font-medium">Try it with sample answers</summary>
          <p className="mt-2 text-slate-600">For demos and testing. This replaces anything typed below. All data is fictional.</p>
          <ul className="mt-2 space-y-1">
            {SAMPLE_LINKS.map((link) => (
              <li key={link.name}>
                <Link href={`/proposals/new?sample=${link.name}`} className={link.name === sampleName ? "font-semibold underline" : "underline"}>
                  {link.label}
                </Link>: shows {link.shows}
              </li>
            ))}
          </ul>
        </details>
        {/* A new "key" makes React start a fresh form when a different sample is chosen. */}
        <IntakeForm key={sample ? String(sampleName) : "blank"} salespersonName={user.full_name} startWith={sample} />
        <FailureTesting user={user} proposalId={null} />
      </main>
    </>
  );
}
