// app/p/[token]/error.tsx — shown to a client if the proposal cannot be loaded right now.
"use client";

export default function ClientError() {
  return (
    <main role="alert" className="mx-auto max-w-md px-4 py-16">
      <p className="font-semibold">Koya Talent</p>
      <h1 className="mt-4 text-xl font-semibold">Your proposal could not be opened right now</h1>
      <p className="mt-2 text-sm text-slate-600">Your link is fine. Please try again in a few minutes.</p>
      <button onClick={() => window.location.reload()} className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">Try again</button>
    </main>
  );
}
