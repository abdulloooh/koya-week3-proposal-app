// app/proposals/[id]/gap-answer.tsx — one question from "Needs your input", with its own box.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { SectionKey } from "@/lib/types";
import { ANSWER_MAX } from "@/lib/validation";
import { useWorkLock } from "./work-lock";

type Props = {
  proposalId: string; revision: number; section: SectionKey; position: number; // which question in the section
  label: string; context: string; // what the box is for, and the line the answer goes into
};

export function GapAnswer({ proposalId, revision, section, position, label, context }: Props) {
  const router = useRouter();
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = sending || refreshing;
  const waiting = useWorkLock(busy); // a section is open, or another answer is saving

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSending(true);
    try {
      const response = await fetch(`/api/proposals/${proposalId}/sections/${section}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision, position, answer }),
      });
      const result = await response.json();
      if (!result.ok) setError(result.message); // the typed answer stays in the box
      // Once saved, this box disappears with its question. After an unclear answer (400) nothing has
      // changed, so there is nothing to load and the button is ready again at once.
      if (response.status !== 400) startRefresh(() => router.refresh());
    } catch {
      setError("The connection was lost. Refresh the page to see whether the answer was saved before trying again.");
    }
    setSending(false);
  }

  return (
    <form onSubmit={save} className="mt-2">
      <p className="text-slate-600">Goes into: &ldquo;{context}&rdquo;</p>
      <div className="mt-1 flex flex-wrap gap-2">
        <input aria-label={label} value={answer} maxLength={ANSWER_MAX} disabled={busy} onChange={(event) => setAnswer(event.target.value)}
          className="min-w-0 flex-1 rounded-md border border-slate-400 bg-white px-3 py-1.5" />
        <button disabled={busy || waiting || answer.trim() === ""} className="rounded-md bg-slate-900 px-4 py-1.5 font-medium text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      {error && <p role="alert" className="mt-1 text-red-700">{error}</p>}
    </form>
  );
}
