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
