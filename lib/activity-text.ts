// lib/activity-text.ts — turns the short names stored in the activity log into plain words. Only the
// display changes, so older log lines read well too and the stored record stays as it was written.
import { SECTION_KEYS, SECTION_TITLES } from "./types.ts";

const STEPS: Record<string, string> = {
  generate: "Proposal drafted", supporting_material: "Call notes used", claude_call: "Claude asked",
  edit_section: "Section edited", regenerate_section: "Section rewritten", edit_client_details: "Client details edited",
  submit: "Submitted for approval", withdraw: "Withdrawn", approve: "Approved", reject: "Rejected",
  revise: "Revision started", reopen: "Reopened", approval_alert: "Approver emailed", decision_alert: "Salesperson emailed",
  create_pdf: "PDF created", client_pdf: "Client PDF download", send_start: "Sending started", send_email: "Email sent to client",
  failure_alert: "Failure alert emailed", sign_in: "Signed in", open_new_proposal: "New proposal page",
};
// The same step when it did not happen. "Approved" next to "Refused" would be confusing.
const ATTEMPTS: Record<string, string> = {
  generate: "Draft a proposal", edit_section: "Edit a section", regenerate_section: "Rewrite a section", edit_client_details: "Edit client details",
  submit: "Submit for approval", withdraw: "Withdraw", approve: "Approve", reject: "Reject", revise: "Start a revision", reopen: "Reopen",
  approval_alert: "Email the approver", decision_alert: "Email the salesperson", create_pdf: "Create the PDF", send_email: "Send to client", failure_alert: "Email a failure alert",
};

const sentence = (step: string) => step.charAt(0).toUpperCase() + step.slice(1).replaceAll("_", " ");

export function stepLabel(step: string, status: string): string {
  return (status !== "success" && ATTEMPTS[step]) || STEPS[step] || sentence(step);
}

// "Section edited: proposed_solution (version 6)" becomes "Proposed Solution, Version 6".
export function plainMessage(message: string): string {
  const keys = SECTION_KEYS.join("|");
  return message
    .replace(new RegExp(`^Section (?:edited|regenerated): (${keys}) \\(version (\\d+)\\)$`), (_, key, version) => `${SECTION_TITLES[key as keyof typeof SECTION_TITLES]}, Version ${version}`)
    .replace(new RegExp(`^Claude request started: rewrite (${keys})$`), (_, key) => `Asked to rewrite ${SECTION_TITLES[key as keyof typeof SECTION_TITLES]}`)
    .replace("Claude request started: full proposal", "Asked to write a full proposal")
    .replace(/^(Proposal \w+) at revision \d+$/, "$1") // an internal number that means nothing to readers
    .replace("Alert emailed to the team: ", "About: ")
    .replace(/"(pending_approval)"/, '"pending approval"');
}
