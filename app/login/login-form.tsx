// app/login/login-form.tsx — the form itself. It runs in the browser so it can show errors
// without losing what was typed.
"use client";

import { useState, type FormEvent } from "react";

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json();
      if (result.ok) {
        // A full page load makes sure every page sees the new login.
        window.location.assign(next);
        return;
      }
      setError(result.message);
    } catch {
      setError("The app could not be reached. Check your connection and try again.");
    }
    setBusy(false);
  }

  const inputStyle = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2";

  return (
    <form onSubmit={signIn} className="mt-6 space-y-4 rounded-lg border border-slate-200 bg-white p-6">
      <label className="block text-sm font-medium">
        Email
        <input type="email" required autoComplete="username" className={inputStyle}
          value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label className="block text-sm font-medium">
        Password
        <input type="password" required autoComplete="current-password" className={inputStyle}
          value={password} onChange={(event) => setPassword(event.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy}
        className="w-full rounded-md bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-60">
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
