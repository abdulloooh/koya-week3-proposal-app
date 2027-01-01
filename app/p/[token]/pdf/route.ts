// app/p/[token]/pdf/route.ts — the client's PDF download. Same token and approval checks as the page.
import { logEvent } from "@/lib/events";
import { createPdf, pdfProblem, pdfResponse } from "@/lib/proposal-pdf";
import { loadByToken } from "@/lib/public-proposal";

export const maxDuration = 30;

export async function GET(_request: Request, { params }: RouteContext<"/p/[token]/pdf">) {
  const proposal = await loadByToken((await params).token);
  if (!proposal.ok) return pdfProblem(503, "The document is unavailable right now. Please try again in a few minutes.");
  if (!proposal.data) return pdfProblem(404, "This proposal is not available. Please contact Koya Talent for an up-to-date link.");
  const pdf = await createPdf(proposal.data);
  if (!pdf.ok) {
    // No person is signed in here. The team still needs to know that a client was let down.
    await logEvent({ actorId: null, step: "client_pdf", status: "failure", message: "A client could not download their PDF", errorMessage: pdf.detail });
    return pdfProblem(500, "The PDF could not be created. You can still read the proposal on its page.");
  }
  return pdfResponse(pdf.file, proposal.data.company_name);
}
