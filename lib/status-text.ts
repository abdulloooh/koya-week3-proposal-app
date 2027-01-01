// lib/status-text.ts — plain sentences that say where a proposal stands and what happened last.
import { formatWat } from "./time.ts";
import type { ProposalStatus, Role } from "./types.ts";
import type { StatusAction } from "./transitions.ts";

// One row of the approval history.
export type ApprovalStep = { decision: string; created_at: string; profiles: { full_name: string } | null };

const who = (step?: ApprovalStep) => step?.profiles?.full_name ?? "Someone";

// The line beside the buttons. Each role reads what it means for them, not just the status.
export function describeStatus(status: ProposalStatus, role: Role, last?: ApprovalStep): string {
  const sales = role === "salesperson";
  const by = last ? ` by ${who(last)}, ${formatWat(last.created_at)}` : "";
  switch (status) {
    case "pending_approval":
      return `Submitted${by}. ${sales ? "It is waiting for an approver and is locked until they decide." : "Read the proposal and the checks, then approve or reject it."}`;
    case "approved":
      return `Approved${by}. It is locked.${sales ? " Reopening it cancels the approval." : ""}`;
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
