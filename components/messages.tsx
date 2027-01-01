// components/messages.tsx — what the salesperson and approver wrote to each other, oldest first.
// Each message belongs to an approval step, so it is always clear which decision it was about.
import type { ExplainedRow } from "@/components/approval-history";
import { formatWat } from "@/lib/time";

const RECENT = 3; // older messages open on request, so a long exchange does not push the text down

function Message({ row }: { row: ExplainedRow }) {
  return (
    <li className={`border-l-4 pl-3 ${row.decision === "rejected" ? "border-red-400" : row.decision === "approved" ? "border-emerald-400" : "border-slate-300"}`}>
      <p className="text-slate-600">
        <span className="font-medium text-slate-900">{row.profiles?.full_name ?? "Unknown"}</span> {row.label === "submitted again" ? "submitted this again" : `${row.decision} this`}, {formatWat(row.created_at)}
      </p>
      {row.changes && <p className="text-slate-600">{row.changes}</p>}
      <p className="whitespace-pre-line break-words">{row.note}</p>
    </li>
  );
}

export function Messages({ approvals }: { approvals: ExplainedRow[] }) {
  const messages = approvals.filter((row) => row.note).reverse(); // they arrive newest first
  if (messages.length === 0) return null;
  const older = messages.slice(0, -RECENT);
  return (
    <section aria-label="Messages" className="mt-4 rounded-lg border border-slate-300 bg-white p-4 text-sm">
      <h2 className="font-semibold">Messages</h2>
      <p className="text-slate-600">
        Between the salesperson and the approver. The client never sees these. Steps without a message are in the{" "}
        <a href="#approval-history" className="underline">full approval history</a>.
      </p>
      {older.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer underline">Show earlier messages ({older.length})</summary>
          <ol className="mt-3 space-y-3">{older.map((row) => <Message key={row.id} row={row} />)}</ol>
        </details>
      )}
      <ol className="mt-3 space-y-3">{messages.slice(-RECENT).map((row) => <Message key={row.id} row={row} />)}</ol>
    </section>
  );
}
