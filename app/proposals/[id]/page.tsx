// app/proposals/[id]/page.tsx — shows one proposal: status, what needs attention, then its text.
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AppHeader } from "@/components/app-header";
import { SectionText } from "@/components/section-text";
import { StatusBadge } from "@/components/status-badge";
import { SubmittedAnswers } from "@/components/submitted-answers";
import { requirePageUser } from "@/lib/auth";
import { findFigureWarnings, findNameWarnings } from "@/lib/checks";
import { runDb } from "@/lib/db";
import type { Intake } from "@/lib/fields";
import { formatDate, formatWat } from "@/lib/time";
import { SECTION_KEYS, SECTION_TITLES, type Gap, type ProposalStatus, type Sections } from "@/lib/types";
import { ClientDetails } from "./client-details";

type ProposalRow = {
  id: string; intake: Intake; supporting_material: string; sections: Sections; gaps: Gap[];
  status: ProposalStatus; revision: number; updated_at: string;
};

export default async function ProposalPage({ params }: PageProps<"/proposals/[id]">) {
  const { id } = await params;
  const user = await requirePageUser(`/proposals/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();

  // Ask for both at once, as neither depends on the other.
  const [proposalResult, notesResult] = await Promise.all([
    runDb<ProposalRow[]>("loading the proposal", (db) =>
      db.from("proposals").select("id, intake, supporting_material, sections, gaps, status, revision, updated_at").eq("id", id).returns<ProposalRow[]>()),
    runDb<{ message: string }[]>("loading the notes trace", (db) =>
      db.from("events").select("message").eq("proposal_id", id).eq("step", "supporting_material").order("seq", { ascending: false }).limit(1)),
  ]);
  if (!proposalResult.ok) throw new Error("Proposal could not be loaded"); // shows app/error.tsx
  const proposal = proposalResult.data[0];
  if (!proposal) notFound();

  const { intake, sections, gaps } = proposal;
  const warnings = [
    ...findFigureWarnings(sections, intake, proposal.supporting_material),
    ...findNameWarnings(sections, intake),
  ];
  const canEdit = user.role === "salesperson" && proposal.status === "draft";

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-4xl px-4 py-8">
        <Link href="/" className="text-sm text-slate-600 underline">All proposals</Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">{intake.company_name}</h1>
            <p className="text-slate-600">{intake.client_name}</p>
          </div>
          <div className="text-right text-sm">
            <StatusBadge status={proposal.status} />
            <p className="mt-1 text-slate-600">Last updated {formatWat(proposal.updated_at)}</p>
          </div>
        </div>
        {canEdit && <ClientDetails proposalId={id} revision={proposal.revision} intake={intake} />}

        {gaps.length > 0 && (
          <section className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <h2 className="font-semibold">{gaps.length} {gaps.length === 1 ? "detail needs" : "details need"} your input</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {gaps.map((gap, index) => (
                <li key={index}>
                  <a href={`#${gap.section}`} className="font-medium underline">{SECTION_TITLES[gap.section]}</a>
                  {gap.kind === "conflict" && " (conflicting information)"}: {gap.question}
                </li>
              ))}
            </ul>
          </section>
        )}
        {(warnings.length > 0 || !intake.client_email) && (
          <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
            <h2 className="font-semibold">Check before approval</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {warnings.map((warning, index) => (
                <li key={index}>
                  <a href={`#${warning.section}`} className="font-medium underline">{SECTION_TITLES[warning.section]}</a>: {warning.message}
                </li>
              ))}
              {!intake.client_email && <li>There is no client email yet. It is needed before sending.</li>}
            </ul>
          </section>
        )}

        <article className="mt-6 rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
          {/* The heading comes straight from the intake form, not from Claude. */}
          <header className="border-b border-slate-200 pb-5">
            <p className="text-xl font-semibold">Proposal for {intake.client_name}</p>
            {intake.salesperson_name && <p className="mt-1 text-sm text-slate-600">Prepared by {intake.salesperson_name}</p>}
            {intake.date_of_call && <p className="text-sm text-slate-600">Date of call: {formatDate(intake.date_of_call)}</p>}
          </header>
          {SECTION_KEYS.map((key, index) => (
            <section key={key} id={key} className="scroll-mt-4 pt-6">
              <h2 className="mb-3 text-lg font-semibold">{index + 1}. {SECTION_TITLES[key]}</h2>
              <SectionText text={sections[key]} />
            </section>
          ))}
        </article>
        {notesResult.ok && notesResult.data[0] && (
          <p className="mt-3 text-sm text-slate-600">{notesResult.data[0].message}</p>
        )}
        <SubmittedAnswers intake={intake} notes={proposal.supporting_material} />
      </main>
    </>
  );
}
