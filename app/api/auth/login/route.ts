// app/api/auth/login/route.ts — checks an email and password and starts a session.
import { z } from "zod";
import { findProfile, getAuthClient } from "@/lib/auth";
import { logEvent } from "@/lib/events";

const loginSchema = z.object({
  email: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  const fail = (status: number, message: string) => Response.json({ ok: false, message }, { status });

  const input = loginSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return fail(400, "Enter your email and password.");

  const auth = await getAuthClient();
  if (!auth) return fail(503, "Sign-in is not set up yet: SUPABASE_PUBLISHABLE_KEY is missing.");

  const { data, error } = await auth.auth.signInWithPassword(input.data);
  if (error) {
    // Say plainly whether the password was wrong or the service is down.
    if (error.code === "invalid_credentials") return fail(401, "Email or password is incorrect.");
    if (error.status === 429) return fail(429, "Too many attempts. Wait a minute and try again.");
    console.error(`[auth] sign-in failed (${error.code ?? error.name})`);
    return fail(503, "Sign-in is unavailable right now. Please try again.");
  }

  // A correct password is not enough: the person also needs a role in this app.
  const lookup = await findProfile(data.user.id);
  if (lookup.status !== "ok") {
    await auth.auth.signOut({ scope: "local" });
    return lookup.status === "no_role"
      ? fail(403, "Your account has no role in this app. Ask an administrator for access.")
      : fail(503, "Your access could not be checked. Please try again.");
  }

  await logEvent({ actorId: lookup.user.id, step: "sign_in", status: "success", message: "Signed in" });
  return Response.json({ ok: true });
}
