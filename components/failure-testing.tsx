// components/failure-testing.tsx — loads the "Test a failure" panel, or nothing when it is switched off.
import type { CurrentUser } from "@/lib/types";
import { chosenSimulation, simulationEnabled } from "@/lib/simulate";
import { FailurePicker } from "./failure-picker";

export async function FailureTesting({ user, proposalId }: { user: CurrentUser; proposalId: string | null }) {
  if (!simulationEnabled()) return null;
  return <FailurePicker role={user.role} proposalId={proposalId} chosen={await chosenSimulation({ userId: user.id, proposalId })} />;
}
