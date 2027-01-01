// app/proposals/[id]/delivery-panel.tsx — email preview, Send to client, the client link and the PDF.
// It appears once a proposal is approved.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Props = {
  proposalId: string; sent: boolean;
  canSend: boolean; // true for the salesperson; the approver only follows the progress
  email: { subject: string; text: string };
  intended: string; actual: string; // who it is for, and where this demo really sends it
  link: string | null; // the client link, once the email was accepted
  summary: string; // what happened to the last attempt, if there was one
  failures: { message: string; error: string | null; when: string }[];
};
const button = "rounded-md border border-slate-400 bg-white px-4 py-2 text-sm font-medium hover:border-slate-700";

export function DeliveryPanel({ proposalId, sent, canSend, email, intended, actual, link, summary, failures }: Props) {
  const router = useRouter();
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = sending || refreshing;
  const retry = failures.length > 0 || summary !== "";

  async function send() {
    setNotice(null);
    setSending(true);
    try {
      const response = await fetch(`/api/proposals/${proposalId}/send`, { method: "POST" });
      const result = await response.json();
      // Together, so "accepted" never shows above a button that still offers to send.
      startRefresh(() => {
        if (!result.saved) setNotice({ ok: result.ok, message: result.message });
        router.refresh();
      });
    } catch {
      setNotice({ ok: false, message: "The connection was lost, so the result is unknown. Refresh the page before trying again. A retry can't send a second copy." });
    }
    setSending(false);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setNotice({ ok: false, message: "The browser did not allow copying. Open the link and copy it from there." });
    }
  }

  return (
    <section aria-label="Delivery" className="mt-4 rounded-lg border border-slate-300 bg-white p-4 text-sm">
      <h2 className="font-semibold">{sent ? "Sent to client" : canSend ? "Send to client" : "Waiting to be sent"}</h2>
      {!sent && !canSend && <p className="mt-1">The salesperson sends this to the client. There is nothing more for you to do.</p>}
      {summary && <p className="mt-1">{summary}</p>}

      {/* Open before sending, so the salesperson reads it. Folded away once it is done. */}
      <details open={!sent && canSend} className="mt-3 rounded-md border border-slate-200">
        <summary className="cursor-pointer p-3 font-medium">{sent ? "Email that was sent" : "Email preview"}</summary>
        <div className="border-t border-slate-200 p-3">
          <p><span className="text-slate-600">To:</span> {intended}</p>
          <p className="text-slate-600">This is a demo, so the email really goes to {actual}, never to the client.</p>
          <p className="mt-2"><span className="text-slate-600">Subject:</span> {email.subject}</p>
          <p className="mt-2 whitespace-pre-line break-words rounded-md bg-slate-50 p-3">{email.text}</p>
        </div>
      </details>

      {/* Saved failures sit beside the button that retries them. */}
      {!notice && failures.map((failure) => (
        <div key={failure.message} role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-red-800">
          <p>{failure.message}</p>
          <p className="mt-1 text-xs">Failed {failure.when}{failure.error && `. Reason: ${failure.error}`}</p>
        </div>
      ))}
      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={`mt-3 rounded-md p-3 ${notice.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>{notice.message}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {canSend && !sent && (
          <button type="button" onClick={send} disabled={busy} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {busy ? "Sending…" : retry ? "Retry sending" : "Send to client"}
          </button>
        )}
        {link && <a href={link} target="_blank" rel="noreferrer" className={button}>Open client page</a>}
        {link && <button type="button" onClick={() => copy(link)} className={button}>{copied ? "Link copied" : "Copy client link"}</button>}
        <a href={`/api/proposals/${proposalId}/pdf`} className={button}>Download PDF</a>
      </div>
    </section>
  );
}
