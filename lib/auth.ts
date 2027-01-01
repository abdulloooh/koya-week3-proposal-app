// lib/auth.ts — answers "who is signed in, and what may they do?" on the server.
// The login cookie proves identity. The role always comes fresh from the profiles table, so
// removing someone's access works on their next click instead of when their login expires.
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AUTH_COOKIE_OPTIONS, getAuthSettings } from "./auth-cookies";
import { runDb } from "./db";
import { logEvent } from "./events";
import type { CurrentUser, Role } from "./types";

// Supabase login client for this one request. Used only for signing in, out and checking who it is.
export async function getAuthClient() {
  // Read cookies FIRST. This tells Next the page depends on the visitor. If a missing setting
  // returned before this line, Next could save one fixed copy of the page for everybody.
  const cookieStore = await cookies();
  const settings = getAuthSettings();
  if (!settings) return null;
  return createServerClient(settings.url, settings.key, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Pages are not allowed to write cookies. That is fine: proxy.ts already refreshed them.
        }
      },
    },
  });
}

export type UserLookup =
  | { status: "ok"; user: CurrentUser }
  | { status: "signed_out" }
  | { status: "no_role" } // valid login, but nobody gave this person access
  | { status: "error" }; // the database could not answer

// Finds the profile for a verified user ID.
export async function findProfile(userId: string): Promise<UserLookup> {
  const result = await runDb<CurrentUser[]>("checking access", (db) =>
    db.from("profiles").select("id, full_name, role").eq("id", userId).returns<CurrentUser[]>(),
  );
  if (!result.ok) return { status: "error" };
  return result.data[0] ? { status: "ok", user: result.data[0] } : { status: "no_role" };
}

export async function getCurrentUser(): Promise<UserLookup> {
  const auth = await getAuthClient();
  if (!auth) return { status: "signed_out" };
  // getClaims checks the login's signature, so an edited cookie is rejected.
  const { data, error } = await auth.auth.getClaims();
  if (error || !data) return { status: "signed_out" };
  return findProfile(data.claims.sub);
}

// For pages: returns the user, or sends the visitor to the login page.
export async function requirePageUser(path: string): Promise<CurrentUser> {
  const lookup = await getCurrentUser();
  if (lookup.status === "ok") return lookup.user;
  if (lookup.status === "error") throw new Error("Access check failed"); // shows app/error.tsx
  if (lookup.status === "no_role") redirect("/login?problem=no_role");
  redirect(`/login?next=${encodeURIComponent(path)}`);
}

// For API routes: returns the user, or the error response to send back. Wrong-role attempts are
// logged with the person's name. The database functions check the role again as a second layer.
export async function requireApiUser(
  options: { role?: Role; step?: string; proposalId?: string } = {},
): Promise<{ user: CurrentUser; denied: null } | { user: null; denied: Response }> {
  const deny = (status: number, message: string) =>
    ({ user: null, denied: Response.json({ ok: false, message }, { status }) }) as const;

  const lookup = await getCurrentUser();
  if (lookup.status === "signed_out") return deny(401, "Please sign in first.");
  if (lookup.status === "error") return deny(503, "Your access could not be checked. Please try again.");
  if (lookup.status === "no_role") return deny(403, "Your account has no role in this app.");

  const { user } = lookup;
  if (options.role && user.role !== options.role) {
    const message = `You don't have permission to do this. It needs the ${options.role} role.`;
    await logEvent({
      proposalId: options.proposalId,
      actorId: user.id,
      step: options.step ?? "access",
      status: "blocked",
      message,
      errorMessage: "no_permission",
    });
    return deny(403, message);
  }
  return { user, denied: null };
}
