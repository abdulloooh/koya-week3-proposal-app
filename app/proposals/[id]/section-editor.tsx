// app/proposals/[id]/section-editor.tsx — the six sections with Edit, Regenerate and history.
// Only one section can be worked on at a time. That way a save can never clash with another change
// made in the same tab.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SectionText } from "@/components/section-text";
import { SECTION_KEYS, SECTION_TITLES, type SectionKey, type Sections } from "@/lib/types";
import { INSTRUCTION_MAX, SECTION_MAX } from "@/lib/validation";
import { useWorkLock } from "./work-lock";

export type HistoryEntry = {
  id: string; section_key: SectionKey; version: number; content: string; how: string;
  instruction: string | null; who: string; when: string;
};
export type SectionFailure = { message: string; when: string; instruction: string };

type Props = {
  proposalId: string; revision: number; sections: Sections; canEdit: boolean;
  history: HistoryEntry[]; failures: Partial<Record<SectionKey, SectionFailure>>;
};
type Work = { key: SectionKey; mode: "edit" | "regenerate"; text: string; revision: number };

const RECENT = 5; // how many versions show before "Show older versions"
const button = "rounded-md border border-slate-300 px-3 py-1 text-sm hover:border-slate-500 disabled:opacity-50";
const mainButton = "rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60";

export function SectionEditor({ proposalId, revision, sections, canEdit, history, failures }: Props) {
  const router = useRouter();
  const [work, setWork] = useState<Work | null>(null); // the section being worked on, if any
  const [error, setError] = useState<{ key: SectionKey; message: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition(); // true until the saved data is on screen
  const busy = sending || refreshing;
  const waiting = useWorkLock(work !== null || busy); // another part of the page is saving
  const unavailable = busy || waiting || work !== null;

  // Remember the revision seen when work starts, so the server can spot an out-of-date save.
  const begin = (key: SectionKey, mode: Work["mode"], text: string) => {
    setError(null);
    setWork({ key, mode, text, revision });
  };

  async function send(job: Work) {
    setWork(job);
    setError(null);
    setSending(true);
    const editing = job.mode === "edit";
    try {
      const response = await fetch(`/api/proposals/${proposalId}/sections/${job.key}${editing ? "" : "/regenerate"}`, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: job.revision, [editing ? "content" : "instruction"]: job.text }),
      });
      const result = await response.json();
      if (!result.ok) setError({ key: job.key, message: result.message });
      // Load the saved text, or the saved failure. Closing the editor in the same step means it stays
      // open, saying "Saving…", until the new text is ready. The old text never shows in between.
      startRefresh(() => {
        if (result.ok) setWork(null);
        router.refresh();
      });
    } catch {
      setError({ key: job.key, message: "The connection was lost. Refresh the page to see whether the change was saved before trying again." });
    }
    setSending(false);
  }

  return SECTION_KEYS.map((key, index) => {
    const active = work?.key === key ? work : null;
    const saved = failures[key];
    const versions = history.filter((entry) => entry.section_key === key);
    const showVersion = (entry: HistoryEntry) => {
      const current = entry === versions[0]; // newest first
      return (
        <li key={entry.id}>
          <p className="text-slate-600">
            <span className="font-medium text-slate-900">Version {entry.version}{current && " (current)"}</span>: {entry.how} {entry.who}, {entry.when}
          </p>
          {entry.instruction && <p className="text-slate-600">Instruction: {entry.instruction}</p>}
          {!current && (
            <details className="mt-1">
              <summary className="cursor-pointer underline">Show text</summary>
              <div className="mt-2 rounded-md bg-slate-50 p-3"><SectionText text={entry.content} /></div>
              {canEdit && (
                // Opens the old text in the editor. Saving adds a new version, so nothing is lost.
                <button type="button" className={`${button} mt-2`} disabled={unavailable} onClick={() => begin(key, "edit", entry.content)}>
                  Edit from this version
                </button>
              )}
            </details>
          )}
        </li>
      );
    };
    return (
      <section key={key} id={key} className="scroll-mt-4 pt-7">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{index + 1}. {SECTION_TITLES[key]}</h2>
          {canEdit && !active && (
            <div className="flex gap-2">
              <button type="button" className={button} disabled={unavailable} onClick={() => begin(key, "edit", sections[key])}>Edit</button>
              <button type="button" className={button} disabled={unavailable} onClick={() => begin(key, "regenerate", "")}>Regenerate</button>
            </div>
          )}
        </div>

        {/* A saved failure stays until this section is changed successfully. */}
        {saved && !(active && sending) && (
          <div role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p>{saved.message}</p>
            <p className="mt-1 text-xs">Failed {saved.when}{saved.instruction && `. Instruction: "${saved.instruction}"`}</p>
            {canEdit && (
              <button type="button" disabled={busy || waiting} className="mt-2 font-medium underline disabled:opacity-50"
                onClick={() => send({ key, mode: "regenerate", text: saved.instruction, revision })}>
                Retry
              </button>
            )}
          </div>
        )}
        {error?.key === key && error.message !== saved?.message && (
          <p role="alert" className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-800">{error.message}</p>
        )}

        {active?.mode === "edit" ? (
          <form onSubmit={(event) => { event.preventDefault(); send(active); }}>
            <textarea aria-label={`Text of ${SECTION_TITLES[key]}`} value={active.text} maxLength={SECTION_MAX} disabled={busy}
              rows={Math.min(24, Math.max(8, active.text.split("\n").length + 3))}
              onChange={(event) => setWork({ ...active, text: event.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 leading-relaxed" />
            <p className="mt-1 text-xs text-slate-500">Start a line with &quot;- &quot; for a bullet. Replace [NEEDS INPUT] with the missing detail.</p>
            <div className="mt-3 flex items-center gap-3">
              <button className={mainButton} disabled={busy || active.text.trim() === ""}>{busy ? "Saving…" : "Save"}</button>
              <button type="button" className="text-sm underline" disabled={busy} onClick={() => setWork(null)}>Cancel</button>
            </div>
          </form>
        ) : (
          <div className={active && busy ? "opacity-50" : ""}><SectionText text={sections[key]} /></div>
        )}

        {active?.mode === "regenerate" && (
          <form onSubmit={(event) => { event.preventDefault(); send(active); }} className="mt-4 rounded-md border border-slate-300 bg-slate-50 p-4">
            <label className="text-sm font-medium">
              What should change? (optional)
              <textarea rows={2} value={active.text} maxLength={INSTRUCTION_MAX} disabled={busy} placeholder="For example: make this shorter"
                onChange={(event) => setWork({ ...active, text: event.target.value })}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-normal" />
            </label>
            <div className="mt-3 flex items-center gap-3">
              <button className={mainButton} disabled={busy}>{busy ? "Rewriting this section…" : "Regenerate"}</button>
              <button type="button" className="text-sm underline" disabled={busy} onClick={() => setWork(null)}>Cancel</button>
            </div>
          </form>
        )}

        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-slate-500">Version history ({versions.length})</summary>
          <ol className="mt-2 space-y-3 border-l-2 border-slate-200 pl-4">{versions.slice(0, RECENT).map(showVersion)}</ol>
          {/* Every version is kept, but a long list stays out of the way until someone asks. */}
          {versions.length > RECENT && (
            <details className="mt-3">
              <summary className="cursor-pointer underline">Show older versions ({versions.length - RECENT})</summary>
              <ol className="mt-2 space-y-3 border-l-2 border-slate-200 pl-4">{versions.slice(RECENT).map(showVersion)}</ol>
            </details>
          )}
        </details>
      </section>
    );
  });
}
