// lib/transitions.ts — the status changes a person can ask for: who may do it, and from where.
// Pages use this to choose buttons. The database function enforces the same rules when saving.
import type { ProposalStatus, Role } from "./types";

export const STATUS_ACTIONS = ["submit", "withdraw", "approve", "reject", "revise", "reopen"] as const;
export type StatusAction = (typeof STATUS_ACTIONS)[number];

export const TRANSITIONS: Record<StatusAction, { from: ProposalStatus; role: Role }> = {
  submit: { from: "draft", role: "salesperson" },
  withdraw: { from: "pending_approval", role: "salesperson" },
  approve: { from: "pending_approval", role: "approver" },
  reject: { from: "pending_approval", role: "approver" },
  revise: { from: "rejected", role: "salesperson" },
  reopen: { from: "approved", role: "salesperson" },
};

// The buttons this person should see right now.
export function allowedActions(status: ProposalStatus, role: Role): StatusAction[] {
  return STATUS_ACTIONS.filter((action) => TRANSITIONS[action].from === status && TRANSITIONS[action].role === role);
}
