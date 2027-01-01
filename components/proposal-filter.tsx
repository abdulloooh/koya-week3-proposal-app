// components/proposal-filter.tsx — picks one proposal on the Activity page.
"use client";

import { useRouter } from "next/navigation";

export function ProposalFilter({ show, chosen, options }: { show: string; chosen: string; options: { id: string; label: string }[] }) {
  const router = useRouter();
  return (
    <label className="text-sm">
      <span className="mr-2 text-slate-600">Proposal</span>
      <select value={chosen} className="max-w-full rounded-md border border-slate-300 bg-white px-2 py-1"
        // The choice lives in the address, so a refresh or a shared link keeps it.
        onChange={(event) => router.push(`/activity?${new URLSearchParams({ ...(show && { show }), ...(event.target.value && { proposal: event.target.value }) })}`)}>
        <option value="">All proposals</option>
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>
  );
}
