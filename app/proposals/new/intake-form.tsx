// app/proposals/new/intake-form.tsx — the intake form. It keeps every answer if something fails.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { FIELD_LIST, SUPPORTING_MATERIAL_MAX, type Intake, type IntakeKey } from "@/lib/fields";
import { fieldErrors, newProposalSchema } from "@/lib/validation";

const EMPTY = Object.fromEntries(FIELD_LIST.map((field) => [field.key, ""])) as Intake;

type Props = {
  salespersonName: string;
  startWith: { intake: Partial<Intake>; notes: string } | null; // sample answers, if requested
};

export function IntakeForm({ salespersonName, startWith }: Props) {
  const router = useRouter();
  const [intake, setIntake] = useState<Intake>({ ...EMPTY, ...startWith?.intake, salesperson_name: salespersonName });
  const [notes, setNotes] = useState(startWith?.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [duplicateId, setDuplicateId] = useState(""); // a similar proposal the server found
  // One ID per set of answers. Retrying unchanged answers reuses it, so a lost reply cannot create
  // a duplicate. Changing an answer clears it, because that is a different proposal.
  const proposalId = useRef<string | null>(null);

  function change(key: IntakeKey, value: string) {
    proposalId.current = null;
    if (duplicateId) {
      // The answers changed, so the earlier match may no longer apply. Other errors stay visible.
      setDuplicateId("");
      setFailure("");
    }
    setIntake((current) => ({ ...current, [key]: value }));
  }

  async function generate(event: FormEvent | null, allowDuplicate = false) {
    event?.preventDefault();
    setFailure("");
    setDuplicateId("");
    proposalId.current ??= crypto.randomUUID();

    // Same rules as the server, checked here first for a quick answer.
    const input = newProposalSchema.safeParse({ id: proposalId.current, intake, supporting_material: notes });
    if (!input.success) {
      setErrors(fieldErrors(input.error));
      setFailure("Some answers need fixing. See the messages below.");
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const response = await fetch("/api/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input.data, ...(allowDuplicate && { allow_duplicate: true }) }),
      });
      const result = await response.json();
      if (result.ok) {
        router.push(`/proposals/${result.id}`);
        return; // stay "busy" until the new page opens
      }
      setErrors(result.fields ?? {});
      setDuplicateId(result.duplicate_id ?? "");
      setFailure(result.message);
      router.refresh(); // updates the "Test a failure" panel; the typed answers stay
    } catch {
      setFailure("The connection was lost. Your answers are still here, and it is safe to try again.");
    }
    setBusy(false);
  }

  const inputStyle = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-normal";

  return (
    <form onSubmit={(event) => generate(event)} noValidate className="mt-6 space-y-5 rounded-lg border border-slate-200 bg-white p-6">
      {/* Locks every input while Claude is writing, so the answers match what was sent. */}
      <fieldset disabled={busy} className="space-y-5">
        {FIELD_LIST.map((field) => {
          const shared = {
            id: field.key, value: intake[field.key], maxLength: field.maxLength, className: inputStyle,
            "aria-invalid": Boolean(errors[field.key]), "aria-describedby": `${field.key}-help`,
            onChange: (event: { target: { value: string } }) => change(field.key, event.target.value),
          };
          return (
            <div key={field.key}>
              <label htmlFor={field.key} className="text-sm font-medium">
                {field.label} {field.required && <span className="text-red-700">(required)</span>}
              </label>
              {field.input === "textarea" ? <textarea rows={3} {...shared} /> : <input type={field.input} {...shared} />}
              <p id={`${field.key}-help`} className={`mt-1 text-xs ${errors[field.key] ? "text-red-700" : "text-slate-500"}`}>
                {errors[field.key] ?? field.meaning}
              </p>
            </div>
          );
        })}
        <div>
          <label htmlFor="supporting_material" className="text-sm font-medium">Supporting material</label>
          <textarea id="supporting_material" rows={6} value={notes} maxLength={SUPPORTING_MATERIAL_MAX} className={inputStyle}
            onChange={(event) => { proposalId.current = null; setNotes(event.target.value); }} />
          <p className={`mt-1 text-xs ${errors.supporting_material ? "text-red-700" : "text-slate-500"}`}>
            {errors.supporting_material ?? "Optional. Paste discovery notes. Claude uses what is relevant; the client never sees the notes."}
          </p>
        </div>
      </fieldset>

      {failure && !duplicateId && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{failure}</p>}
      {duplicateId && (
        <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-medium">{failure}</p>
          <p className="mt-1">Is this the same work? Nothing has been generated yet.</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <Link href={`/proposals/${duplicateId}`} className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white">
              Open the existing one
            </Link>
            <button type="button" onClick={() => generate(null, true)} className="font-medium underline">
              Create another anyway
            </button>
          </div>
        </div>
      )}
      {!duplicateId && <button type="submit" disabled={busy}
        className="rounded-md bg-slate-900 px-5 py-2 font-medium text-white disabled:opacity-60">
        {busy ? "Writing the proposal…" : failure ? "Try again" : "Generate proposal"}
      </button>}
      {busy && <p role="status" className="text-sm text-slate-600">This can take a minute or two. Please keep this page open.</p>}
    </form>
  );
}
