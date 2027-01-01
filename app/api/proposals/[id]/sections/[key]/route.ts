// app/api/proposals/[id]/sections/[key]/route.ts — saves a manual edit to one section.
import { alignSectionGaps, normaliseMarkers } from "@/lib/checks";
import { logEvent } from "@/lib/events";
import { checkSectionRequest, refuseIfOutdated, reply, saveSection } from "@/lib/section-request";
import { GAP_MARKER } from "@/lib/types";
import { editSectionSchema } from "@/lib/validation";

export async function PATCH(request: Request, { params }: RouteContext<"/api/proposals/[id]/sections/[key]">) {
  const allowed = await checkSectionRequest(await params, "edit_section");
  if (allowed.denied) return allowed.denied;
  const { user, proposal, section } = allowed;

  const input = editSectionSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400, input.error.issues[0].message);
  const outdated = await refuseIfOutdated(user, proposal, input.data.revision, "edit_section");
  if (outdated) return outdated;

  // No marker left means the questions were answered. If one is left, keep its question.
  const content = normaliseMarkers(input.data.content.replace(/\r\n/g, "\n"));
  const fixed = content.includes(GAP_MARKER)
    ? alignSectionGaps(section, content, proposal.gaps)
    : { text: content, gaps: [] };
  // Saving unchanged text would only add noise to the history.
  if (fixed.text === proposal.sections[section] && !proposal.failures[`section:${section}`]) return Response.json({ ok: true });

  const saved = await saveSection({ user, proposal, section, content: fixed.text, gaps: fixed.gaps, changeType: "edited", instruction: null });
  if (!saved.ok) {
    await logEvent({ proposalId: proposal.id, actorId: user.id, step: "edit_section", status: "failure", message: "An edit was not saved", errorMessage: saved.error });
    return reply(503, "Your edit could not be saved. The previous text is unchanged. Please try again.");
  }
  if (!saved.data.ok) return reply(409, saved.data.message ?? "Your edit was not saved.");
  return Response.json({ ok: true });
}
