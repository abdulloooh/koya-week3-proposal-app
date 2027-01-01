// app/activity/page.tsx — everything that happened across all proposals, including failures where no
// proposal was created. Internal only.
import Link from "next/link";
import { EventList, type ActivityEvent } from "@/components/activity-log";
import { AppHeader } from "@/components/app-header";
import { requirePageUser } from "@/lib/auth";
import { runDb } from "@/lib/db";

const LIMIT = 200;
const FILTERS = [
  { key: "", label: "All" },
  { key: "failure", label: "Failures" }, // something broke
  { key: "blocked", label: "Refused" }, // a rule stopped it, which is the app working as intended
];

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  const user = await requirePageUser("/activity");
  const show = (await searchParams).show;
  const active = FILTERS.find((filter) => filter.key === show) ?? FILTERS[0];
  const result = await runDb<ActivityEvent[]>("loading all activity", (db) => {
    const query = db.from("events")
      .select("id, step, status, message, error_message, actor_name, actor_role, created_at, proposal_id, proposals(company_name:intake->>company_name)")
      .order("seq", { ascending: false }).limit(LIMIT);
    return (active.key ? query.eq("status", active.key) : query).returns<ActivityEvent[]>();
  });

  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-2xl font-semibold">Activity</h1>
        <p className="mt-1 text-sm text-slate-600">What happened on every proposal, newest first. Showing up to the latest {LIMIT}.</p>
        <nav aria-label="Filter" className="mt-4 flex gap-2 text-sm">
          {FILTERS.map((filter) => (
            <Link key={filter.key} href={filter.key ? `/activity?show=${filter.key}` : "/activity"} aria-current={filter === active ? "page" : undefined}
              className={`rounded-md border px-3 py-1 ${filter === active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}>
              {filter.label}
            </Link>
          ))}
        </nav>
        <div className="mt-4 rounded-lg border border-slate-200 bg-white">
          {!result.ok ? <p role="alert" className="p-6 text-sm text-red-800">The activity could not be loaded, so this does not mean it is empty. Refresh to try again.</p>
            : result.data.length === 0 ? <p className="p-10 text-center text-sm">Nothing to show here.</p>
            : <EventList events={result.data} />}
        </div>
      </main>
    </>
  );
}
