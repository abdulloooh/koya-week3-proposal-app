// lib/email.ts — the only place that sends email, through Resend's HTTP API.
// Every email goes to DEMO_RECIPIENT_EMAIL, because a public demo must not email strangers.
import "server-only";
import { z } from "zod";
import { getAppUrl } from "./app-url";

const TIMEOUT_MS = 10_000;

// "detail" goes in the activity log. It never contains a key or an email address.
export type EmailResult = { ok: true; messageId: string } | { ok: false; detail: string };

async function sendEmail(message: { subject: string; text: string }): Promise<EmailResult> {
  const { RESEND_API_KEY: key, EMAIL_FROM: from, DEMO_RECIPIENT_EMAIL: to } = process.env;
  if (!key || !from || !to) return { ok: false, detail: "Email settings are missing on the server" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "User-Agent": "proposal-app/1.0", // Resend refuses requests without one
      },
      body: JSON.stringify({ from, to, ...message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { ok: false, detail: `Resend refused the email (HTTP ${response.status})` };
    const reply = z.object({ id: z.string() }).safeParse(await response.json());
    return reply.success ? { ok: true, messageId: reply.data.id } : { ok: false, detail: "Resend sent an unexpected reply" };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return { ok: false, detail: timedOut ? "Resend did not answer in time" : "Resend could not be reached" };
  }
}

// Tells the approver that something is waiting. Plain text, so nothing typed can act as HTML.
export async function sendApprovalAlert(proposal: { id: string; companyName: string; submittedBy: string; hasMessage: boolean }): Promise<EmailResult> {
  return sendEmail({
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
