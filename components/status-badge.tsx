// components/status-badge.tsx — small coloured label showing a proposal's status.
import type { ProposalStatus } from "@/lib/types";

const STYLES: Record<ProposalStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-slate-100 text-slate-700" },
  pending_approval: { label: "Pending approval", className: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", className: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", className: "bg-red-100 text-red-800" },
  sent: { label: "Sent", className: "bg-blue-100 text-blue-800" },
};

export function StatusBadge({ status }: { status: ProposalStatus }) {
  const { label, className } = STYLES[status];
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}
