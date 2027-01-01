// lib/proposals.ts — loads one proposal for the server, in a single shared shape.
import "server-only";
import { runDb, type DbResult } from "./db";
import type { Intake } from "./fields";
import type { Gap, ProposalStatus, SavedFailure, Sections } from "./types";

export type Proposal = {
  id: string; intake: Intake; supporting_material: string; sections: Sections; gaps: Gap[];
  status: ProposalStatus; revision: number; failures: Record<string, SavedFailure>; updated_at: string;
  public_token: string | null; // internal pages only
};

// Returns null when there is no such proposal, which is different from a database error.
export async function loadProposal(id: string): Promise<DbResult<Proposal | null>> {
  return runDb<Proposal | null>("loading the proposal", (db) =>
    db.from("proposals")
      .select("id, intake, supporting_material, sections, gaps, status, revision, failures, updated_at, public_token")
      .eq("id", id)
      .maybeSingle<Proposal>(),
  );
}
