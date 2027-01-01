// lib/public-proposal.ts — finds the proposal behind a client link and returns ONLY what a client
// may see. Notes, questions, messages and activity are never even loaded here.
import "server-only";
import { runDb, type DbResult } from "./db";
import type { ProposalStatus, Sections } from "./types";

export type PublicProposal = {
  client_name: string; company_name: string; salesperson_name: string; date_of_call: string;
  sections: Sections; status: ProposalStatus; updated_at: string;
};
// Written once, so the client page, the client PDF and the internal PDF all load the same details.
const COLUMNS = "sections, status, updated_at, client_name:intake->>client_name, company_name:intake->>company_name, salesperson_name:intake->>salesperson_name, date_of_call:intake->>date_of_call";

// Only these may be read by a client or turned into a PDF.
const FINAL: ProposalStatus[] = ["approved", "sent"];

// The long random token is the only key to a client link. It is created when someone clicks Send,
// and reopening the proposal deletes it, so an old link stops working at once.
export async function loadByToken(token: string): Promise<DbResult<PublicProposal | null>> {
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) return { ok: true, data: null };
  return runDb<PublicProposal | null>("loading a client link", (db) =>
    db.from("proposals").select(COLUMNS).eq("public_token", token).in("status", FINAL).maybeSingle<PublicProposal>());
}

// For signed-in staff: the same client version, found by ID and only once it is approved.
export async function loadFinalById(id: string): Promise<DbResult<PublicProposal | null>> {
  return runDb<PublicProposal | null>("loading the approved proposal", (db) =>
    db.from("proposals").select(COLUMNS).eq("id", id).in("status", FINAL).maybeSingle<PublicProposal>());
}
