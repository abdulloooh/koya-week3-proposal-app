// app/proposals/[id]/page.tsx — shows one proposal: status, what needs attention, then its text.
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActivityLog, type ActivityEvent } from "@/components/activity-log";
import { AppHeader } from "@/components/app-header";
import { StatusBadge } from "@/components/status-badge";
import { SubmittedAnswers } from "@/components/submitted-answers";
import { requirePageUser } from "@/lib/auth";
import { figuresAddedByPeople, findFigureWarnings, findFormatWarnings, findMismatchWarnings, findNameWarnings, type VersionFacts } from "@/lib/checks";
import { runDb } from "@/lib/db";
import { loadProposal } from "@/lib/proposals";
import { formatDate, formatWat } from "@/lib/time";
import { SECTION_KEYS, SECTION_TITLES } from "@/lib/types";
import { ClientDetails } from "./client-details";
import { SectionEditor } from "./section-editor";

// Short labels for the history, so the team can tell AI text from a person's. Clients never see them.
const HOW = { generated: "AI draft", regenerated: "AI rewrite", edited: "Edited" };

type VersionRow = VersionFacts & { id: string; created_at: string; profiles: { full_name: string } | null };

export default async function ProposalPage({ params }: PageProps<"/proposals/[id]">) {
  const { id } = await params;
  const user = await requirePageUser(`/proposals/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();

  // Ask for everything at once, as none of these depends on another.
  const [proposalResult, versionsResult, eventsResult] = await Promise.all([
    loadProposal(id),
    runDb<VersionRow[]>("loading the version history", (db) =>
      db.from("section_versions")
        .select("id, section_key, version, content, change_type, instruction, created_at, profiles(full_name)")
        .eq("proposal_id", id).order("version", { ascending: false }).returns<VersionRow[]>()),
    runDb<ActivityEvent[]>("loading the activity log", (db) =>
      db.from("events")
        .select("id, step, status, message, error_message, actor_name, actor_role, created_at")
        .eq("proposal_id", id).order("seq", { ascending: false }).limit(200).returns<ActivityEvent[]>()),
  ]);
  // The history is needed to judge the figures, so show an error instead of a misleading page.
  if (!proposalResult.ok || !versionsResult.ok) throw new Error("Proposal could not be loaded"); // app/error.tsx
  const proposal = proposalResult.data;
  if (!proposal) notFound();

  const { intake, sections, gaps } = proposal;
  const versions = versionsResult.data;
  const events = eventsResult.ok ? eventsResult.data : null;
  const notesTrace = events?.find((event) => event.step === "supporting_material");
  const warnings = [
    ...findFigureWarnings(sections, intake, proposal.supporting_material, figuresAddedByPeople(versions)),
    ...findFormatWarnings(sections),
    ...findMismatchWarnings(sections, versions),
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
          <SectionEditor
            proposalId={id} revision={proposal.revision} sections={sections} canEdit={canEdit}
            // Times are formatted here on the server, so everyone sees the same WAT text.
            history={versions.map((version) => ({
              id: version.id, section_key: version.section_key, version: version.version, content: version.content,
              how: HOW[version.change_type], instruction: version.instruction,
              who: version.profiles?.full_name ?? "unknown", when: formatWat(version.created_at),
            }))}
            failures={Object.fromEntries(
              SECTION_KEYS.filter((key) => proposal.failures[`section:${key}`]).map((key) => {
                const failure = proposal.failures[`section:${key}`];
                return [key, { message: failure.message, when: formatWat(failure.at), instruction: failure.retry?.instruction ?? "" }];
              }),
            )}
          />
        </article>
        {notesTrace && <p className="mt-3 text-sm text-slate-600">First draft: {notesTrace.message}</p>}
        <SubmittedAnswers intake={intake} notes={proposal.supporting_material} />
        <ActivityLog events={events} />
      </main>
    </>
  );
}
