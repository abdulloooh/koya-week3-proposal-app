// app/api/simulate/route.ts — chooses or cancels a failure to test. Refused unless the server allows it.
import { requireApiUser } from "@/lib/auth";
import { chooseSimulation, simulationEnabled } from "@/lib/simulate";
import { canSimulate, isSimulation } from "@/lib/simulations";

export async function POST(request: Request) {
  const reply = (status: number, message: string) => Response.json({ ok: false, message }, { status });
  const { user, denied } = await requireApiUser();
  if (denied) return denied;
  if (!simulationEnabled()) return reply(404, "Failure testing is switched off.");
  const kind = (await request.json().catch(() => null))?.kind ?? null;
  if (kind !== null && !(isSimulation(kind) && canSimulate(kind, user.role))) return reply(400, "This failure can't be tested with your role.");
  await chooseSimulation(kind);
  return Response.json({ ok: true });
}
