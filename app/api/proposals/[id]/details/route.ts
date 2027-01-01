// app/api/proposals/[id]/details/route.ts — corrects the client details in a draft's heading.
// The database function checks the role, status and revision, and logs the change.
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { runDb } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { clientDetailsSchema, fieldErrors } from "@/lib/validation";

// Each refusal from the database gets the matching web status code.
const STATUS: Record<string, number> = { no_permission: 403, not_found: 404, invalid: 400 };

export async function PATCH(request: Request, { params }: RouteContext<"/api/proposals/[id]/details">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return Response.json({ ok: false, message: "This proposal was not found." }, { status: 404 });
  const { user, denied } = await requireApiUser({ role: "salesperson", step: "edit_client_details", proposalId: id });
  if (denied) return denied;

  const input = clientDetailsSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) {
    return Response.json({ ok: false, message: "Some details need fixing.", fields: fieldErrors(input.error) }, { status: 400 });
  }

  const saved = await runDb<{ ok: boolean; code?: string; message?: string }>("saving client details", (db) =>
    db.rpc("update_client_details", {
      p_proposal_id: id, p_actor_id: user.id, p_expected_revision: input.data.revision, p_details: input.data.details,
    }),
  );
  if (!saved.ok) {
    await logEvent({ proposalId: id, actorId: user.id, step: "edit_client_details", status: "failure", message: "Client details were not saved", errorMessage: saved.error });
    return Response.json({ ok: false, message: "The details could not be saved. Nothing was changed. Please try again." }, { status: 503 });
  }
  if (!saved.data.ok) {
    return Response.json({ ok: false, message: saved.data.message }, { status: STATUS[saved.data.code ?? ""] ?? 409 });
  }
  return Response.json({ ok: true });
}
