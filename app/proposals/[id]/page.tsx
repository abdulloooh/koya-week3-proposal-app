// app/proposals/[id]/page.tsx — shows one proposal: status, what needs attention, then its text.
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActivityLog, type ActivityEvent } from "@/components/activity-log";
import { AppHeader } from "@/components/app-header";
import { ApprovalHistory, type ApprovalRow } from "@/components/approval-history";
import { FailureTesting } from "@/components/failure-testing";
import { Messages } from "@/components/messages";
import { StatusBadge } from "@/components/status-badge";
import { SubmittedAnswers } from "@/components/submitted-answers";
import { getAppUrl } from "@/lib/app-url";
import { requirePageUser } from "@/lib/auth";
import {
  figuresAddedByPeople, findFigureWarnings, findFormatWarnings, findLaterAdditions, findMismatchWarnings, findNameWarnings, findUnanswered,
  type VersionFacts,
} from "@/lib/checks";
import { buildClientEmail, maskEmail } from "@/lib/client-email";
import { runDb } from "@/lib/db";
import { gapContext } from "@/lib/gap-answers";
import { loadProposal } from "@/lib/proposals";
import { describeStatus, explainSteps } from "@/lib/status-text";
import { formatDate, formatWat } from "@/lib/time";
import { allowedActions, TRANSITIONS, type StatusAction } from "@/lib/transitions";
import { SECTION_KEYS, SECTION_TITLES } from "@/lib/types";
import { ApprovalPanel } from "./approval-panel";
import { ClientDetails } from "./client-details";
import { DeliveryPanel } from "./delivery-panel";
import { GapAnswer } from "./gap-answer";
import { SectionEditor } from "./section-editor";
import { WorkLock } from "./work-lock";

// Shown before the person's name, so the team can tell AI text from a person's. Clients never see it.
const HOW = { generated: "AI draft, requested by", regenerated: "AI rewrite, requested by", edited: "Edited by" };

type VersionRow = VersionFacts & { id: string; created_at: string; profiles: { full_name: string } | null };

type DeliveryRow = { status: "sending" | "accepted" | "failed" | "unknown"; created_at: string; profiles: { full_name: string } | null };

