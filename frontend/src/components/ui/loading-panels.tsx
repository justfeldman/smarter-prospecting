/** Neutral placeholder shown while a route's data loads. */
export function LoadingPanels() {
  return (
    <div role="status" className="grid gap-5 motion-safe:animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-24 rounded-lg border border-line bg-surface" />
      <div className="h-72 rounded-lg border border-line bg-surface" />
    </div>
  );
}
