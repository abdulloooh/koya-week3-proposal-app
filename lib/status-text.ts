// lib/status-text.ts — plain sentences that say where a proposal stands and what happened last.
import { formatWat } from "./time.ts";
import { SECTION_KEYS, SECTION_TITLES, type ProposalStatus, type Role, type SectionKey } from "./types.ts";
import type { StatusAction } from "./transitions.ts";

// One row of the approval history.
export type ApprovalStep = { decision: string; created_at: string; profiles: { full_name: string } | null };
// "changes" is set only on a resubmission: it says what happened since the submission before it.
export type ExplainedStep<T extends ApprovalStep = ApprovalStep> = T & { label: string; changes?: string };

// Works out which submissions are repeats and which sections changed in between, so the approver
// knows what to read again. Both lists come from the database; steps arrive newest first.
export function explainSteps<T extends ApprovalStep>(
  steps: T[], versions: { section_key: SectionKey; created_at: string }[],
): ExplainedStep<T>[] {
  return steps.map((step, index) => {
    const before = step.decision === "submitted" && steps.slice(index + 1).find((other) => other.decision === "submitted");
    if (!before) return { ...step, label: step.decision };
    const [from, to] = [Date.parse(before.created_at), Date.parse(step.created_at)];
    const changed = SECTION_KEYS.filter((key) => versions.some((version) =>
      version.section_key === key && Date.parse(version.created_at) > from && Date.parse(version.created_at) < to));
    return {
      ...step, label: "submitted again",
      changes: changed.length > 0
        ? `Changed since the last submission: ${changed.map((key) => SECTION_TITLES[key]).join(", ")}.`
        : "No section was changed since the last submission.",
    };
  });
}

const who = (step?: ApprovalStep) => step?.profiles?.full_name ?? "Someone";

// The line beside the buttons. Each role reads what it means for them, not just the status.
export function describeStatus(status: ProposalStatus, role: Role, last?: ExplainedStep): string {
  const sales = role === "salesperson";
  const by = last ? ` by ${who(last)}, ${formatWat(last.created_at)}` : "";
  switch (status) {
    case "pending_approval":
      return `Submitted${last?.changes ? " again" : ""}${by}. ${last?.changes ? `${last.changes} ` : ""}${sales ? "It is waiting for an approver and is locked until they decide." : "Read the proposal and the checks, then approve or reject it."}`;
    case "approved":
      return `Approved${by}. It is locked.${sales ? " You can send it below. Reopening it cancels the approval." : ""}`;
    case "rejected":
      return `Rejected${by}. ${sales ? "Click Revise to make changes or to reply, then submit it again." : "The salesperson can now revise it or reply."}`;
    case "sent":
      return "This was sent to the client, so it is locked.";
    case "draft": {
      if (sales) return "This is a draft. Submit it when it is ready: an approver must approve it before it can go to the client.";
      const past: Record<string, string> = {
        withdrawn: `${who(last)} withdrew this to make changes${last ? `, ${formatWat(last.created_at)}` : ""}.`,
        revised: `${who(last)} is revising this after it was rejected.`,
        reopened: `${who(last)} reopened this to make changes, which cancelled the approval.`,
      };
      return last && past[last.decision]
        ? `${past[last.decision]} There is nothing to decide until it is submitted again.`
        : "The salesperson is still working on this draft. There is nothing to decide until it is submitted.";
    }
  }
}

// Explains a refusal when someone else acted first, and what this person can do next.
export function explainRefusal(action: StatusAction, code: "wrong_status" | "stale", last: ApprovalStep): string {
  const deciding = action === "approve" || action === "reject";
  const attempt = deciding ? "Your decision was not saved." : "Your change was not saved.";
  const kept = deciding ? " Any note you typed is kept." : "";
  if (code === "stale") {
    return deciding
      ? `${who(last)} changed this proposal and submitted it again while you had it open. ${attempt}${kept} Read the new version below, then decide.`
      : `This proposal changed while you had it open. ${attempt} The latest version is now below.`;
  }
  const done: Record<string, string> = {
    submitted: "submitted", withdrawn: "withdrew", approved: "approved", rejected: "rejected", revised: "started revising", reopened: "reopened",
  };
  const waiting = deciding && ["withdrawn", "revised", "reopened"].includes(last.decision) ? " You can decide once it is submitted again." : "";
  return `${who(last)} ${done[last.decision] ?? "changed"} this proposal while you had it open (${formatWat(last.created_at)}). ${attempt}${kept}${waiting}`;
}
