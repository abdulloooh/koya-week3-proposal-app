// app/api/simulate/route.ts — chooses or cancels a failure to test. Refused unless the server allows it.
import { z } from "zod";
import { requireApiUser } from "@/lib/auth";
import { chooseSimulation, simulationEnabled } from "@/lib/simulate";
import { canSimulate, isSimulation } from "@/lib/simulations";

export async function POST(request: Request) {
  const reply = (status: number, message: string) => Response.json({ ok: false, message }, { status });
  const { user, denied } = await requireApiUser();
  if (denied) return denied;
  if (!simulationEnabled()) return reply(404, "Failure testing is switched off.");
  const input = z.object({ kind: z.string().nullable(), proposalId: z.uuid().nullable() }).safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400, "Unknown failure.");
  const { kind, proposalId } = input.data;
  if (kind !== null && !(isSimulation(kind) && canSimulate(kind, user.role))) return reply(400, "This failure can't be tested with your role.");
  await chooseSimulation(kind, { userId: user.id, proposalId });
  return Response.json({ ok: true });
}
