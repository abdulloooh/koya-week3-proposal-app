// lib/section-request.ts — the checks shared by "edit" and "regenerate": who is asking, which
// section, and is this still the draft they were looking at? The database checks all of this again
// when saving. Checking first means we never pay Claude for a change that would be refused.
import "server-only";
import { z } from "zod";
import { requireApiUser } from "./auth";
import { runDb } from "./db";
import { logEvent } from "./events";
import { loadProposal, type Proposal } from "./proposals";
import { SECTION_KEYS, type CurrentUser, type Gap, type SectionKey } from "./types";

export const reply = (status: number, message: string) => Response.json({ ok: false, message }, { status });

type Allowed = { user: CurrentUser; proposal: Proposal; section: SectionKey; denied: null };
type Denied = { denied: Response };

export async function checkSectionRequest(
  params: { id: string; key: string }, step: string,
): Promise<Allowed | Denied> {
  const ids = z.object({ id: z.uuid(), key: z.enum(SECTION_KEYS) }).safeParse(params);
  if (!ids.success) return { denied: reply(404, "This section was not found.") };
  const { id, key: section } = ids.data;

  const { user, denied } = await requireApiUser({ role: "salesperson", step, proposalId: id });
  if (denied) return { denied };

  const loaded = await loadProposal(id);
  if (!loaded.ok) return { denied: reply(503, "The database is unavailable. Nothing was changed. Please try again.") };
  if (!loaded.data) return { denied: reply(404, "This proposal was not found.") };
  return { user, proposal: loaded.data, section, denied: null };
}

// Refuses a change to a locked proposal or from an out-of-date tab, and logs the attempt.
export async function refuseIfOutdated(
  user: CurrentUser, proposal: Proposal, revision: number, step: string,
): Promise<Response | null> {
  const problem =
    proposal.status !== "draft" ? { code: "locked", message: `This proposal is ${proposal.status.replace("_", " ")}, so it is locked. Only drafts can be changed.` }
    : proposal.revision !== revision ? { code: "stale", message: "This proposal changed since you opened it. Refresh the page and try again." }
    : null;
  if (!problem) return null;
  await logEvent({ proposalId: proposal.id, actorId: user.id, step, status: "blocked", message: problem.message, errorMessage: problem.code });
  return reply(409, problem.message);
}

// Saves the text, a history version, the gaps and the log entry in one transaction.
export async function saveSection(options: {
  user: CurrentUser; proposal: Proposal; section: SectionKey; content: string; gaps: Gap[];
  changeType: "edited" | "regenerated"; instruction: string | null;
}) {
  return runDb<{ ok: boolean; code?: string; message?: string }>("saving the section", (db) =>
    db.rpc("save_section", {
      p_proposal_id: options.proposal.id, p_actor_id: options.user.id,
      p_expected_revision: options.proposal.revision, p_section_key: options.section,
      p_content: options.content, p_change_type: options.changeType,
      p_instruction: options.instruction, p_section_gaps: options.gaps,
    }),
  );
}
