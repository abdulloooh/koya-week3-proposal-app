// components/app-header.tsx — top bar on internal pages: who is signed in, their role, log out.
import Link from "next/link";
import type { CurrentUser } from "@/lib/types";

export function AppHeader({ user }: { user: CurrentUser }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 text-sm">
        <Link href="/" className="font-semibold">Koya Talent Proposals</Link>
        <div className="flex items-center gap-3">
          <span>
            {user.full_name} <span className="text-slate-500">({user.role})</span>
          </span>
          {/* A form POST, so a link preview or prefetch can never log someone out. */}
          <form action="/api/auth/logout" method="post">
            <button className="rounded-md border border-slate-300 px-3 py-1 hover:border-slate-500">Log out</button>
          </form>
        </div>
      </div>
    </header>
  );
}
