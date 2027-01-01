// scripts/seed-users.ts — creates the demo accounts. Run with: npm run seed:users
// Names, emails and passwords come from .private/demo-logins.json, which Git ignores, because a
// working login can spend the Claude budget. The file is a list of {name, role, email, password}.
// Safe to run again: it reuses existing accounts and restores the passwords in that file.
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const logins = z
  .array(z.object({
    name: z.string().min(1),
    role: z.enum(["salesperson", "approver"]),
    email: z.email(),
    password: z.string().min(16),
  }))
  .parse(JSON.parse(readFileSync(".private/demo-logins.json", "utf8")));

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Supabase settings are missing from .env.local");

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: list, error: listError } = await db.auth.admin.listUsers({ perPage: 1000 });
if (listError) throw new Error(`Could not list users (${listError.code ?? listError.name})`);

for (const login of logins) {
  const existing = list.users.find((user) => user.email === login.email);
  // email_confirm skips the confirmation email, because these addresses are fictional.
  const { data, error } = existing
    ? await db.auth.admin.updateUserById(existing.id, { password: login.password })
    : await db.auth.admin.createUser({ email: login.email, password: login.password, email_confirm: true });
  if (error) throw new Error(`Could not save ${login.email} (${error.code ?? error.name})`);

  // ignoreDuplicates: an existing profile is left alone, so this script can never change a role.
  const { error: profileError } = await db
    .from("profiles")
    .upsert({ id: data.user.id, full_name: login.name, role: login.role }, { onConflict: "id", ignoreDuplicates: true });
  if (profileError) throw new Error(`Could not save the profile for ${login.email} (code ${profileError.code})`);

  console.log(`${existing ? "Already existed" : "Created"}: ${login.name}, ${login.role}`);
}
