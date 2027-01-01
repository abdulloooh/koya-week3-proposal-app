// app/api/proposals/route.ts — creates a proposal: check the form, ask Claude, check the reply, save.
// Nothing is saved unless every step succeeds.
import { alertFailure } from "@/lib/alerts";
import { requireApiUser } from "@/lib/auth";
import { alignGaps, isSameClient, traceSupportingDetails } from "@/lib/checks";
import { generateProposal } from "@/lib/claude";
import { runDb } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { SECTION_TITLES } from "@/lib/types";
import { allowDuplicateSchema, fieldErrors, newProposalSchema } from "@/lib/validation";

// Writing a full proposal can take a minute or more, so allow longer than the default.
export const maxDuration = 180;

export async function POST(request: Request) {
  const { user, denied } = await requireApiUser({ role: "salesperson", step: "generate" });
  if (denied) return denied;

  const body: unknown = await request.json().catch(() => null);
  const input = newProposalSchema.safeParse(body);
  if (!input.success) {
    return Response.json(
      { ok: false, message: "Some answers need fixing.", fields: fieldErrors(input.error) },
      { status: 400 },
    );
  }
  const { id, intake, supporting_material } = input.data;

  // Look at unsent proposals, plus this exact one if an earlier attempt already saved it.
  type Existing = { id: string; status: string; client_name: string; company_name: string };
  const existing = await runDb<Existing[]>("checking for a saved copy", (db) =>
    db.from("proposals")
      .select("id, status, client_name:intake->>client_name, company_name:intake->>company_name")
      .or(`id.eq.${id},status.neq.sent`) // id was checked to be a plain UUID above
      .order("updated_at", { ascending: false })
      .returns<Existing[]>(),
  );
  if (!existing.ok) {
    return Response.json({ ok: false, message: "The database is unavailable, so nothing was generated. Please try again." }, { status: 503 });
  }
  // If an earlier reply was lost on the way back, open the saved proposal. Don't pay for another.
  if (existing.data.some((proposal) => proposal.id === id)) return Response.json({ ok: true, id });

  // Ask before creating a probable duplicate. It is a question, not a block, because one client can
  // have two projects. Nothing has been sent to Claude yet, so stopping here costs nothing.
  const twin = existing.data.find((proposal) => isSameClient(proposal, intake));
  if (twin && !allowDuplicateSchema.safeParse(body).success) {
    return Response.json(
      { ok: false, duplicate_id: twin.id, message: `An unsent proposal for ${twin.client_name} at ${twin.company_name} already exists.` },
      { status: 409 },
    );
  }

  const fail = async (status: number, message: string, detail: string, alreadyLogged = false) => {
    if (!alreadyLogged) {
      const logged = await logEvent({ actorId: user.id, step: "generate", status: "failure", message: `Proposal not created. ${message}`, errorMessage: detail });
      alertFailure({ proposalId: null, companyName: intake.company_name, actorId: user.id, step: "generate", detail });
      if (!logged.ok) message += " This failure could not be added to the log.";
    }
    return Response.json({ ok: false, message }, { status });
  };

  const generated = await generateProposal(user.id, intake, supporting_material);
  if (!generated.ok) {
    return fail(generated.code === "rate_limited" ? 429 : 502, generated.message, generated.detail, generated.alreadyLogged);
  }

  // Make the markers and the list of questions agree before saving.
  const checked = alignGaps(generated.data.sections, generated.data.gaps as Parameters<typeof alignGaps>[1], intake, supporting_material);

  // Saves the proposal, version 1 of each section and the success event together.
  const saved = await runDb<{ ok: boolean; message?: string; code?: string }>("saving the proposal", (db) =>
    db.rpc("create_proposal", {
      p_id: id, p_actor_id: user.id, p_intake: intake, p_supporting_material: supporting_material,
      p_sections: checked.sections, p_gaps: checked.gaps,
    }),
  );
  if (!saved.ok) return fail(503, "The proposal was written but could not be saved. Please try again.", saved.error);
  if (!saved.data.ok) return fail(409, saved.data.message ?? "The proposal could not be saved.", saved.data.code ?? "refused", true);

  // Record which sections used the notes. Section names only, so no client detail enters the log.
  if (supporting_material) {
    const trace = traceSupportingDetails(generated.data.supporting_details_used, supporting_material);
    const names = trace.sections.map((key) => SECTION_TITLES[key]).join(", ") || "none";
    await logEvent({
      proposalId: id, actorId: user.id, step: "supporting_material", status: "success",
      message: `Supporting notes used in: ${names}` +
        (trace.unmatched ? `. ${trace.unmatched} claimed quote(s) did not match the notes, so check these sections.` : ""),
    });
  }
  return Response.json({ ok: true, id });
}
