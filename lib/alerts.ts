// lib/alerts.ts — emails the team when a step fails. The app always shows the failure as well, so
// this is an extra, and a problem with the alert itself never affects the person's work.
import "server-only";
import { after } from "next/server";
import { runDb } from "./db";
import { sendFailureAlert } from "./email";
import { logEvent } from "./events";

const QUIET_MINUTES = 10; // the same failure again within this time sends no second email

type Failure = { proposalId: string | null; companyName: string; actorId: string; step: string; detail: string };

// "after" runs once the reply has gone out, so nobody waits for the alert.
export function alertFailure(failure: Failure) {
  after(async () => {
    const step = failure.step.replaceAll("_", " ");
    const message = `Alert emailed to the team: ${step} failed`;
    const since = new Date(Date.now() - QUIET_MINUTES * 60_000).toISOString();
    const recent = await runDb<{ id: string }[]>("checking recent alerts", (db) => {
      const query = db.from("events").select("id").eq("step", "failure_alert").eq("status", "success").eq("message", message).gt("created_at", since).limit(1);
      return failure.proposalId ? query.eq("proposal_id", failure.proposalId) : query.is("proposal_id", null);
    });
    if (recent.ok && recent.data.length > 0) return;
    const sent = await sendFailureAlert({ ...failure, step });
    // Only logged. Sending an alert about a failed alert could go on forever.
    await logEvent({
      proposalId: failure.proposalId, actorId: failure.actorId, step: "failure_alert", status: sent.ok ? "success" : "failure",
      message: sent.ok ? message : `The alert email about "${step}" was not sent`, errorMessage: sent.ok ? null : sent.detail,
    });
  });
}
