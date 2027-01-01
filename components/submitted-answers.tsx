// components/submitted-answers.tsx — collapsible panel with the form answers and notes behind a
// proposal, so anyone reviewing it can compare Claude's text with its source. Internal pages only.
import { FIELD_LIST, type Intake } from "@/lib/fields";
import { formatDate } from "@/lib/time";

export function SubmittedAnswers({ intake, notes, notesUsed }: { intake: Intake; notes: string; notesUsed?: string }) {
  const rows = [
    ...FIELD_LIST.map((field) => ({
      label: field.label,
      value: field.input === "date" && intake[field.key] ? formatDate(intake[field.key]) : intake[field.key],
    })),
    { label: "Supporting material", value: notes },
  ];
  return (
    <details className="mt-4 rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer p-4 font-semibold">Submitted answers and notes</summary>
      <dl className="divide-y divide-slate-100 border-t border-slate-200 px-4 text-sm">
        {rows.map((row) => (
          <div key={row.label} className="grid gap-1 py-3 sm:grid-cols-3">
            <dt className="text-slate-600">{row.label}</dt>
            <dd className="whitespace-pre-line sm:col-span-2">
              {row.value || <span className="italic text-slate-500">Not provided</span>}
            </dd>
          </div>
        ))}
        {/* Shows that Claude really used the notes, and where to look for them in the text. */}
        {notes && notesUsed && (
          <div className="grid gap-1 py-3 sm:grid-cols-3">
            <dt className="text-slate-600">Where Claude used the supporting material</dt>
            <dd className="sm:col-span-2">{notesUsed} <span className="text-slate-600">(first draft)</span></dd>
          </div>
        )}
      </dl>
    </details>
  );
}
