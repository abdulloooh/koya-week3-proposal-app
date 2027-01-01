// lib/simulations.ts — the failures a reviewer can trigger on purpose: who can use each one, how the
// fault is made, and what the app should do about it. The panel shows all of this.
import type { Role } from "./types.ts";

type Info = { label: string; next: string; roles: Role[]; cause: string; result: string };

export const SIMULATIONS = {
  claude_error: {
    label: "Claude is unavailable", next: "generate or regenerate", roles: ["salesperson"],
    cause: "We replace Claude's answer with its \"overloaded\" error (HTTP 529). Claude is not called.",
    result: "Nothing is saved. A new proposal keeps your answers in the form. A section keeps its old text, with an error and Retry.",
  },
  claude_cutoff: {
    label: "Claude's reply is cut off", next: "generate or regenerate", roles: ["salesperson"],
    cause: "We replace Claude's answer with one marked as stopped early (max_tokens). Claude is not called.",
    result: "The app sees that the reply is unfinished and refuses to use it. The old text stays.",
  },
  approval_save: {
    label: "An approval step is not saved", next: "submit, approve, reject or reopen", roles: ["salesperson", "approver"],
    cause: "We skip the database save and act as if the database did not answer.",
    result: "The status does not change, a typed note is kept, and the error stays after a refresh.",
  },
  approval_email: {
    label: "The email to the approver fails", next: "submit for approval", roles: ["salesperson"],
    cause: "We contact the email service with a wrong key, so it really refuses (HTTP 401).",
    result: "The proposal still waits for approval. The salesperson is told, and the Approvals count includes it.",
  },
  decision_email: {
    label: "The email to the salesperson fails", next: "approve or reject", roles: ["approver"],
    cause: "We contact the email service with a wrong key, so it really refuses (HTTP 401).",
    result: "Your decision is still saved. You are told to let the salesperson know yourself.",
  },
  pdf: {
    label: "The PDF cannot be created", next: "send to client or download the PDF", roles: ["salesperson", "approver"],
    cause: "We raise an error at the moment the PDF is made.",
    result: "No email is sent and the proposal stays approved. Retry sending starts again safely.",
  },
  client_email: {
    label: "The client email fails", next: "send to client", roles: ["salesperson"],
    cause: "We contact the email service with a wrong key, so it really refuses (HTTP 401).",
    result: "The proposal stays approved, with the reason and Retry sending. A retry cannot send two emails.",
  },
  activity_log: {
    label: "The activity log is down", next: "send to client", roles: ["salesperson"],
    cause: "We act as if the log could not be saved just before the email.",
    result: "The email is not sent, because we could not prove it later.",
  },
} satisfies Record<string, Info>;

export type Simulation = keyof typeof SIMULATIONS;
export const isSimulation = (value: unknown): value is Simulation => typeof value === "string" && Object.hasOwn(SIMULATIONS, value);
export const canSimulate = (kind: Simulation, role: Role) => (SIMULATIONS[kind].roles as Role[]).includes(role);
