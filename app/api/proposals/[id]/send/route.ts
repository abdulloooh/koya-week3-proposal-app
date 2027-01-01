// app/api/proposals/[id]/send/route.ts — emails an approved proposal to the client, or retries.
// Order matters: 1. make the PDF, 2. lock and record the attempt, 3. email, 4. record the result.
// The database decides whether sending is allowed. This file never decides from the page's word.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { alertFailure } from "@/lib/alerts";
import { getAppUrl } from "@/lib/app-url";
import { requireApiUser } from "@/lib/auth";
import { buildClientEmail } from "@/lib/client-email";
import { runDb } from "@/lib/db";
import { sendClientEmail } from "@/lib/email";
import { createPdf } from "@/lib/proposal-pdf";
import { loadFinalById } from "@/lib/public-proposal";
import { shouldFail } from "@/lib/simulate";

export const maxDuration = 60;

type Begin = {
  ok: boolean; code?: string; message?: string; already_sent?: boolean;
  delivery_id?: string; token?: string; idempotency_key?: string;
};
// "saved" tells the page that this failure is stored on the proposal. The page then shows the stored
// one only, instead of the same problem twice.
const reply = (status: number, message: string, saved = false) => Response.json({ ok: false, message, saved }, { status });

export async function POST(_request: Request, { params }: RouteContext<"/api/proposals/[id]/send">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return reply(404, "This proposal was not found.");
  const { user, denied } = await requireApiUser({ role: "salesperson", step: "send_email", proposalId: id });
  if (denied) return denied;

  const loaded = await loadFinalById(id);
  if (!loaded.ok) return reply(503, "The database is unavailable. Nothing was sent. Please try again.");
  const proposal = loaded.data;
  const target = { userId: user.id, proposalId: id }; // for failures chosen on purpose

  // 1. Prove that the document works before the client is told about it.
  if (proposal?.status === "approved") {
    const pdf = await createPdf(proposal, await shouldFail("pdf", target));
    const message = pdf.ok ? "The PDF was created" : "The PDF could not be created, so nothing was sent. The proposal is still approved.";
    // For testing: pretend that the activity log cannot be reached.
    const logged = pdf.ok && await shouldFail("activity_log", target) ? { ok: false as const, error: "Simulated: log unavailable" } : await runDb<{ ok: boolean }>("recording the PDF", (db) => pdf.ok
      ? db.rpc("record_success", { p_proposal_id: id, p_actor_id: user.id, p_step: "create_pdf", p_key: "pdf", p_message: message })
      : db.rpc("record_failure", { p_proposal_id: id, p_actor_id: user.id, p_step: "create_pdf", p_key: "pdf", p_message: message, p_error_message: pdf.detail, p_retry: null }));
    if (!pdf.ok) {
      alertFailure({ proposalId: id, companyName: proposal.company_name, actorId: user.id, step: "create_pdf", detail: pdf.detail });
      return reply(500, message, logged.ok);
    }
    // An email we cannot record would be untraceable, so stop while stopping is still possible.
    if (!logged.ok) {
      const stopped = "The activity log could not be saved, so nothing was sent. The proposal is still approved. Please try again.";
      // Try once more to leave a trace. If the database is really down, this fails too, and the
      // message on screen and the server console are all that is left.
      const traced = await runDb<{ ok: boolean }>("recording the stopped delivery", (db) =>
        db.rpc("record_failure", { p_proposal_id: id, p_actor_id: user.id, p_step: "send_email", p_key: "send", p_message: stopped, p_error_message: logged.error, p_retry: null }));
      alertFailure({ proposalId: id, companyName: proposal.company_name, actorId: user.id, step: "send_email", detail: logged.error });
      return reply(503, stopped, traced.ok);
    }
  }

  // 2. The database checks status, approval, questions and client email, and refuses a second click.
  //    A draft also gets here, so the refusal is logged with the person's name.
  const begun = await runDb<Begin>("starting the delivery", (db) =>
    db.rpc("begin_delivery", {
      p_proposal_id: id, p_actor_id: user.id,
      p_new_token: randomBytes(32).toString("base64url"), // 256 random bits: impossible to guess
      p_actual_recipient: process.env.DEMO_RECIPIENT_EMAIL ?? "",
    }));
  if (!begun.ok) return reply(503, "The database is unavailable. Nothing was sent. Please try again.");
  const { data } = begun;
  if (!data.ok) return reply(data.code === "no_permission" ? 403 : data.code === "not_found" ? 404 : 409, data.message ?? "The proposal was not sent.");
  if (data.already_sent) return Response.json({ ok: true, message: "This proposal was already sent. No second email was sent." });
  if (!proposal || !data.delivery_id || !data.token || !data.idempotency_key) return reply(409, "The proposal changed just now. Refresh the page and try again.");

  // 3. Send.
  const result = await sendClientEmail(buildClientEmail(proposal, `${getAppUrl()}/p/${data.token}`, proposal.sections.introduction), data.idempotency_key, await shouldFail("client_email", target));

  // 4. Record the answer. Saving is tried twice, because the email may already be on its way.
  const record = () => runDb<{ ok: boolean }>("recording the delivery", (db) =>
    db.rpc("finish_delivery", {
      p_delivery_id: data.delivery_id, p_status: result.ok ? "accepted" : result.unknown ? "unknown" : "failed",
      p_provider_message_id: result.ok ? result.messageId : null, p_error_message: result.ok ? null : result.detail,
    }));
  let saved = await record();
  if (!saved.ok) saved = await record();

  if (result.ok && !(saved.ok && saved.data.ok)) {
    return reply(500, "The email was accepted, but that could not be saved here. Wait 2 minutes, then click the send button again. It will only correct the record, not send a second email.");
  }
  if (result.ok) return Response.json({ ok: true, message: "The email was accepted for delivery." });
  alertFailure({ proposalId: id, companyName: proposal.company_name, actorId: user.id, step: "send_email", detail: result.detail });
  return reply(502, result.unknown
    ? "We could not confirm whether the email was sent. The proposal is still approved. Click Retry sending: it cannot send a second copy."
    : "The email was not sent. The proposal is still approved. Fix the problem, then click Retry sending.", saved.ok && saved.data.ok);
}
