// app/activity/page.tsx — everything that happened across all proposals, including failures where no
// proposal was created. Internal only.
import Link from "next/link";
import { z } from "zod";
import { EventList, type ActivityEvent } from "@/components/activity-log";
import { AppHeader } from "@/components/app-header";
import { ProposalFilter } from "@/components/proposal-filter";
import { requirePageUser } from "@/lib/auth";
import { runDb } from "@/lib/db";
import { formatWat } from "@/lib/time";

const LIMIT = 200;
const FILTERS = [
  { key: "", label: "All" }, // everything except sign-ins, which would bury the real work
  { key: "failure", label: "Failures" }, // something broke
  { key: "blocked", label: "Refused" }, // a rule stopped it, which is the app working as intended
  { key: "sign_in", label: "Sign-ins" },
];

type Option = { id: string; created_at: string; client_name: string; company_name: string };

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  const user = await requirePageUser("/activity");
  const { show, proposal } = await searchParams;
  const chosen = z.uuid().safeParse(proposal).data ?? "";
  const active = FILTERS.find((filter) => filter.key === show) ?? FILTERS[0];
  // Signing in belongs to a person, not to a proposal, so that filter ignores the chosen proposal.
  const signIns = active.key === "sign_in";
  const [result, proposals] = await Promise.all([runDb<ActivityEvent[]>("loading all activity", (db) => {
    let query = db.from("events")
      .select("id, step, status, message, error_message, actor_name, actor_role, created_at, proposal_id, proposals(company_name:intake->>company_name)")
      .order("seq", { ascending: false }).limit(LIMIT);
    if (signIns) query = query.eq("step", "sign_in");
    else {
      // A failed or refused sign-in is a real problem, so only successful ones are hidden.
      query = active.key ? query.eq("status", active.key) : query.or("step.neq.sign_in,status.neq.success");
      if (chosen) query = query.eq("proposal_id", chosen);
    }
    return query.returns<ActivityEvent[]>();
  }), runDb<Option[]>("loading the proposal names", (db) =>
    db.from("proposals").select("id, created_at, client_name:intake->>client_name, company_name:intake->>company_name")
      .order("created_at", { ascending: false }).limit(200).returns<Option[]>())]);
  // Keeps the chosen proposal when switching between All, Failures and Refused.
  const address = (key: string) => {
    const query = new URLSearchParams({ ...(key && { show: key }), ...(chosen && key !== "sign_in" && { proposal: chosen }) }).toString();
    return query ? `/activity?${query}` : "/activity";
  };

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold">Activity</h1>
        <p className="mt-1 text-sm text-slate-600">What happened on every proposal, newest first. Showing up to the latest {LIMIT}.</p>
        <nav aria-label="Filter" className="mt-4 flex flex-wrap gap-2 text-sm">
          {FILTERS.map((filter) => (
            <Link key={filter.key} href={address(filter.key)} aria-current={filter === active ? "page" : undefined}
              className={`rounded-md border px-3 py-1 ${filter === active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}>
              {filter.label}
            </Link>
          ))}
        </nav>
        {!signIns && proposals.ok && (
          <div className="mt-3">
            {/* The date tells apart two proposals for the same client. */}
            <ProposalFilter show={active.key} chosen={chosen} options={proposals.data.map((row) => ({
              id: row.id, label: `${row.company_name}, ${row.client_name} (${formatWat(row.created_at)})`,
            }))} />
          </div>
        )}
        <div className="mt-4 rounded-lg border border-slate-200 bg-white">
          {!result.ok ? <p role="alert" className="p-6 text-sm text-red-800">The activity could not be loaded, so this does not mean it is empty. Refresh to try again.</p>
            : result.data.length === 0 ? <p className="p-10 text-center text-sm">Nothing to show here.</p>
            : <EventList events={result.data} />}
        </div>
      </main>
    </>
  );
}
