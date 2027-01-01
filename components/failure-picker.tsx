// components/failure-picker.tsx — lets a reviewer make the next matching step fail, once.
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { canSimulate, SIMULATIONS, type Simulation } from "@/lib/simulations";
import type { Role } from "@/lib/types";

export function FailurePicker({ role, proposalId, chosen }: { role: Role; proposalId: string | null; chosen: Simulation | null }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const choices = (Object.keys(SIMULATIONS) as Simulation[]).filter((kind) => canSimulate(kind, role));

  async function choose(kind: Simulation | null) {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/simulate", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, proposalId }),
      });
      const result = await response.json();
      if (!result.ok) setError(result.message);
      router.refresh();
    } catch {
      setError("The connection was lost. Please try again.");
    }
    setBusy(false);
  }

  return (
    <details className="mt-4 rounded-lg border border-dashed border-slate-400 bg-white text-sm">
      <summary className="cursor-pointer p-4 font-semibold">
        Test a failure (for reviewers){chosen && <span className="font-normal text-amber-800">: on, &quot;{SIMULATIONS[chosen].label}&quot;</span>}
      </summary>
      <div className="border-t border-slate-200 p-4">
        <p className="text-slate-600">
          Pick one. Only your next matching step on this page&apos;s proposal fails, then it switches itself off and a retry works. It costs nothing and is marked
          &quot;Simulated&quot; in the activity log. A real production site would have this switched off.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {choices.map((kind) => (
            <button key={kind} type="button" disabled={busy} aria-pressed={chosen === kind} onClick={() => choose(chosen === kind ? null : kind)}
              className={`rounded-md border px-3 py-2 text-left disabled:opacity-60 ${chosen === kind ? "border-amber-500 bg-amber-50" : "border-slate-300 hover:border-slate-500"}`}>
              <span className="font-medium">{SIMULATIONS[kind].label}</span>
              <span className="block text-slate-600">{chosen === kind ? "On. Click again to cancel. " : ""}Next: {SIMULATIONS[kind].next}</span>
            </button>
          ))}
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer font-medium underline">How each failure is made, and what should happen</summary>
          <p className="mt-2 text-slate-600">Only the fault itself is fake. Everything the app does next is real: the checks, the saved error, the log, the alert email and the retry.</p>
          <dl className="mt-2 divide-y divide-slate-100">
            {choices.map((kind) => (
              <div key={kind} className="py-2">
                <dt className="font-medium">{SIMULATIONS[kind].label}</dt>
                <dd><span className="text-slate-600">How:</span> {SIMULATIONS[kind].cause}</dd>
                <dd><span className="text-slate-600">Expect:</span> {SIMULATIONS[kind].result}</dd>
              </div>
            ))}
          </dl>
        </details>
        {error && <p role="alert" className="mt-3 text-red-700">{error}</p>}
      </div>
    </details>
  );
}
