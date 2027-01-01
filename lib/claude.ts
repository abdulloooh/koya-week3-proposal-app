// lib/claude.ts — the only file that talks to Claude. Generation is added in the next step.
import "server-only";

// Verified on 31 Dec 2026 against the official models page and this key's Models API list.
// The reasons for choosing Sonnet over Haiku are in docs/decisions.md.
export const CLAUDE_MODEL = "claude-sonnet-5-6";
