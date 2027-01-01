// components/failure-testing.tsx — loads the "Test a failure" panel, or nothing when it is switched off.
import type { Role } from "@/lib/types";
import { chosenSimulation, simulationEnabled } from "@/lib/simulate";
import { FailurePicker } from "./failure-picker";

export async function FailureTesting({ role }: { role: Role }) {
  if (!simulationEnabled()) return null;
  return <FailurePicker role={role} chosen={await chosenSimulation()} />;
}
