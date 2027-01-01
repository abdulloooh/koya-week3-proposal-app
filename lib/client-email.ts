// lib/client-email.ts — the email a client receives, based on assets/client-email-template.md.
// The preview and the real email both use this, so the salesperson sees exactly what will be sent.
import type { Intake } from "./fields.ts";

export function buildClientEmail(
  intake: Pick<Intake, "client_name" | "company_name" | "salesperson_name">, link: string,
  introduction: string, // the approved opening, so the email and the proposal greet the client alike
): { subject: string; text: string } {
  // Only a short first line such as "Dear Ada," counts. Anything else falls back to the template's "Hi".
  const greeting = introduction.trimStart().match(/^(?:Dear|Hi|Hello) [^\n,]{1,80},/)?.[0] ?? `Hi ${intake.client_name},`;
  return {
    subject: `Proposal for ${intake.company_name.replace(/\s+/g, " ").trim()}`, // a subject must be one line
    text: [
      greeting,
      "Thanks again for taking the time to speak with us. Based on our conversation, we have put together a customized proposal for your review.",
      `You can view the proposal here: ${link}`,
      "This document outlines the project scope, timeline, pricing details, and recommended approach.",
      "If you have any questions or would like to make adjustments, feel free to reach out. We are happy to iterate with you.",
      "Looking forward to hearing your thoughts.",
      // The salesperson's name can be blank on the form, so leave its line out instead of a gap.
      ["Best regards,", intake.salesperson_name, "Koya Talent"].filter(Boolean).join("\n"),
    ].join("\n\n"),
  };
}

// Shows "ab•••@example.com", so a personal address is not readable on screen or in a recording.
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return domain ? `${name.slice(0, 2)}•••@${domain}` : "•••";
}
