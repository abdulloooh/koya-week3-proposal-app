// app/api/proposals/[id]/status/route.ts — submit, withdraw, approve, reject, revise and reopen.
// The database function makes the real decision: it checks the role, status, revision and gaps in
// one locked step, so a double click or an old tab cannot skip anything.
import { z } from "zod";
import { alertFailure } from "@/lib/alerts";
import { requireApiUser } from "@/lib/auth";
import { findUnanswered } from "@/lib/checks";
import { runDb } from "@/lib/db";
import { sendApprovalAlert, sendDecisionAlert } from "@/lib/email";
import { logEvent } from "@/lib/events";
import { loadProposal } from "@/lib/proposals";
import { shouldFail } from "@/lib/simulate";
import { explainRefusal, type ApprovalStep } from "@/lib/status-text";
import { TRANSITIONS } from "@/lib/transitions";
import { statusChangeSchema } from "@/lib/validation";

export const maxDuration = 30; // enough for the save and the alert email

// Each refusal from the database gets the matching web status code. Anything else is a conflict.
const STATUS: Record<string, number> = { no_permission: 403, own_work: 403, not_found: 404, invalid: 400, note_required: 400 };
const reply = (status: number, message: string) => Response.json({ ok: false, message }, { status });

export async function POST(request: Request, { params }: RouteContext<"/api/proposals/[id]/status">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return reply(404, "This proposal was not found.");
  const input = statusChangeSchema.safeParse(await request.json().catch(() => null));
  // Check the login before describing what is wrong with the request.
  const action = input.success ? input.data.action : null;
  const { user, denied } = await requireApiUser({
    role: action ? TRANSITIONS[action].role : undefined, step: action ?? "change_status", proposalId: id,
  });
  if (denied) return denied;
  if (!input.success || !action) return reply(400, input.error?.issues[0].message ?? "Unknown action.");

  const loaded = await loadProposal(id);
  if (!loaded.ok) return reply(503, "The database is unavailable. Nothing was changed. Please try again.");
  if (!loaded.data) return reply(404, "This proposal was not found.");
  const { intake } = loaded.data;

  // Sending needs the client's email, and an approved proposal is locked. Without this check the
  // gap would only be noticed after approval, and fixing it would mean approving all over again.
  if (action === "submit" && loaded.data.status === "draft" && !intake.client_email) {
    const message = "Add the client's email under Edit client details first. It can't be added after approval.";
    await logEvent({ proposalId: id, actorId: user.id, step: "submit", status: "blocked", message, errorMessage: "no_client_email" });
    return reply(409, message);
  }

  // A deleted price or timeline leaves no marker for the database to find, so it is checked here.
  const unanswered = action === "submit" && loaded.data.status === "draft" ? findUnanswered(loaded.data.sections) : [];
  if (unanswered.length > 0) {
    const message = `The proposal has no clear ${unanswered.map((item) => item.section === "pricing" ? "price" : "timeline").join(" or ")}. Add it before submitting.`;
    await logEvent({ proposalId: id, actorId: user.id, step: "submit", status: "blocked", message, errorMessage: "no_figure" });
    return reply(409, message);
  }

  const saved = await shouldFail("approval_save", { userId: user.id, proposalId: id })
    ? { ok: false as const, error: "Simulated: the approval step could not be saved" }
    : await runDb<{ ok: boolean; code?: string; message?: string }>("changing the status", (db) =>
    db.rpc("change_proposal_status", {
      p_proposal_id: id, p_actor_id: user.id, p_expected_revision: input.data.revision, p_action: action, p_note: input.data.note,
    }),
  );
  if (!saved.ok) {
    const message = `The latest attempt to ${action} this proposal was not saved. Its status has not changed. Please try again.`;
    const logged = await recordApprovalFailure(id, user.id, action, message, saved.error, { action });
    alertFailure({ proposalId: id, companyName: intake.company_name, actorId: user.id, step: action, detail: saved.error });
    // "saved" means the page will show the stored error, so it need not show this one as well.
    return Response.json({ ok: false, saved: logged.ok, message: logged.ok ? message : `${message} This failure could not be added to the log.` }, { status: 503 });
  }
  if (saved.data.code === "wrong_status" || saved.data.code === "stale") {
    // Someone else acted first. Say who did what, instead of only naming the current status.
    const last = await runDb<ApprovalStep | null>("loading the last approval step", (db) =>
      db.from("approvals").select("decision, created_at, profiles(full_name)").eq("proposal_id", id)
        .order("seq", { ascending: false }).limit(1).maybeSingle<ApprovalStep>());
    if (last.ok && last.data) return reply(409, explainRefusal(action, saved.data.code, last.data));
  }
  if (!saved.data.ok) return reply(STATUS[saved.data.code ?? ""] ?? 409, saved.data.message ?? "The status was not changed.");

  if (action === "submit") {
    // The proposal is already waiting, so a failed alert must not undo that. It is only reported.
    const alert = await sendApprovalAlert(
      { id, companyName: intake.company_name, submittedBy: user.full_name, hasMessage: input.data.note !== "" },
      await shouldFail("approval_email", { userId: user.id, proposalId: id }),
    );
    if (alert.ok) {
      await logEvent({ proposalId: id, actorId: user.id, step: "approval_alert", status: "success", message: "The approver was emailed" });
    } else {
      const message = "The proposal is waiting for approval, but the email to the approver failed. Tell them yourself.";
      await recordApprovalFailure(id, user.id, "approval_alert", message, alert.detail, null);
    }
  }

  if (action === "approve" || action === "reject") {
    // The decision is already saved, so a failed email must not undo it. It is only reported.
    // A refused or repeated decision returned above, so it can never send an email.
    const alert = await sendDecisionAlert(
      { id, companyName: intake.company_name, decidedBy: user.full_name, approved: action === "approve", hasNote: input.data.note !== "" },
      await shouldFail("decision_email", { userId: user.id, proposalId: id }),
    );
    if (alert.ok) {
      await logEvent({ proposalId: id, actorId: user.id, step: "decision_alert", status: "success", message: "The salesperson was emailed the decision" });
    } else {
      const message = `Your decision was saved, but the email to the salesperson ${alert.unknown ? "could not be confirmed" : "failed"}. Tell them yourself.`;
      // Naming the action makes the page show this to the approver, who can do something about it.
      await recordApprovalFailure(id, user.id, "decision_alert", message, alert.detail, { action });
    }
  }
  return Response.json({ ok: true });
}

// Logs the failure and saves a banner on the proposal. The next successful step clears it.
async function recordApprovalFailure(id: string, actorId: string, step: string, message: string, detail: string, retry: { action: string } | null) {
  return runDb<{ ok: boolean }>("recording the failure", (db) =>
    db.rpc("record_failure", {
      p_proposal_id: id, p_actor_id: actorId, p_step: step, p_key: "approval", p_message: message, p_error_message: detail, p_retry: retry,
    }),
  );
}
