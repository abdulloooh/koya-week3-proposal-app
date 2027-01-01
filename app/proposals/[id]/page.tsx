// app/proposals/[id]/page.tsx — shows one proposal: status, what needs attention, then its text.
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActivityLog, type ActivityEvent } from "@/components/activity-log";
import { AppHeader } from "@/components/app-header";
import { ApprovalHistory, type ApprovalRow } from "@/components/approval-history";
import { StatusBadge } from "@/components/status-badge";
import { SubmittedAnswers } from "@/components/submitted-answers";
import { requirePageUser } from "@/lib/auth";
import {
  figuresAddedByPeople, findFigureWarnings, findFormatWarnings, findLaterAdditions, findMismatchWarnings, findNameWarnings,
  type VersionFacts,
} from "@/lib/checks";
import { runDb } from "@/lib/db";
import { loadProposal } from "@/lib/proposals";
import { formatDate, formatWat } from "@/lib/time";
import { allowedActions } from "@/lib/transitions";
import { SECTION_KEYS, SECTION_TITLES, type ProposalStatus } from "@/lib/types";
import { ApprovalPanel } from "./approval-panel";
import { ClientDetails } from "./client-details";
import { SectionEditor } from "./section-editor";

// Short labels for the history, so the team can tell AI text from a person's. Clients never see them.
const HOW = { generated: "AI draft", regenerated: "AI rewrite", edited: "Edited" };

// One line under the title that says where the proposal stands.
const STATUS_INFO: Record<ProposalStatus, string> = {
  draft: "This is a draft. An approver must approve it before it can go to the client.",
  pending_approval: "This is waiting for an approver. It is locked until they decide.",
  approved: "This is approved and locked. Reopening it cancels the approval.",
  rejected: "This was rejected. It must be revised and submitted again.",
  sent: "This was sent to the client, so it is locked.",
};

type VersionRow = VersionFacts & { id: string; created_at: string; profiles: { full_name: string } | null };

export default async function ProposalPage({ params }: PageProps<"/proposals/[id]">) {
  const { id } = await params;
  const user = await requirePageUser(`/proposals/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();

  // Ask for everything at once, as none of these depends on another.
  const [proposalResult, versionsResult, eventsResult, approvalsResult] = await Promise.all([
    loadProposal(id),
    runDb<VersionRow[]>("loading the version history", (db) =>
      db.from("section_versions")
        .select("id, section_key, version, content, change_type, instruction, created_at, profiles(full_name)")
        .eq("proposal_id", id).order("version", { ascending: false }).returns<VersionRow[]>()),
    runDb<ActivityEvent[]>("loading the activity log", (db) =>
      db.from("events")
        .select("id, step, status, message, error_message, actor_name, actor_role, created_at")
        .eq("proposal_id", id).order("seq", { ascending: false }).limit(200).returns<ActivityEvent[]>()),
    runDb<ApprovalRow[]>("loading the approval history", (db) =>
      db.from("approvals")
        .select("id, revision, decision, note, created_at, profiles(full_name)")
        .eq("proposal_id", id).order("seq", { ascending: false }).returns<ApprovalRow[]>()),
  ]);
  // The history is needed to judge the figures, so show an error instead of a misleading page.
  if (!proposalResult.ok || !versionsResult.ok || !approvalsResult.ok) throw new Error("Proposal could not be loaded"); // app/error.tsx
  const proposal = proposalResult.data;
  if (!proposal) notFound();

  const { intake, sections, gaps } = proposal;
  const versions = versionsResult.data;
  const events = eventsResult.ok ? eventsResult.data : null;
  const notesTrace = events?.find((event) => event.step === "supporting_material");
  const typedFigures = figuresAddedByPeople(versions);
  const additions = findLaterAdditions(sections, intake, proposal.supporting_material, typedFigures);
  const warnings = [
    ...findFigureWarnings(sections, intake, proposal.supporting_material, typedFigures),
    ...findFormatWarnings(sections),
    ...findMismatchWarnings(sections, versions),
    ...findNameWarnings(sections, intake),
  ];
  const approvals = approvalsResult.data;
  // Keep the last rejection visible until a later approval settles it.
  const lastDecision = approvals.find((row) => row.decision === "approved" || row.decision === "rejected");
  const rejection = lastDecision?.decision === "rejected" ? lastDecision : null;
  const blockers = [
    ...(gaps.length > 0 ? [`Answer the ${gaps.length === 1 ? "question" : `${gaps.length} questions`} listed below.`] : []),
    ...(!intake.client_email ? ["Add the client's email under Edit client details. It can't be added after approval."] : []),
  ];
  const deciding = user.role === "approver" && proposal.status === "pending_approval";
  const approvalFailure = proposal.failures.approval;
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

        <ApprovalPanel
          proposalId={id} revision={proposal.revision} info={deciding ? "Read the proposal and the checks below, then approve or reject it." : STATUS_INFO[proposal.status]}
          actions={allowedActions(proposal.status, user.role)} blockers={blockers}
        />
        {approvalFailure && user.role === "salesperson" && (
          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {approvalFailure.message} <span className="text-xs">({formatWat(approvalFailure.at)})</span>
          </p>
        )}
        {rejection && (
          <section className="mt-4 rounded-lg border border-red-200 bg-white p-4 text-sm">
            <h2 className="font-semibold">Rejected by {rejection.profiles?.full_name ?? "unknown"}, {formatWat(rejection.created_at)}</h2>
            <p className="mt-1 whitespace-pre-line">{rejection.note}</p>
          </section>
        )}
        {deciding && additions.blank.length + additions.typed.length > 0 && (
          <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4 text-sm">
            <h2 className="font-semibold">Added after the form was sent</h2>
            <p className="mt-1 text-slate-600">These have no source in the original answers, so check them with the salesperson.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {additions.blank.length > 0 && <li>Left blank on the form: {additions.blank.join(", ")}</li>}
              {additions.typed.map(({ section, figure }) => (
                <li key={section + figure}><a href={`#${section}`} className="font-medium underline">{SECTION_TITLES[section]}</a>: {figure}</li>
              ))}
            </ul>
          </section>
        )}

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
        <ApprovalHistory approvals={approvals} />
        <ActivityLog events={events} />
      </main>
    </>
  );
}
