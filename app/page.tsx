// app/page.tsx — home page: every proposal with its client, company, status and last update.
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { StatusBadge } from "@/components/status-badge";
import { requirePageUser } from "@/lib/auth";
import { runDb } from "@/lib/db";
import { formatWat } from "@/lib/time";
import type { ProposalSummary } from "@/lib/types";

export default async function HomePage() {
  // Checking the login needs a real visit, so this page is always built fresh, never in advance.
  const user = await requirePageUser("/");

  // "intake->>client_name" picks one value out of the JSON, so notes stay in the database.
  const result = await runDb<ProposalSummary[]>("loading proposals", (db) =>
    db
      .from("proposals")
      .select("id, status, updated_at, client_name:intake->>client_name, company_name:intake->>company_name")
      .order("updated_at", { ascending: false })
      .returns<ProposalSummary[]>(),
  );

  const waiting = result.ok ? result.data.filter((proposal) => proposal.status === "pending_approval").length : 0;

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-4xl px-4 py-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Proposals</h1>
            <p className="mt-1 text-sm text-slate-600">Koya Talent sales team</p>
          </div>
          {user.role === "salesperson" && (
            <Link href="/proposals/new" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
              New proposal
            </Link>
          )}
        </div>

        {user.role === "approver" && waiting > 0 && (
          <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
            {waiting === 1 ? "1 proposal is" : `${waiting} proposals are`} waiting for your decision.{" "}
            <Link href="/approvals" className="font-medium underline">Review now</Link>
          </p>
        )}
        <section className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {!result.ok ? (
            <div role="alert" className="bg-red-50 p-6 text-red-800">
              <p className="font-medium">Proposals could not be loaded</p>
              <p className="mt-1 text-sm">
                The database is unavailable, so this is not an empty list. Refresh to try again.
              </p>
              <p className="mt-2 text-xs">{result.error}</p>
            </div>
          ) : result.data.length === 0 ? (
            <div className="p-10 text-center">
              <p className="font-medium">No proposals yet</p>
              <p className="mt-1 text-sm text-slate-600">New proposals will appear here.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-medium">Client</th>
                    <th className="px-4 py-3 font-medium">Company</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Last updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.data.map((proposal) => (
                    <tr key={proposal.id}>
                      <td className="px-4 py-3 font-medium">
                        <Link href={`/proposals/${proposal.id}`} className="underline">{proposal.client_name}</Link>
                      </td>
                      <td className="px-4 py-3">{proposal.company_name}</td>
                      <td className="px-4 py-3"><StatusBadge status={proposal.status} /></td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatWat(proposal.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
