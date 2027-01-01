// components/no-permission.tsx — shown when someone opens a page their role does not allow.
import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import type { CurrentUser, Role } from "@/lib/types";

export function NoPermission({ user, needs }: { user: CurrentUser; needs: Role }) {
  return (
    <>
      <AppHeader user={user} />
      <main role="alert" className="mx-auto max-w-4xl px-4 py-10">
        <h1 className="text-xl font-semibold">You don&apos;t have permission</h1>
        <p className="mt-2 text-sm text-slate-600">This page needs the {needs} role. You are signed in as {user.role}.</p>
        <Link href="/" className="mt-4 inline-block text-sm font-medium underline">Back to proposals</Link>
      </main>
    </>
  );
}
