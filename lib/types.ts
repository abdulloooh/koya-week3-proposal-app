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

export type Sections = Record<SectionKey, string>;

export const SECTION_TITLES: Record<SectionKey, string> = {
  introduction: "Introduction",
  proposed_solution: "Proposed Solution",
  deliverables: "Deliverables",
  timeline: "Timeline",
  pricing: "Pricing",
  next_steps: "Next Steps",
};

// Written in the text wherever a detail is missing. The database looks for exactly this marker.
export const GAP_MARKER = "[NEEDS INPUT]";

// An open question the salesperson must answer before the proposal can be approved.
export type Gap = {
  section: SectionKey;
  field: string; // the intake field it is about, or "other"
  kind: "missing" | "conflict";
  question: string;
};

// A failed action that still needs attention, saved so its message survives a page refresh.
export type SavedFailure = { message: string; error: string | null; at: string; retry: { instruction?: string; action?: string } | null };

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
