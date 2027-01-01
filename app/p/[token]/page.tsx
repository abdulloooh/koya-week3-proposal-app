// app/p/[token]/page.tsx — what the client sees: the approved proposal, read-only, with no login.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SectionText } from "@/components/section-text";
import { loadByToken } from "@/lib/public-proposal";
import { formatDate, formatWat } from "@/lib/time";
import { SECTION_KEYS, SECTION_TITLES } from "@/lib/types";

export const metadata: Metadata = {
  title: "Your proposal from Koya Talent",
  description: "A proposal prepared for you by Koya Talent.",
  robots: { index: false, follow: false }, // keep private links out of search engines
  referrer: "no-referrer", // never pass the private address on to another website
};

export default async function ClientPage({ params }: PageProps<"/p/[token]">) {
  const { token } = await params;
  const result = await loadByToken(token);
  if (!result.ok) throw new Error("Client page could not be loaded"); // error.tsx in this folder
  const proposal = result.data;
  if (!proposal) notFound();

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-semibold">Koya Talent</p>
        {/* A plain link, because the file comes from the server and is not a page. */}
        <a href={`/p/${token}/pdf`} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white print:hidden">Download PDF</a>
      </div>
      <article className="mt-5 rounded-lg border border-slate-200 bg-white p-6 sm:p-10 print:border-0 print:p-0">
        <header className="border-b border-slate-200 pb-5">
          <h1 className="text-2xl font-semibold">Proposal for {proposal.client_name}</h1>
          <p className="mt-1 text-slate-600">{proposal.company_name}</p>
          <div className="mt-3 text-sm text-slate-600">
            {proposal.salesperson_name && <p>Prepared by {proposal.salesperson_name}</p>}
            {proposal.date_of_call && <p>Date of call: {formatDate(proposal.date_of_call)}</p>}
          </div>
        </header>
        {SECTION_KEYS.map((key, index) => (
          <section key={key} className="pt-7">
            <h2 className="mb-3 text-lg font-semibold print:break-after-avoid">{index + 1}. {SECTION_TITLES[key]}</h2>
            <SectionText text={proposal.sections[key]} />
          </section>
        ))}
      </article>
      <p className="mt-4 text-sm text-slate-600">Last updated {formatWat(proposal.updated_at)}</p>
    </main>
  );
}
