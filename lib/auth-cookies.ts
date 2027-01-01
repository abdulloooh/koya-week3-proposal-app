// lib/auth-cookies.ts — settings and the login check shared by the two places that read the cookie.
import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";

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

export type LoginCheck = { state: "signed_in"; userId: string } | { state: "signed_out" } | { state: "unavailable" };

// Checks the login's signature, so an edited cookie is rejected. If Supabase is down, its library
// keeps retrying for about 30 seconds while the person stares at a blank page, so stop after 8.
export async function checkLogin(supabase: SupabaseClient): Promise<LoginCheck> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), 8_000); });
  const result = await Promise.race([supabase.auth.getClaims(), tooSlow]).finally(() => clearTimeout(timer));
  if (result === "timeout" || isAuthRetryableFetchError(result.error)) return { state: "unavailable" };
  return result.error || !result.data ? { state: "signed_out" } : { state: "signed_in", userId: result.data.claims.sub };
}
