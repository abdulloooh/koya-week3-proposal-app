// app/error.tsx — shown when a page breaks, so people see a clear message and a way to retry.
"use client";

export default function ErrorPage() {
  return (
    <main role="alert" className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-xl font-semibold">This page could not be loaded</h1>
      <p className="mt-2 text-sm text-slate-600">
        The app could not reach its database or check your access. Nothing was changed.
      </p>
      <button onClick={() => window.location.reload()}
        className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
        Try again
      </button>
    </main>
  );
}
