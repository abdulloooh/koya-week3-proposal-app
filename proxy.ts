// proxy.ts — runs before every page and API request.
// It does two jobs: refresh the login cookie when it is about to expire (pages cannot write
// cookies themselves), and turn away visitors who are not signed in. This is the front door, not
// the only lock: each page and API route checks the user and role again.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_OPTIONS, getAuthSettings } from "@/lib/auth-cookies";

// Open without a login: the login page, the login action, and client proposal links.
function isPublic(path: string): boolean {
  return path === "/login" || path === "/api/auth/login" || path.startsWith("/p/");
}

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Client links skip login entirely, so they keep working even if the login service is down.
  if (isPublic(path)) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  let signedIn = false;

  const settings = getAuthSettings();
  if (settings) {
    const supabase = createServerClient(settings.url, settings.key, {
      cookieOptions: AUTH_COOKIE_OPTIONS,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items, headers) => {
          // Give the refreshed login to this request's page and to the browser. The extra
          // headers stop any cache from storing one person's login and serving it to another.
          items.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
        },
      },
    });
    const { data, error } = await supabase.auth.getClaims();
    signedIn = !error && Boolean(data);
  }
  if (signedIn) return response;

  // API callers get a clear error; people get the login page and return here afterwards.
  if (path.startsWith("/api/")) {
    return NextResponse.json({ ok: false, message: "Please sign in first." }, { status: 401 });
  }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", path + request.nextUrl.search);
  return NextResponse.redirect(login);
}

// Skip files that hold no data, such as scripts, styles and the icon.
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
