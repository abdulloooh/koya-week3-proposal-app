// app/api/auth/logout/route.ts — ends the session in this browser only. Several people may share a
// demo account, so one person logging out must not sign everyone else out.
import { getAuthClient } from "@/lib/auth";

export async function POST(request: Request) {
  const auth = await getAuthClient();
  await auth?.auth.signOut({ scope: "local" });
  // 303 tells the browser to load the login page normally after the button's POST.
  return Response.redirect(new URL("/login", request.url), 303);
}
