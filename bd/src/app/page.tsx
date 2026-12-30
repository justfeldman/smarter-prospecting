import Link from "next/link";
import { connection } from "next/server";
import { Page } from "@/components/ui";
import { store } from "@/data/store";
import { Workspace } from "@/features/find/workspace";
import { readPipeline } from "@/features/pipeline/read";
import type { Step } from "@/features/pipeline/steps";

const FIGURES: [Step, string][] = [
  ["ready", "Ready to contact"],
  ["talking", "In conversation"],
  ["meeting", "Meetings booked"],
  ["won", "Clients"],
];

/** The first page: whom to contact next. */
export default async function FindPage() {
  await connection();
  const saved = await store();
  const fits = await saved.fits();
  const prospects = await readPipeline(saved, fits);
  const queued = Object.values(fits).filter(
    ({ status }) => status === "queued",
  ).length;
  return (
    <Page section="find" title="Find your next prospects">
      <ul className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
        {FIGURES.map(([step, label]) => (
          <li key={step}>
            <Link
              href={`/pipeline?step=${step}`}
              className="block h-full bg-surface px-4 py-3 -outline-offset-2 hover:bg-subtle"
            >
              <strong className="block text-2xl font-semibold tabular-nums">
                {prospects
                  .filter((prospect) => prospect.step === step)
                  .length.toLocaleString("en-CA")}
              </strong>
              <span className="text-muted">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Workspace queued={queued} />
    </Page>
  );
}
