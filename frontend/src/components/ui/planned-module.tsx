/** An honest placeholder for a section that a later milestone will build. */
export function PlannedModule({
  milestone,
  summary,
  contents,
}: {
  milestone: number;
  summary: string;
  contents: string[];
}) {
  return (
    <div className="rounded-lg border border-dashed border-muted/40 px-5 py-6">
      <p className="font-semibold">
        Not built yet: planned for milestone {milestone}
      </p>
      <p className="mt-1 max-w-prose text-muted">{summary}</p>
      <ul className="mt-4 grid list-disc gap-1.5 pl-5 marker:text-accent">
        {contents.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
