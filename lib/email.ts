// lib/email.ts — the only place that sends email, through Resend's HTTP API.
// Every email goes to DEMO_RECIPIENT_EMAIL, because a public demo must not email strangers.
import "server-only";
import { z } from "zod";
import { getAppUrl } from "./app-url";

const TIMEOUT_MS = 10_000;

// "detail" goes in the activity log. It never contains a key or an email address.
// "unknown" means Resend may have accepted the email although we never got a clear answer.
export type EmailResult = { ok: true; messageId: string } | { ok: false; unknown: boolean; detail: string };

// Resend remembers this key for 24 hours and ignores a repeat, so a retry cannot send twice.
// "simulateFailure" uses a wrong key, so Resend really refuses and our real error handling runs.
type Message = { subject: string; text: string; idempotencyKey?: string; simulateFailure?: boolean };

async function sendEmail({ idempotencyKey, simulateFailure, ...message }: Message): Promise<EmailResult> {
  const { RESEND_API_KEY: key, EMAIL_FROM: from, DEMO_RECIPIENT_EMAIL: to } = process.env;
  if (!key || !from || !to) return { ok: false, unknown: false, detail: "Email settings are missing on the server" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${simulateFailure ? "wrong-key-for-testing" : key}`,
        "Content-Type": "application/json",
        "User-Agent": "proposal-app/1.0", // Resend refuses requests without one
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      },
      body: JSON.stringify({ from, to, ...message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 409) {
      // This key was used before, for example by a retry from localhost with a different link.
      return { ok: false, unknown: true, detail: "Resend already has an email for this approval (HTTP 409). Check the Resend dashboard" };
    }
    if (!response.ok) {
      // A 4xx is a clear no. A 5xx is a fault at their end, so the email might still have gone.
      return { ok: false, unknown: response.status >= 500, detail: `${simulateFailure ? "Simulated: " : ""}Resend refused the email (HTTP ${response.status})` };
    }
    const reply = z.object({ id: z.string() }).safeParse(await response.json());
    return reply.success ? { ok: true, messageId: reply.data.id } : { ok: false, unknown: true, detail: "Resend sent an unexpected reply" };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, unknown: true, detail: timedOut ? "Resend did not answer in time" : "Resend could not be reached" };
  }
}

// Sends the proposal email. In this demo it also goes to DEMO_RECIPIENT_EMAIL, not to the client.
export async function sendClientEmail(email: { subject: string; text: string }, idempotencyKey: string, simulateFailure: boolean): Promise<EmailResult> {
  return sendEmail({ ...email, idempotencyKey, simulateFailure });
}

// Tells the team that a step failed. Names the step and links to it; no client text or notes.
export async function sendFailureAlert(failure: { proposalId: string | null; companyName: string; step: string; detail: string }): Promise<EmailResult> {
  const company = failure.companyName.replace(/\s+/g, " ");
  return sendEmail({
    subject: `Failed: ${failure.step} for ${company}`,
    text: [
      `The step "${failure.step}" failed for ${company}.`,
      `Reason: ${failure.detail}`,
      `See what happened here: ${getAppUrl()}${failure.proposalId ? `/proposals/${failure.proposalId}` : "/activity?show=failure"}`,
      "The app shows the failure and how to try again.",
    ].join("\n\n"),
  });
}

// Tells the salesperson what was decided, so an answer never waits for someone to open the app.
export async function sendDecisionAlert(proposal: { id: string; companyName: string; decidedBy: string; approved: boolean; hasNote: boolean }, simulateFailure: boolean): Promise<EmailResult> {
  const decision = proposal.approved ? "approved" : "rejected";
  return sendEmail({
    simulateFailure,
    subject: `${proposal.approved ? "Approved" : "Rejected"}: proposal for ${proposal.companyName.replace(/\s+/g, " ")}`,
    text: [
      `${proposal.decidedBy} ${decision} the proposal for ${proposal.companyName}.`,
      // The note itself stays in the app, because it may mention private details.
      ...(proposal.hasNote ? [`${proposal.decidedBy} left you a note in the app.`] : []),
      proposal.approved ? "It has not gone to the client yet. Open it to send it." : "Open it to read the reason, then click Revise to make changes.",
      `${getAppUrl()}/proposals/${proposal.id}`,
      "You will need to sign in as a salesperson.",
    ].join("\n\n"),
  });
}

// Tells the approver that something is waiting. Plain text, so nothing typed can act as HTML.
export async function sendApprovalAlert(proposal: { id: string; companyName: string; submittedBy: string; hasMessage: boolean }, simulateFailure: boolean): Promise<EmailResult> {
  return sendEmail({
    simulateFailure,
    subject: `Approval needed: proposal for ${proposal.companyName.replace(/\s+/g, " ")}`,
    text: [
      `${proposal.submittedBy} submitted a proposal for ${proposal.companyName}. It needs your decision before it can go to the client.`,
      // The message itself stays in the app, because it may mention private details.
      ...(proposal.hasMessage ? [`${proposal.submittedBy} left you a message in the app.`] : []),
      `Review it here: ${getAppUrl()}/proposals/${proposal.id}`,
      "You will need to sign in as an approver.",
    ].join("\n\n"),
  });
}
