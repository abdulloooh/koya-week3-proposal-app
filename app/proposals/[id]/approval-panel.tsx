// app/proposals/[id]/approval-panel.tsx — what happens next: submit, withdraw, approve, reject,
// revise or reopen. It shows only the buttons this person can use at this status.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useSavedNote } from "@/lib/saved-note";
import type { StatusAction } from "@/lib/transitions";
import { NOTE_MAX } from "@/lib/validation";
import { useWorkLock } from "./work-lock";

type Props = {
  proposalId: string; userId: string; revision: number; actions: StatusAction[];
  mustFix: number; // how many things still block submitting
  failure: { message: string; when: string } | null; // the last failed step, kept until one works
  info: string; // where the proposal stands and what this person can do
};

const LABELS: Record<StatusAction, string> = {
  submit: "Submit for approval", withdraw: "Withdraw to make changes", approve: "Approve",
  reject: "Reject", revise: "Revise", reopen: "Reopen for editing",
};
// What the button says from the click until the new status is on screen.
const DOING: Record<StatusAction, string> = {
  submit: "Submitting…", withdraw: "Withdrawing…", approve: "Approving…", reject: "Rejecting…", revise: "Opening…", reopen: "Reopening…",
};
const MAIN: StatusAction[] = ["submit", "approve", "revise"];

export function ApprovalPanel({ proposalId, userId, revision, actions, mustFix, failure, info }: Props) {
  const router = useRouter();
  const [note, setNote] = useSavedNote(userId, proposalId); // survives a refusal or a refresh
  const [error, setError] = useState("");
  const [clicked, setClicked] = useState<StatusAction | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition(); // true until the new status is on screen
  const busy = sending || refreshing;
  const waiting = useWorkLock(busy); // a section is open or saving
  const deciding = actions.includes("approve");
  const submitting = actions.includes("submit");

  async function send(action: StatusAction) {
    setError("");
    if (action === "reject" && note.trim() === "") return setError("Add a note explaining why the proposal is rejected.");
    setClicked(action);
    setSending(true);
    try {
      const response = await fetch(`/api/proposals/${proposalId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The revision ties the decision to the exact text on this screen.
        body: JSON.stringify({ action, revision, note: deciding || submitting ? note : "" }),
      });
      const result = await response.json();
      if (!result.ok) setError(result.saved ? "" : result.message); // a saved failure shows on the page
      startRefresh(() => {
        if (result.ok && (deciding || submitting)) setNote(""); // it is saved with the step now
        router.refresh();
      });
    } catch {
      setError("The connection was lost. Refresh the page to see the current status before trying again.");
    }
    setSending(false);
  }

  return (
    // While deciding, the box stays in view, so the approver can read to the end and then act.
    // Phones are too short for that, so there it scrolls normally.
    <section aria-label="Approval" className={`mt-6 rounded-lg border border-slate-300 bg-white p-4 ${deciding ? "shadow-md sm:sticky sm:top-2 sm:z-10" : ""}`}>
      <p className="text-sm">{info}</p>
      {submitting && mustFix > 0 && (
        <p className="mt-2 text-sm text-amber-800">
          Fill in the {mustFix === 1 ? "item" : `${mustFix} items`} under &quot;Needs your input&quot; before submitting.
        </p>
      )}
      {submitting && mustFix === 0 && waiting && (
        <p className="mt-2 text-sm text-amber-800">Save or cancel the change you are making below before submitting.</p>
      )}
      {(deciding || submitting) && (
        <label className="mt-3 block text-sm font-medium">
          {deciding ? "Note to the salesperson (required to reject)" : "Message to the approver (optional)"}
          <textarea rows={2} value={note} maxLength={NOTE_MAX} disabled={busy} onChange={(event) => setNote(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" />
        </label>
      )}
      {!deciding && !submitting && note && (
        <div className="mt-3 rounded-md bg-slate-100 p-3 text-sm">
          <p className="font-medium">Your unsent note is saved in this browser. It will be here when you can use it again.</p>
          <p className="mt-1 whitespace-pre-line break-words">{note}</p>
          <button type="button" onClick={() => setNote("")} className="mt-2 underline">Delete note</button>
        </div>
      )}
      {/* Inside the box, so it is in view even when the approver has scrolled down. */}
      {failure && !error && (
        <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {failure.message} <span className="text-xs">({failure.when})</span>
        </p>
      )}
      {error && <p role="alert" className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {actions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-3">
          {actions.map((action) => (
            <button key={action} type="button" onClick={() => send(action)}
              disabled={busy || (action === "submit" && (mustFix > 0 || waiting))}
              className={`rounded-md px-4 py-2 text-sm font-medium disabled:opacity-50 ${
                MAIN.includes(action) ? "bg-slate-900 text-white" : "border border-slate-300 hover:border-slate-500"}`}>
              {busy && clicked === action ? DOING[action] : LABELS[action]}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
