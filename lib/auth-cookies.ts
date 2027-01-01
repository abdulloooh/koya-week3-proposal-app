// lib/auth-cookies.ts — settings shared by the two places that read the login cookie.
// Supabase keeps the login session in a cookie. httpOnly means scripts on a page cannot read
// it, which limits the damage if a page were ever tricked into running someone else's code.
// Supabase's default is false because most apps use its browser client; we never do.
export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production", // HTTPS only, except on localhost
  sameSite: "lax", // other websites cannot use the cookie to submit actions
  path: "/",
} as const;

// The publishable key only lets the server ask "is this login valid?". It has no table access.
export function getAuthSettings(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}
