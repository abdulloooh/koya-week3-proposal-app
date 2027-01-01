// lib/db.ts — creates the Supabase client. "server-only" makes the build fail if browser
// code ever imports this file, which keeps the secret key on the server.
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

// Created on first use, so a missing key gives a clear page error instead of a failed build.
export function getDb(): SupabaseClient {
  if (client) return client;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Database settings are missing");

  client = createClient(url, key, {
    // Sessions are for signed-in browser users. This server uses one fixed key instead,
    // so nothing should be stored, refreshed or read from a URL.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      // Never reuse a cached reply, and give up after 10 seconds instead of hanging.
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          cache: "no-store",
          signal: init?.signal ?? AbortSignal.timeout(10_000),
        }),
    },
  });
  return client;
}

// Every database call returns this, so callers must handle the failure case.
export type DbResult<T> = { ok: true; data: T } | { ok: false; error: string };

// Runs a query and turns both returned and thrown errors into one simple result.
export async function runDb<T>(
  label: string,
  query: (db: SupabaseClient) => PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }>,
): Promise<DbResult<T>> {
  try {
    const { data, error } = await query(getDb());
    if (error) {
      // Log only the code: Postgres messages can contain the row's client data.
      console.error(`[db] ${label} failed (code ${error.code || "none"})`);
      return { ok: false, error: `Database error during ${label} (code ${error.code || "none"})` };
    }
    return { ok: true, data: data as T };
  } catch (error) {
    console.error(`[db] ${label} failed (${error instanceof Error ? error.name : "unknown"})`);
    return { ok: false, error: `The database could not be reached during ${label}` };
  }
}
