/** Instant shell while a (force-dynamic) problem renders on the server.
 *  Without this, App Router navigation shows a blank/frozen page until
 *  the full server render — including the ?variant= redirect — finishes. */
export default function PracticeLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading practice problem"
      className="mx-auto w-full min-w-0 max-w-[1200px] space-y-2 px-2 py-2 sm:px-4 lg:px-5 lg:py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="h-4 w-28 animate-pulse rounded bg-muted/60" />
        <div className="h-8 w-24 animate-pulse rounded-md bg-muted/60" />
      </div>
      <div className="space-y-0.5">
        <div className="h-3 w-40 animate-pulse rounded bg-muted/50" />
        <div className="h-6 w-64 max-w-full animate-pulse rounded bg-muted/60" />
      </div>
      <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(260px,35%)_minmax(0,1fr)] lg:items-start">
        <div className="hidden h-64 animate-pulse rounded-md border border-border/80 bg-muted/30 lg:block" />
        <div className="flex min-w-0 flex-col gap-3 rounded-md border border-border/80 bg-background p-3 sm:p-4">
          <div className="space-y-2">
            <div className="h-4 w-full animate-pulse rounded bg-muted/50" />
            <div className="h-4 w-3/4 animate-pulse rounded bg-muted/50" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-muted/50" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="space-y-2 rounded-[10px] border border-border/60 px-2.5 py-2">
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-muted/50" />
                <div className="h-10 animate-pulse rounded-lg bg-muted/40" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-muted/50" />
              </div>
            ))}
          </div>
          <div className="h-10 w-32 animate-pulse rounded-lg bg-muted/60" />
        </div>
      </div>
    </main>
  );
}