export default async function ProposalPage({ params }: PageProps<"/proposals/[id]">) {
  const { id } = await params;
  const user = await requirePageUser(`/proposals/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();

  // Ask for everything at once, as none of these depends on another.
  const [proposalResult, versionsResult, eventsResult, approvalsResult, deliveryResult] = await Promise.all([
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
    runDb<DeliveryRow[]>("loading the last delivery", (db) =>
      db.from("deliveries").select("status, created_at, profiles(full_name)")
        .eq("proposal_id", id).order("created_at", { ascending: false }).limit(1).returns<DeliveryRow[]>()),
  ]);
  // The history is needed to judge the figures, so show an error instead of a misleading page.
  if (!proposalResult.ok || !versionsResult.ok || !approvalsResult.ok || !deliveryResult.ok) throw new Error("Proposal could not be loaded"); // app/error.tsx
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
  const approvals = explainSteps(approvalsResult.data, versions);
  // Everything that blocks submission goes in one list, apart from warnings that only need a look.
  const unanswered = findUnanswered(sections);
  const mustFix = gaps.length + unanswered.length + (intake.client_email ? 0 : 1);
  const deciding = user.role === "approver" && proposal.status === "pending_approval";
  // Shown to whoever can do something about it: the person whose step failed, or the salesperson
  // when only the alert email failed.
  const failedStep = proposal.failures.approval?.retry?.action as StatusAction | undefined;
  // Once the client has the proposal, a missed internal email no longer matters. The log keeps it.
  const approvalFailure = proposal.status !== "sent" && (failedStep ? TRANSITIONS[failedStep]?.role : "salesperson") === user.role ? proposal.failures.approval : null;
  const isFinal = proposal.status === "approved" || proposal.status === "sent";
  // An attempt made before the latest approval belongs to an older version, so leave it out.
  const delivery = deliveryResult.data.find((row) => row.created_at > (approvals[0]?.created_at ?? ""));
  const attempt = delivery && `by ${delivery.profiles?.full_name ?? "unknown"}, ${formatWat(delivery.created_at)}`;
  const deliverySummary = !delivery ? ""
    : delivery.status === "accepted" ? `Sent ${attempt}. The email service accepted it.`
    : delivery.status === "sending" ? `Sending was started ${attempt}, but no result is recorded yet. If this stays for 2 minutes, click Retry sending. It can't send a second copy.`
    : `Last tried ${attempt}.`;
  // The database keeps one general sentence for a failed email. Say what is known, and what to do.
  const failureText = (key: "pdf" | "send") => {
    const { message } = proposal.failures[key];
    if (!message.startsWith("The email was not confirmed")) return message;
    return delivery?.status === "unknown"
      ? "We could not confirm whether the email was sent. The proposal is still approved. Click Retry sending: it cannot send a second copy."
      : "The email was not sent. The proposal is still approved. Click Retry sending to try again.";
  };
  // The link appears only after the email was accepted, so nobody shares one too early.
  const clientLink = proposal.status === "sent" && proposal.public_token ? `${getAppUrl()}/p/${proposal.public_token}` : null;
  // Where each answer would go. Without a clear place, the person edits the section instead.
  const questions = gaps.map((gap) => {
    const own = gaps.filter((other) => other.section === gap.section);
    const position = own.indexOf(gap);
    return { ...gap, position, context: gapContext(sections[gap.section], own.length, position) };
  });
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
        <WorkLock>
        {canEdit && <ClientDetails proposalId={id} revision={proposal.revision} intake={intake} />}

        <ApprovalPanel
          proposalId={id} userId={user.id} revision={proposal.revision}
          info={describeStatus(proposal.status, user.role, approvals[0])}
          actions={allowedActions(proposal.status, user.role)} mustFix={mustFix}
          failure={approvalFailure ? { message: approvalFailure.message, when: formatWat(approvalFailure.at) } : null}
        />
        {isFinal && (
          <DeliveryPanel
            proposalId={id} sent={proposal.status === "sent"} canSend={user.role === "salesperson"}
            email={buildClientEmail(intake, clientLink ?? "[private link, created when you send]", sections.introduction)}
            intended={intake.client_email} actual={maskEmail(process.env.DEMO_RECIPIENT_EMAIL ?? "")}
            link={clientLink} summary={deliverySummary}
            // Only the newest problem. An older one, already passed on a later try, would just confuse.
            failures={(["pdf", "send"] as const).filter((key) => proposal.failures[key])
              .sort((a, b) => Date.parse(proposal.failures[b].at) - Date.parse(proposal.failures[a].at)).slice(0, 1).map((key) => ({
              message: failureText(key), error: proposal.failures[key].error, when: formatWat(proposal.failures[key].at),
            }))}
          />
        )}
        <Messages approvals={approvals} />
        {deciding && additions.blank.length + additions.typed.length > 0 && (
          <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4 text-sm">
            <h2 className="font-semibold">Filled in by the salesperson after the form</h2>
            <p className="mt-1 text-slate-600">These were not in the original answers. Check that they look right before you decide.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {additions.blank.length > 0 && <li>Left blank on the form: {additions.blank.join(", ")}</li>}
              {additions.typed.map(({ section, figure }) => (
                <li key={section + figure}><a href={`#${section}`} className="font-medium underline">{SECTION_TITLES[section]}</a>: {figure}</li>
              ))}
            </ul>
          </section>
        )}

        {mustFix > 0 && (
          <section className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <h2 className="font-semibold">{user.role === "salesperson" ? "Needs your input" : "Still missing"} ({mustFix})</h2>
            <p className="mt-1 text-sm">The proposal can&apos;t be submitted until {mustFix === 1 ? "this is" : "these are"} filled in.</p>
            <ul className="mt-2 list-disc space-y-3 pl-5 text-sm">
              {questions.map((gap) => (
                // The key follows the question, so saving one answer never clears text typed in another box.
                <li key={`${gap.section} ${gap.question}`}>
                  <a href={`#${gap.section}`} className="font-medium underline">{SECTION_TITLES[gap.section]}</a>
                  {gap.kind === "conflict" && " (conflicting information)"}: {gap.question}
                  {canEdit && gap.context !== null && (
                    <GapAnswer proposalId={id} revision={proposal.revision} section={gap.section} position={gap.position}
                      label={`${SECTION_TITLES[gap.section]}: ${gap.question}`} context={gap.context} />
                  )}
                </li>
              ))}
              {unanswered.map(({ section, message }) => (
                <li key={section}><a href={`#${section}`} className="font-medium underline">{SECTION_TITLES[section]}</a>: {message}</li>
              ))}
              {!intake.client_email && <li>Client email: add it under Edit client details. It can&apos;t be added after approval.</li>}
            </ul>
          </section>
        )}
        {warnings.length > 0 && (
          <section className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
            <h2 className="font-semibold">Worth checking ({warnings.length})</h2>
            <p className="mt-1 text-sm text-slate-600">These might be fine, so they don&apos;t block anything. Look at each one and decide.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {warnings.map((warning, index) => (
                <li key={index}>
                  <a href={`#${warning.section}`} className="font-medium underline">{SECTION_TITLES[warning.section]}</a>: {warning.message}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* While the decision box is pinned to the top, links to a section must stop below it. */}
        <article className={`mt-6 rounded-lg border border-slate-200 bg-white p-6 sm:p-8 ${deciding ? "sm:[&_section]:scroll-mt-64" : ""}`}>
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
              // Only while it can be retried. Once the text is locked, the error stays in the activity log.
              SECTION_KEYS.filter((key) => proposal.status === "draft" && proposal.failures[`section:${key}`]).map((key) => {
                const failure = proposal.failures[`section:${key}`];
                return [key, { message: failure.message, when: formatWat(failure.at), instruction: failure.retry?.instruction ?? "" }];
              }),
            )}
          />
        </article>
        </WorkLock>
        <SubmittedAnswers intake={intake} notes={proposal.supporting_material} notesUsed={notesTrace?.message.replace("Supporting notes used in: ", "")} />
        <ApprovalHistory approvals={approvals} />
        <ActivityLog events={events} />
        <FailureTesting user={user} proposalId={id} />
      </main>
    </>
  );
}
