// app/proposals/[id]/client-details.tsx — "Edit client details" button and form for drafts.
"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { CLIENT_DETAIL_KEYS, FIELD_LIST, type Intake } from "@/lib/fields";
import { useWorkLock } from "./work-lock";

export function ClientDetails({ proposalId, revision, intake }: { proposalId: string; revision: number; intake: Intake }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string> | null>(null); // null = form closed
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition(); // true until the saved details are on screen
  const busy = sending || refreshing;
  const waiting = useWorkLock(values !== null || busy); // a section is open or saving

  function open() {
    // Start from what is saved now, not from an earlier cancelled edit.
    setValues(Object.fromEntries(CLIENT_DETAIL_KEYS.map((key) => [key, intake[key]])));
    setErrors({});
    setFailure("");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setErrors({});
    setFailure("");
    try {
      const response = await fetch(`/api/proposals/${proposalId}/details`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // The revision lets the server refuse a save from an out-of-date tab.
        body: JSON.stringify({ revision, details: values }),
      });
      const result = await response.json();
      if (result.ok) {
        startRefresh(() => { // the form closes when the new details are ready
          setValues(null);
          router.refresh();
        });
      } else {
        setErrors(result.fields ?? {});
        setFailure(result.message);
      }
    } catch {
      setFailure("The connection was lost. Your changes are still here, so try again.");
    }
    setSending(false);
  }

  if (!values) {
    return <button type="button" onClick={open} disabled={waiting} className="mt-3 rounded-md border border-slate-400 bg-white px-3 py-1.5 text-sm font-medium hover:border-slate-700 disabled:opacity-50">Edit client details</button>;
  }
  return (
    <form onSubmit={save} noValidate className="mt-4 rounded-lg border border-slate-300 bg-white p-4">
      <p className="text-sm text-slate-600">
        This changes the heading and where the proposal will be sent. It does not rewrite the sections.
      </p>
      <fieldset disabled={busy} className="mt-3 grid gap-3 sm:grid-cols-2">
        {FIELD_LIST.filter((field) => field.key in values).map((field) => (
          <label key={field.key} className="text-sm font-medium">
            {field.label}
            <input type={field.input} value={values[field.key]} maxLength={field.maxLength}
              onChange={(event) => setValues({ ...values, [field.key]: event.target.value })}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-normal" />
            {errors[field.key] && <span className="text-xs text-red-700">{errors[field.key]}</span>}
          </label>
        ))}
      </fieldset>
      {failure && <p role="alert" className="mt-3 text-sm text-red-700">{failure}</p>}
      <div className="mt-4 flex gap-3">
        <button disabled={busy} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {busy ? "Saving…" : "Save details"}
        </button>
        <button type="button" disabled={busy} onClick={() => setValues(null)} className="text-sm underline">Cancel</button>
      </div>
    </form>
  );
}
