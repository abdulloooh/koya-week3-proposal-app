// components/activity-log.tsx — who did what and when, newest first. Used on each proposal and on
// the Activity page.
import Link from "next/link";
import { formatWat } from "@/lib/time";
import type { EventStatus } from "@/lib/types";

export type ActivityEvent = {
  id: string; step: string; status: EventStatus; message: string; error_message: string | null;
  actor_name: string | null; actor_role: string | null; created_at: string;
  // Only on the Activity page, where events from different proposals are mixed.
  proposal_id?: string | null; proposals?: { company_name: string } | null;
};

const STYLES: Record<EventStatus, { label: string; className: string }> = {
  success: { label: "Done", className: "bg-emerald-100 text-emerald-800" },
  failure: { label: "Failed", className: "bg-red-100 text-red-800" },
  blocked: { label: "Refused", className: "bg-amber-100 text-amber-800" },
};

// "send_email" becomes "Send email".
const stepName = (step: string) => (step.charAt(0).toUpperCase() + step.slice(1).replaceAll("_", " ")).replace(/\bpdf\b/i, "PDF");

export function EventList({ events }: { events: ActivityEvent[] }) {
  return (
    <ol className="divide-y divide-slate-100 px-4 text-sm">
      {events.map((event) => (
        <li key={event.id} className="py-3">
          <p className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[event.status].className}`}>{STYLES[event.status].label}</span>
            <span className="font-medium">{stepName(event.step)}</span>
            {event.proposal_id && event.proposals && <Link href={`/proposals/${event.proposal_id}`} className="underline">{event.proposals.company_name}</Link>}
            <span className="text-slate-600">
              {event.actor_name ? `${event.actor_name} (${event.actor_role})` : "Not signed in"}, {formatWat(event.created_at)}
            </span>
          </p>
          <p className="mt-1 break-words">{event.message}</p>
          {event.error_message && <p className="break-words text-xs text-slate-500">Technical reason: {event.error_message}</p>}
        </li>
      ))}
    </ol>
  );
}

export function ActivityLog({ events }: { events: ActivityEvent[] | null }) {
  return (
    <details className="mt-4 rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer p-4 font-semibold">Activity {events && `(${events.length})`}</summary>
      <div className="border-t border-slate-200">
        {events === null
          ? <p role="alert" className="p-4 text-sm text-red-800">The activity log could not be loaded. Refresh to try again.</p>
          : <EventList events={events} />}
      </div>
    </details>
  );
}
