// components/approval-history.tsx — collapsible list of every approval step, newest first.
import { formatWat } from "@/lib/time";

export type ApprovalRow = {
  id: string; revision: number; decision: string; note: string | null; created_at: string;
  profiles: { full_name: string } | null;
};

export function ApprovalHistory({ approvals }: { approvals: ApprovalRow[] }) {
  if (approvals.length === 0) return null;
  return (
    <details className="mt-4 rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer p-4 font-semibold">Approval history ({approvals.length})</summary>
      <ol className="divide-y divide-slate-100 border-t border-slate-200 px-4 text-sm">
        {approvals.map((row) => (
          <li key={row.id} className="py-3">
            <p>
              <span className="font-medium capitalize">{row.decision}</span>{" "}
              <span className="text-slate-600">by {row.profiles?.full_name ?? "unknown"}, {formatWat(row.created_at)} (revision {row.revision})</span>
            </p>
            {row.note && <p className="mt-1 whitespace-pre-line">{row.note}</p>}
          </li>
        ))}
      </ol>
    </details>
  );
}
