// lib/simulations.ts — the failures a reviewer can trigger on purpose, and who can trigger each one.
import type { Role } from "./types.ts";

export const SIMULATIONS = {
  claude_error: { label: "Claude is unavailable", next: "generate or regenerate", roles: ["salesperson"] },
  claude_cutoff: { label: "Claude's reply is cut off", next: "generate or regenerate", roles: ["salesperson"] },
  approval_save: { label: "An approval step is not saved", next: "submit, approve, reject or reopen", roles: ["salesperson", "approver"] },
  approval_email: { label: "The email to the approver fails", next: "submit for approval", roles: ["salesperson"] },
  pdf: { label: "The PDF cannot be created", next: "send to client or download the PDF", roles: ["salesperson", "approver"] },
  client_email: { label: "The client email fails", next: "send to client", roles: ["salesperson"] },
  activity_log: { label: "The activity log is down", next: "send to client", roles: ["salesperson"] },
} satisfies Record<string, { label: string; next: string; roles: Role[] }>;

export type Simulation = keyof typeof SIMULATIONS;
export const isSimulation = (value: unknown): value is Simulation => typeof value === "string" && Object.hasOwn(SIMULATIONS, value);
export const canSimulate = (kind: Simulation, role: Role) => (SIMULATIONS[kind].roles as Role[]).includes(role);
