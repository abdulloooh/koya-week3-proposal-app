// lib/time.ts — shows a stored UTC time in Lagos time with a clear "WAT" label.

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatWat(value: string): string {
  return `${formatter.format(new Date(value))} WAT`;
}

// Shows a plain calendar date such as 2026-12-30. It has no time, so no time zone can shift it.
export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${value}T00:00:00Z`));
}
