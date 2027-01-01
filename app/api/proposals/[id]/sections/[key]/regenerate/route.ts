// app/api/proposals/[id]/sections/[key]/regenerate/route.ts — asks Claude to rewrite one section.
// The old text is replaced only after a complete, valid reply. Any failure leaves it untouched.
import { alertFailure } from "@/lib/alerts";
import { alignSectionGaps, keepUnansweredGaps } from "@/lib/checks";
import { rewriteSection } from "@/lib/claude";
import { runDb } from "@/lib/db";
import { checkSectionRequest, refuseIfOutdated, reply, saveSection } from "@/lib/section-request";
import { SECTION_TITLES, type Gap } from "@/lib/types";
import { regenerateSchema } from "@/lib/validation";

export const maxDuration = 180; // Claude can take a while

export async function POST(request: Request, { params }: RouteContext<"/api/proposals/[id]/sections/[key]/regenerate">) {
  const allowed = await checkSectionRequest(await params, "regenerate_section");
  if (allowed.denied) return allowed.denied;
  const { user, proposal, section } = allowed;

  const input = regenerateSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400, input.error.issues[0].message);
  const { revision, instruction } = input.data;
  const outdated = await refuseIfOutdated(user, proposal, revision, "regenerate_section");
  if (outdated) return outdated;

  // Logs the failure and saves a banner on this section, with the instruction that Retry needs.
  const fail = async (status: number, reason: string, detail: string) => {
    const message = `The latest regeneration of ${SECTION_TITLES[section]} failed, so the previous version is still shown. ${reason}`;
    const recorded = await runDb<{ ok: boolean }>("recording the failure", (db) =>
      db.rpc("record_failure", {
        p_proposal_id: proposal.id, p_actor_id: user.id, p_step: "regenerate_section", p_key: `section:${section}`,
        p_message: message, p_error_message: detail, p_retry: { instruction },
      }),
    );
    alertFailure({ proposalId: proposal.id, companyName: proposal.intake.company_name, actorId: user.id, step: "regenerate_section", detail });
    const note = recorded.ok ? "" : " This failure could not be added to the log.";
    return reply(status, message + note);
  };

  const rewritten = await rewriteSection(user.id, proposal, section, proposal.sections[section], instruction);
  if (!rewritten.ok) {
    // A reached limit is already logged as blocked, and is not a fault with this section.
    return rewritten.alreadyLogged ? reply(429, rewritten.message) : fail(502, rewritten.message, rewritten.detail);
  }

  const newGaps = rewritten.data.gaps.map((gap) => ({ ...gap, section }) as Gap);
  const gaps = keepUnansweredGaps(section, proposal.gaps, newGaps, rewritten.data.content, instruction);
  const fixed = alignSectionGaps(section, rewritten.data.content, gaps);

  const saved = await saveSection({ user, proposal, section, content: fixed.text, gaps: fixed.gaps, changeType: "regenerated", instruction });
  if (!saved.ok) return fail(503, "The new text could not be saved. Please try again.", saved.error);
  if (!saved.data.ok) return reply(409, saved.data.message ?? "The new text was not saved.");
  return Response.json({ ok: true });
}
