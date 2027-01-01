// lib/simulate.ts — makes one chosen step fail on purpose, so failure handling can be tested.
// ENABLE_FAILURE_SIMULATION is the master switch. It is on only while the project is reviewed; a
// real production site would leave it off, and then nothing in this file can do anything.
import "server-only";
import { cookies } from "next/headers";
import { isSimulation, type Simulation } from "./simulations";

const COOKIE = "simulate_failure";
export const simulationEnabled = () => process.env.ENABLE_FAILURE_SIMULATION === "true";

// Who is acting and on which proposal. null means a proposal that does not exist yet.
export type Target = { userId: string; proposalId: string | null };
const label = ({ userId, proposalId }: Target) => `${userId}.${proposalId ?? "new"}`;

// The cookie holds "failure.person.proposal". The caller passes the person from the checked login,
// so a copied or edited cookie, another account or another proposal never matches.
export async function chosenSimulation(target: Target): Promise<Simulation | null> {
  const value = (await cookies()).get(COOKIE)?.value ?? "";
  const kind = value.split(".")[0];
  return simulationEnabled() && isSimulation(kind) && value === `${kind}.${label(target)}` ? kind : null;
}

export async function chooseSimulation(kind: Simulation | null, target: Target) {
  const store = await cookies();
  if (!kind) return void store.delete(COOKIE);
  // It expires after 15 minutes, so a forgotten choice cannot surprise anyone later.
  store.set(COOKIE, `${kind}.${label(target)}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 900 });
}

// Returns true once if this failure was chosen here, and clears it, so the retry works normally.
export async function shouldFail(kind: Simulation, target: Target): Promise<boolean> {
  if ((await chosenSimulation(target)) !== kind) return false;
  await chooseSimulation(null, target);
  return true;
}
