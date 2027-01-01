// app/api/proposals/[id]/pdf/route.ts — PDF download for signed-in staff, only after approval.
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { createPdf, pdfProblem, pdfResponse } from "@/lib/proposal-pdf";
import { loadFinalById } from "@/lib/public-proposal";
import { shouldFail } from "@/lib/simulate";

export const maxDuration = 30;

export async function GET(_request: Request, { params }: RouteContext<"/api/proposals/[id]/pdf">) {
  const { id } = await params;
  const { user, denied } = await requireApiUser();
  if (denied) return denied;
  if (!z.uuid().safeParse(id).success) return pdfProblem(404, "This proposal was not found.");
  const proposal = await loadFinalById(id);
  if (!proposal.ok) return pdfProblem(503, "The database is unavailable. Please try again.");
  if (!proposal.data) return pdfProblem(409, "The PDF is available once the proposal is approved.");
  const pdf = await createPdf(proposal.data, await shouldFail("pdf", { userId: user.id, proposalId: id }));
  if (!pdf.ok) {
    await logEvent({ proposalId: id, actorId: user.id, step: "create_pdf", status: "failure", message: "The PDF download failed", errorMessage: pdf.detail });
    return pdfProblem(500, "The PDF could not be created. Nothing was changed. Please try again.");
  }
  return pdfResponse(pdf.file, proposal.data.company_name);
}
