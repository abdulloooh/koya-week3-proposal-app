// lib/events.ts — writes one line to the activity log (the "events" table).
// Never pass client notes, email addresses or secrets in the messages.
import "server-only";
import { runDb, type DbResult } from "./db";
import type { EventStatus } from "./types";

export type NewEvent = {
  proposalId?: string | null; // empty when a proposal could not be created
  step: string;
  status: EventStatus;
  message: string;
  errorMessage?: string | null;
};

// Returns the result instead of hiding it, so the caller can react if logging fails.
export async function logEvent(event: NewEvent): Promise<DbResult<null>> {
  return runDb("event logging", (db) =>
    db.from("events").insert({
      proposal_id: event.proposalId ?? null,
      step: event.step,
      status: event.status,
      message: event.message.slice(0, 500),
      error_message: event.errorMessage?.slice(0, 500) ?? null,
    }),
  );
}
