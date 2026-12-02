/**
 * Shown instantly while a dashboard page renders on the server. It also lets
 * Next.js partially prefetch these dynamic routes, so a click switches the
 * screen right away instead of waiting for every DB query to finish.
 */
export default function Loading() {
  return (
    <div className="animate-pulse" aria-busy="true" aria-live="polite">
      <div className="mb-6 h-7 w-48 rounded-md bg-[var(--border-tile)]" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-24 rounded-xl bg-[var(--border-tile)]/60" />
        ))}
      </div>
      <div className="mt-4 h-64 rounded-xl bg-[var(--border-tile)]/60" />
    </div>
  );
}
