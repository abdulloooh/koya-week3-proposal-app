// components/approval-history.tsx — collapsible list of every approval step, newest first.
import type { ExplainedStep } from "@/lib/status-text";
import { formatWat } from "@/lib/time";

export type ApprovalRow = {
  id: string; revision: number; decision: string; note: string | null; created_at: string;
  profiles: { full_name: string } | null;
};

export type ExplainedRow = ExplainedStep<ApprovalRow>;

export function ApprovalHistory({ approvals }: { approvals: ExplainedRow[] }) {
  if (approvals.length === 0) return null;
  return (
    <details className="mt-4 rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer p-4 font-semibold">Approval history ({approvals.length})</summary>
      {/* The id is on the list, not the box, so a link to it also opens the box. */}
      <ol id="approval-history" className="divide-y divide-slate-100 border-t border-slate-200 px-4 text-sm">
        {approvals.map((row) => (
          <li key={row.id} className="py-3">
            <p>
              <span className="font-medium first-letter:uppercase inline-block">{row.label}</span>{" "}
              <span className="text-slate-600">by {row.profiles?.full_name ?? "unknown"}, {formatWat(row.created_at)} (revision {row.revision})</span>
            </p>
            {row.changes && <p className="text-slate-600">{row.changes}</p>}
            {row.note && <p className="mt-1 whitespace-pre-line">{row.note}</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}
