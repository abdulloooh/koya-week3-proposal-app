// lib/app-url.ts — the public address of this app, used for links inside emails.
import "server-only";

export function getAppUrl(): string {
  const override = process.env.APP_BASE_URL?.trim();
  if (override) return override.replace(/\/+$/, "");
  // Vercel sets this to the site's main address, never to a one-off preview address.
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : "http://localhost:3000";
}
