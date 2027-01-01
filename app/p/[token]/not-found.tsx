// app/p/[token]/not-found.tsx — shown for a wrong link, or one switched off for changes.
// It does not say which, so a stranger learns nothing.
export default function ClientNotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <p className="font-semibold">Koya Talent</p>
      <h1 className="mt-4 text-xl font-semibold">This proposal is not available</h1>
      <p className="mt-2 text-sm text-slate-600">The link may be incomplete, or the proposal may be being updated. Please contact the person who sent it to you.</p>
    </main>
  );
}
