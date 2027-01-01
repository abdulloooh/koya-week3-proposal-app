// app/login/page.tsx — sign-in page. It never shows demo logins: each one can spend the Claude budget.
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { safeNext } from "@/lib/safe-next";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = safeNext(params.next);
  // Already signed in: go straight to the app. Skipped during an outage, as it would only wait again.
  if (params.problem !== "unavailable" && (await getCurrentUser()).status === "ok") redirect(next);

  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-semibold">Koya Talent Proposals</h1>
      <p className="mt-1 text-sm text-slate-600">Sign in to continue</p>
      {params.problem === "no_role" && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">
          Your account has no role in this app. Ask an administrator for access.
        </p>
      )}
      {params.problem === "unavailable" && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-800">
          The sign-in service is not answering right now. Your password is not the problem. Wait a few minutes, then{" "}
          {/* A full page load checks the login again. If it works, the person goes straight in. */}
          <a href={next} className="font-medium underline">try again</a>.
        </p>
      )}
      <LoginForm next={next} />
      <p className="mt-4 text-sm text-slate-600">
        Reviewing this project? The login details are in the project submission.
      </p>
    </main>
  );
}
