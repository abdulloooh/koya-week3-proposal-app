// app/api/health/route.ts — answers one question: can the server reach the database?
// It returns only true or false, so it reveals no data, settings or error details.
import { connection } from "next/server";
import { runDb } from "@/lib/db";

export async function GET() {
  await connection(); // check on every request, never a saved answer
  const result = await runDb("health check", (db) => db.from("proposals").select("id").limit(1));
  return Response.json({ ok: result.ok }, { status: result.ok ? 200 : 503 });
}
