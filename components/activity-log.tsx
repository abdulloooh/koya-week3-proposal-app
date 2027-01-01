// components/activity-log.tsx — collapsible list of who did what and when, newest first.
import { formatWat } from "@/lib/time";
import type { EventStatus } from "@/lib/types";

export type ActivityEvent = {
  id: string; step: string; status: EventStatus; message: string; error_message: string | null;
  actor_name: string | null; actor_role: string | null; created_at: string;
};

const STYLES: Record<EventStatus, string> = {
  success: "bg-emerald-100 text-emerald-800",
  failure: "bg-red-100 text-red-800",
  blocked: "bg-amber-100 text-amber-800",
};

export function ActivityLog({ events }: { events: ActivityEvent[] | null }) {
  return (
    <details className="mt-4 rounded-lg border border-slate-200 bg-white">
      <summary className="cursor-pointer p-4 font-semibold">Activity {events && `(${events.length})`}</summary>
      {events === null ? (
        <p role="alert" className="border-t border-slate-200 p-4 text-sm text-red-800">The activity log could not be loaded. Refresh to try again.</p>
      ) : (
        <ol className="divide-y divide-slate-100 border-t border-slate-200 px-4 text-sm">
          {events.map((event) => (
            <li key={event.id} className="py-3">
              <p className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[event.status]}`}>{event.status}</span>
                <span className="font-medium">{event.step.replaceAll("_", " ")}</span>
                <span className="text-slate-600">
                  {event.actor_name ? `${event.actor_name} (${event.actor_role})` : "Unknown person"}, {formatWat(event.created_at)}
                </span>
              </p>
              <p className="mt-1">{event.message}</p>
              {event.error_message && <p className="text-xs text-slate-500">Reason: {event.error_message}</p>}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
