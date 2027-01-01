// lib/validation.ts — checks data at the two places we cannot trust it: what the browser sends
// us, and what Claude sends back.
import { STATUS_ACTIONS } from "./transitions.ts";
import { z } from "zod";
import { CLIENT_DETAIL_KEYS, FIELD_LIST, SUPPORTING_MATERIAL_MAX, type Intake, type IntakeKey } from "./fields.ts";
import { SECTION_KEYS, type Sections } from "./types.ts";

// ---- From the browser ------------------------------------------------------------------------

// Build one rule per intake field from the shared list.
const intakeShape = Object.fromEntries(
  FIELD_LIST.map((field) => {
    const text = z
      .string()
      .trim()
      .max(field.maxLength, `${field.label} must be ${field.maxLength} characters or fewer.`);
    if (field.required) return [field.key, text.min(1, `${field.label} is required.`)];
    if (field.input === "email") {
      return [field.key, text.refine((value) => value === "" || z.email().safeParse(value).success,
        "Enter a valid client email, or leave it blank.")];
    }
    if (field.input === "date") {
      return [field.key, text.refine((value) => value === "" || z.iso.date().safeParse(value).success,
        "Enter a valid date of call, or leave it blank.")];
    }
    return [field.key, text];
  }),
) as unknown as Record<IntakeKey, z.ZodType<string>>;

export const newProposalSchema = z.object({
  // Made by the form, so sending the same form twice cannot create two proposals.
  id: z.uuid(),
  intake: z.object(intakeShape) as unknown as z.ZodType<Intake>,
  supporting_material: z
    .string()
    .trim()
    .max(SUPPORTING_MATERIAL_MAX, `Supporting material must be ${SUPPORTING_MATERIAL_MAX} characters or fewer.`),
});
// True after the salesperson has seen the duplicate prompt and chosen to continue.
export const allowDuplicateSchema = z.object({ allow_duplicate: z.literal(true) });
export type NewProposal = z.infer<typeof newProposalSchema>;

// Correcting the heading details uses the same rules as the form. "revision" is the version the
// person was looking at.
type ClientDetails = Pick<Intake, (typeof CLIENT_DETAIL_KEYS)[number]>;
export const clientDetailsSchema = z.object({
  revision: z.number().int().positive(),
  details: z.object(
    Object.fromEntries(CLIENT_DETAIL_KEYS.map((key) => [key, intakeShape[key]])),
  ) as unknown as z.ZodType<ClientDetails>,
});

// Saving and regenerating one section. "revision" stops an out-of-date tab overwriting newer text.
export const SECTION_MAX = 10_000;
export const INSTRUCTION_MAX = 1_000;
const revision = z.number().int().positive();
export const editSectionSchema = z.object({
  revision,
  content: z.string().trim().min(1, "A section cannot be empty.").max(SECTION_MAX, `A section must be ${SECTION_MAX} characters or fewer.`),
});
export const ANSWER_MAX = 500;
// An answer to one question. It goes into the middle of a sentence, so it must be a single line.
export const answerGapSchema = z.object({
  revision,
  position: z.number().int().min(0),
  answer: z.string().transform((text) => text.replace(/\s+/g, " ").trim()).pipe(
    z.string().min(1, "Type an answer first.").max(ANSWER_MAX, `An answer must be ${ANSWER_MAX} characters or fewer.`)
      .refine((text) => !/\[\s*needs[\s_]+input/i.test(text), "Replace [NEEDS INPUT] with the real detail.")),
});
export const regenerateSchema = z.object({
  revision,
  instruction: z.string().trim().max(INSTRUCTION_MAX, `The instruction must be ${INSTRUCTION_MAX} characters or fewer.`),
});

// Submitting, approving and the other status changes.
export const NOTE_MAX = 1_000;
export const statusChangeSchema = z.object({
  action: z.enum(STATUS_ACTIONS, "Unknown action."),
  revision,
  note: z.string().trim().max(NOTE_MAX, `The note must be ${NOTE_MAX} characters or fewer.`).default(""),
});

// Turns validation problems into { field name: message } for showing beside each input.
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path.at(-1) ?? "form")] ??= issue.message;
  return errors;
}

// ---- From Claude -----------------------------------------------------------------------------

const sectionText = z.string().trim().min(1);
const fieldNames: [string, ...string[]] = ["other", ...FIELD_LIST.map((field) => field.key)];

export const gapSchema = z.object({
  section: z.enum(SECTION_KEYS),
  field: z.enum(fieldNames).describe("The intake field the question is about, or other"),
  kind: z.enum(["missing", "conflict"]),
  question: z.string().trim().min(1).describe("One short question for the salesperson"),
});

// The exact shape Claude must return for a full proposal. Every section must contain text.
export const generatedProposalSchema = z.object({
  sections: z.object(
    Object.fromEntries(SECTION_KEYS.map((key) => [key, sectionText])) as Record<keyof Sections, typeof sectionText>,
  ),
  gaps: z.array(gapSchema),
  supporting_details_used: z
    .array(z.object({
      section: z.enum(SECTION_KEYS),
      quote: z.string().describe("The exact words copied from supporting_material"),
    }))
    .describe("Every detail taken from supporting_material and the section that uses it"),
});
export type GeneratedProposal = z.infer<typeof generatedProposalSchema>;

// The shape Claude must return when rewriting one section.
export const rewrittenSectionSchema = z.object({
  content: sectionText,
  gaps: z.array(gapSchema.omit({ section: true })),
});
export type RewrittenSection = z.infer<typeof rewrittenSectionSchema>;
