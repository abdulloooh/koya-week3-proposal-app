// app/api/proposals/[id]/sections/[key]/answer/route.ts — saves the answer to one question from
// "Needs your input". It is an ordinary edit: same checks, same history and same log as typing it in.
import { findUnanswered } from "@/lib/checks";
import { logEvent } from "@/lib/events";
import { fillGap } from "@/lib/gap-answers";
import { checkSectionRequest, refuseIfOutdated, reply, saveSection } from "@/lib/section-request";
import { answerGapSchema, SECTION_MAX } from "@/lib/validation";

export async function POST(request: Request, { params }: RouteContext<"/api/proposals/[id]/sections/[key]/answer">) {
  const allowed = await checkSectionRequest(await params, "edit_section");
  if (allowed.denied) return allowed.denied;
  const { user, proposal, section } = allowed;

  const input = answerGapSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400, input.error.issues[0].message);
  // The position below only makes sense for the exact version the person was looking at.
  const outdated = await refuseIfOutdated(user, proposal, input.data.revision, "edit_section");
  if (outdated) return outdated;

  const gaps = proposal.gaps.filter((gap) => gap.section === section);
  const content = fillGap(proposal.sections[section], gaps, input.data.position, input.data.answer);
  if (content === null || content.length > SECTION_MAX) return reply(409, "This answer can't be placed automatically. Use Edit on the section instead.");
  // Refuse "1" as a timeline now, instead of saving it and complaining afterwards.
  const unclear = findUnanswered({ ...proposal.sections, [section]: content }).find((warning) => warning.section === section);
  if (unclear) return reply(400, unclear.message);

  const saved = await saveSection({
    user, proposal, section, content, changeType: "edited", instruction: null,
    gaps: gaps.filter((_, index) => index !== input.data.position),
  });
  if (!saved.ok) {
    await logEvent({ proposalId: proposal.id, actorId: user.id, step: "edit_section", status: "failure", message: "An answer was not saved", errorMessage: saved.error });
    return reply(503, "Your answer could not be saved. Nothing was changed. Please try again.");
  }
  if (!saved.data.ok) return reply(409, saved.data.message ?? "Your answer was not saved.");
  return Response.json({ ok: true });
}
