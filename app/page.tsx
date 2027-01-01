// app/page.tsx — home page: every proposal with its client, company, status and last update.
import { connection } from "next/server";
import { StatusBadge } from "@/components/status-badge";
import { runDb } from "@/lib/db";
import { formatWat } from "@/lib/time";
import type { ProposalSummary } from "@/lib/types";

export default async function HomePage() {
  // Wait for a real visit, so the list is read fresh and never saved at build time.
  await connection();

  // "intake->>client_name" picks one value out of the JSON, so notes stay in the database.
  const result = await runDb<ProposalSummary[]>("loading proposals", (db) =>
    db
      .from("proposals")
      .select("id, status, updated_at, client_name:intake->>client_name, company_name:intake->>company_name")
      .order("updated_at", { ascending: false })
      .returns<ProposalSummary[]>(),
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Proposals</h1>
      <p className="mt-1 text-sm text-slate-600">Koya Talent sales team</p>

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
                    <td className="px-4 py-3 font-medium">{proposal.client_name}</td>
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
  );
}
