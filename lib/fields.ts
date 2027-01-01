// lib/fields.ts — the 11 intake questions and what each one means.
// One list drives the form, the validation and the prompt, so they can never disagree. Claude is
// given each meaning, because a label such as "Estimated pricing" alone can be misread.
import type { SectionKey } from "./types";

type FieldDefinition = {
  key: string;
  label: string;
  meaning: string; // sent to Claude, and shown as help text on the form
  input: "text" | "email" | "date" | "textarea";
  required?: boolean;
  maxLength: number;
  section?: SectionKey; // the section that must show a gap when this answer is missing
};

export const INTAKE_FIELDS = [
  { key: "client_name", label: "Client name", input: "text", required: true, maxLength: 120,
    meaning: "The person at the client company this proposal is addressed to." },
  { key: "client_email", label: "Client email", input: "email", maxLength: 200,
    meaning: "Where the approved proposal is sent. Can be left blank for now, but is needed before sending." },
  { key: "company_name", label: "Company name", input: "text", required: true, maxLength: 160,
    meaning: "The client's company or organization." },
  { key: "date_of_call", label: "Date of call", input: "date", maxLength: 10,
    meaning: "The day the discovery call took place. It is not a project start date or a deadline." },
  { key: "salesperson_name", label: "Salesperson name", input: "text", maxLength: 120, section: "next_steps",
    meaning: "The Koya Talent person who prepared the proposal and signs it." },
  { key: "client_needs_summary", label: "Summary of client's needs", input: "textarea", required: true,
    maxLength: 4000, section: "introduction",
    meaning: "The problem the client wants to solve, as they described it on the call." },
  { key: "project_scope", label: "Project scope", input: "textarea", maxLength: 4000, section: "proposed_solution",
    meaning: "What the client wants built or delivered, including any limits. Work not listed here is not agreed." },
  { key: "goals_and_objectives", label: "Goals and objectives", input: "textarea", maxLength: 4000, section: "introduction",
    meaning: "The outcomes the client hopes for. These are aims, not results we have proven or promised." },
  { key: "recommended_services", label: "Recommended services or deliverables", input: "textarea", maxLength: 4000,
    section: "deliverables",
    meaning: "The services or outputs Koya Talent proposes to hand over." },
  { key: "proposed_timeline", label: "Proposed timeline", input: "textarea", maxLength: 1000, section: "timeline",
    meaning: "Expected duration, phases or delivery window for the work." },
  { key: "estimated_pricing", label: "Estimated pricing", input: "textarea", maxLength: 1000, section: "pricing",
    meaning: "The proposed price, range or pricing notes, including currency. An estimate, not a final quote." },
] as const satisfies readonly FieldDefinition[];

export type IntakeKey = (typeof INTAKE_FIELDS)[number]["key"];
export type Intake = Record<IntakeKey, string>; // blank answers are saved as ""

// Heading details that can be corrected on a draft. The other answers stay as first entered, so the
// proposal can always be compared with its source.
export const CLIENT_DETAIL_KEYS = [
  "client_name", "client_email", "company_name", "date_of_call", "salesperson_name",
] as const satisfies readonly IntakeKey[];

export const SUPPORTING_MATERIAL_MAX = 20_000;

// The same list with the optional settings visible to TypeScript, for code that loops over it.
export const FIELD_LIST: readonly (FieldDefinition & { key: IntakeKey })[] = INTAKE_FIELDS;
