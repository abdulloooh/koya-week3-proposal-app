// lib/simulate.ts — makes one chosen step fail on purpose, so failure handling can be tested.
// ENABLE_FAILURE_SIMULATION is the master switch. It is on only while the project is reviewed; a
// real production site would leave it off, and then nothing in this file can do anything.
import "server-only";
import { cookies } from "next/headers";
import { isSimulation, type Simulation } from "./simulations";

const COOKIE = "simulate_failure";
export const simulationEnabled = () => process.env.ENABLE_FAILURE_SIMULATION === "true";

// The choice lives in this person's browser cookie, so it cannot affect anyone else's work.
export async function chosenSimulation(): Promise<Simulation | null> {
  const value = (await cookies()).get(COOKIE)?.value;
  return simulationEnabled() && isSimulation(value) ? value : null;
}

export async function chooseSimulation(kind: Simulation | null) {
  const store = await cookies();
  if (!kind) return void store.delete(COOKIE);
  // It expires after 15 minutes, so a forgotten choice cannot surprise anyone later.
  store.set(COOKIE, kind, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 900 });
}

// Returns true once if this failure was chosen, and clears it, so the retry works normally.
export async function shouldFail(kind: Simulation): Promise<boolean> {
  if ((await chosenSimulation()) !== kind) return false;
  await chooseSimulation(null);
  return true;
}
