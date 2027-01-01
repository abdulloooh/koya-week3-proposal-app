// app/approvals/page.tsx — proposals waiting for an approver, longest wait first.
// Each opens the full proposal page, where the decision is made next to the text and the checks.
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { requirePageUser } from "@/lib/auth";
import { runDb } from "@/lib/db";
import { formatWat } from "@/lib/time";

type Waiting = {
  id: string; client_name: string; company_name: string; updated_at: string;
  approvals: { created_at: string; profiles: { full_name: string } | null }[];
};

export default async function ApprovalsPage() {
  const user = await requirePageUser("/approvals");
  const result = await runDb<Waiting[]>("loading approvals", (db) =>
    db.from("proposals")
      .select("id, updated_at, client_name:intake->>client_name, company_name:intake->>company_name, approvals(created_at, profiles(full_name))")
      .eq("status", "pending_approval")
      // Only the latest submission of each proposal is needed.
      .eq("approvals.decision", "submitted")
      .order("seq", { referencedTable: "approvals", ascending: false })
      .limit(1, { referencedTable: "approvals" })
      .order("updated_at", { ascending: true })
      .returns<Waiting[]>(),
  );

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold">Waiting for approval</h1>
        <p className="mt-1 text-sm text-slate-600">
          {user.role === "approver" ? "Open a proposal to read it and decide." : "An approver must decide on these before they can be sent."}
        </p>
        {!result.ok ? (
          <p role="alert" className="mt-6 rounded-lg bg-red-50 p-6 text-red-800">
            The waiting list could not be loaded, so this does not mean it is empty. Refresh to try again.
          </p>
        ) : result.data.length === 0 ? (
          <p className="mt-6 rounded-lg border border-slate-200 bg-white p-10 text-center">Nothing is waiting for approval.</p>
        ) : (
          <ul className="mt-6 space-y-3">
            {result.data.map((proposal) => (
              <li key={proposal.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
                <div>
                  <p className="font-medium">{proposal.company_name}</p>
                  <p className="text-sm text-slate-600">{proposal.client_name}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    Submitted by {proposal.approvals[0]?.profiles?.full_name ?? "unknown"}. Last updated {formatWat(proposal.updated_at)}
                  </p>
                </div>
                <Link href={`/proposals/${proposal.id}`} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
                  {user.role === "approver" ? "Review" : "Open"}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
