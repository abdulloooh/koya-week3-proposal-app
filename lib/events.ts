// lib/events.ts — writes one line to the activity log (the "events" table).
// Never pass client notes, email addresses or secrets in the messages.
import "server-only";
import { runDb, type DbResult } from "./db";
import type { EventStatus } from "./types";

export type NewEvent = {
  proposalId?: string | null; // empty when a proposal could not be created
  actorId: string | null; // who did it; the database adds their name and role
  step: string;
  status: EventStatus;
  message: string;
  errorMessage?: string | null;
};

// Returns the result instead of hiding it, so the caller can react if logging fails.
export async function logEvent(event: NewEvent): Promise<DbResult<null>> {
  return runDb<null>("event logging", (db) =>
    db.rpc("log_event", {
      p_proposal_id: event.proposalId ?? null,
      p_actor_id: event.actorId,
      p_step: event.step,
      p_status: event.status,
      p_message: event.message.slice(0, 500),
      p_error_message: event.errorMessage?.slice(0, 500) ?? null,
    }),
  );
}
