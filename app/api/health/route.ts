// app/api/health/route.ts — answers one question: can the server reach the database?
// It returns only true or false, so it reveals no data, settings or error details.
import { requireApiUser } from "@/lib/auth";
import { runDb } from "@/lib/db";

export async function GET() {
  const { denied } = await requireApiUser(); // reading the login also keeps the answer uncached
  if (denied) return denied;
  const result = await runDb("health check", (db) => db.from("proposals").select("id").limit(1));
  return Response.json({ ok: result.ok }, { status: result.ok ? 200 : 503 });
}
