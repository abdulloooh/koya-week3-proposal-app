// lib/safe-next.ts — decides where to go after login.
// The address comes from the URL, so anyone could put another website in it. Only paths inside
// this app are accepted; anything else falls back to the home page.
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  try {
    const base = "http://app.invalid";
    const url = new URL(value, base);
    return url.origin === base ? url.pathname + url.search : "/";
  } catch {
    return "/";
  }
}
