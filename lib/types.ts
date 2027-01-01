// lib/types.ts — shared TypeScript shapes for data stored in the database.
// It holds no secrets or server code, so both pages and components can use it.

export const SECTION_KEYS = [
  "introduction",
  "proposed_solution",
  "deliverables",
  "timeline",
  "pricing",
  "next_steps",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export type ProposalStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "sent";

// Each person has exactly one role, so writing and approving stay separate.
export type Role = "salesperson" | "approver";
export type CurrentUser = { id: string; full_name: string; role: Role };

export type EventStatus = "success" | "failure" | "blocked";

// The few columns the home page needs. Notes and section text are not loaded there.
export type ProposalSummary = {
  id: string;
  client_name: string | null;
  company_name: string | null;
  status: ProposalStatus;
  updated_at: string;
};
