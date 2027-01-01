// app/proposals/[id]/approval-panel.tsx — what happens next: submit, withdraw, approve, reject,
// revise or reopen. It shows only the buttons this person can use at this status.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { StatusAction } from "@/lib/transitions";
import { NOTE_MAX } from "@/lib/validation";

type Props = {
  proposalId: string; revision: number; actions: StatusAction[];
  blockers: string[]; // what must be fixed before submitting
  info: string; // one line explaining the current status
};

const LABELS: Record<StatusAction, string> = {
  submit: "Submit for approval", withdraw: "Withdraw to make changes", approve: "Approve",
  reject: "Reject", revise: "Revise", reopen: "Reopen for editing",
};
const MAIN: StatusAction[] = ["submit", "approve", "revise"];

export function ApprovalPanel({ proposalId, revision, actions, blockers, info }: Props) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState<StatusAction | null>(null);
  const [refreshing, startRefresh] = useTransition(); // true until the new status is on screen
  const busy = sending !== null || refreshing;
  const deciding = actions.includes("approve");

  async function send(action: StatusAction) {
    setError("");
    if (action === "reject" && note.trim() === "") return setError("Add a note explaining why the proposal is rejected.");
    setSending(action);
    try {
      const response = await fetch(`/api/proposals/${proposalId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The revision ties the decision to the exact text on this screen.
        body: JSON.stringify({ action, revision, note }),
      });
      const result = await response.json();
      if (result.ok) setNote("");
      else setError(result.message);
      startRefresh(() => router.refresh());
    } catch {
      setError("The connection was lost. Refresh the page to see the current status before trying again.");
    }
    setSending(null);
  }

  return (
    <section aria-label="Approval" className="mt-6 rounded-lg border border-slate-300 bg-white p-4">
      <p className="text-sm">{info}</p>
      {actions.includes("submit") && blockers.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
          {blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
        </ul>
      )}
      {deciding && (
        <label className="mt-3 block text-sm font-medium">
          Note (required to reject)
          <textarea rows={2} value={note} maxLength={NOTE_MAX} disabled={busy} onChange={(event) => setNote(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" />
        </label>
      )}
      {error && <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {actions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-3">
          {actions.map((action) => (
            <button key={action} type="button" onClick={() => send(action)}
              disabled={busy || (action === "submit" && blockers.length > 0)}
              className={`rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50 ${
                MAIN.includes(action) ? "bg-slate-900 text-white" : "border border-slate-300 hover:border-slate-500"}`}>
              {sending === action ? "Saving…" : LABELS[action]}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
