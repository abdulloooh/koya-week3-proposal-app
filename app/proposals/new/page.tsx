// app/proposals/new/page.tsx — page holding the intake form. Salespeople only.
import { AppHeader } from "@/components/app-header";
import { NoPermission } from "@/components/no-permission";
import { requirePageUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { IntakeForm } from "./intake-form";

export default async function NewProposalPage() {
  const user = await requirePageUser("/proposals/new");
  if (user.role !== "salesperson") {
    await logEvent({ actorId: user.id, step: "open_new_proposal", status: "blocked", message: "Opened a page that needs the salesperson role", errorMessage: "no_permission" });
    return <NoPermission user={user} needs="salesperson" />;
  }
  return (
    <>
      <AppHeader user={user} />
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold">New proposal</h1>
        <p className="mt-1 text-sm text-slate-600">
          Only the three marked fields are required. Anything left blank is marked as missing, never guessed.
        </p>
        <IntakeForm salespersonName={user.full_name} />
      </main>
    </>
  );
}
