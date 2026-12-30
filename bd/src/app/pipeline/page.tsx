import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Searchable } from "@/components/searchable";
import { NextStep, Page } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { describe } from "@/features/companies/company-table";
import { isDue, MAX_TRIES } from "@/features/outreach/plan";
import { type Prospect, readPipeline } from "@/features/pipeline/read";
import {
  isStep,
  nextActionOf,
  STEP_KEYS,
  STEPS,
} from "@/features/pipeline/steps";

export const metadata: Metadata = { title: "Pipeline" };

/** Every prospect in one place: one status, one person, one next step. */
export default async function PipelinePage({
  searchParams,
}: PageProps<"/pipeline">) {
  await connection();
  const query = await searchParams;
  const saved = await store();
  const now = today();
  const all = await readPipeline(saved);
  const members = await saved.members();
  const nameOf = new Map(members.map(({ id, name }) => [id, name]));
  const isMine = query.who === "me";
  const prospects = isMine
    ? all.filter(({ ownerId }) => ownerId === saved.userId)
    : all;
  const count = (step: string) =>
    prospects.filter((prospect) => prospect.step === step).length;
  const step = isStep(query.step)
    ? query.step
    : // Without a choice: where somebody waits for us.
      ((["talking", "meeting", "contacted", "draft", "ready"] as const).find(
        count,
      ) ?? "ready");
  const due = (prospect: Prospect) => isDue(prospect.pipeline, now);
  const shown = prospects
    .filter((prospect) => prospect.step === step)
    .toSorted(
      (a, b) =>
        (a.pipeline?.followUp ?? "9").localeCompare(
          b.pipeline?.followUp ?? "9",
        ) || (b.score ?? -1) - (a.score ?? -1),
    );
  const link = (to: string, who = isMine) =>
    `/pipeline?step=${to}${who ? "&who=me" : ""}`;
  return (
    <Page
      title="Pipeline"
      intro={`${prospects.filter(due).length} to go back to today.`}
      action={
        members.length > 1 && (
          <nav aria-label="Whose prospects" className="flex gap-4">
            {[false, true].map((who) => (
              <Link
                key={String(who)}
                href={link(step, who)}
                aria-current={who === isMine ? "page" : undefined}
                className={`flex min-h-10 items-center ${who === isMine ? "font-semibold" : "text-muted underline underline-offset-4"}`}
              >
                {who ? "Mine" : "Everybody’s"}
              </Link>
            ))}
          </nav>
        )
      }
    >
      <nav aria-label="Status" className="mb-6">
        <ol className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
          {STEP_KEYS.map((key) => (
            <li key={key}>
              <Link
                href={link(key)}
                aria-current={key === step ? "page" : undefined}
                className={`block h-full px-4 py-2.5 -outline-offset-2 ${key === step ? "bg-accent-soft shadow-[inset_0_-3px_0_var(--color-accent)]" : "bg-surface hover:bg-subtle"}`}
              >
                <strong className="block text-xl font-semibold tabular-nums">
                  {count(key).toLocaleString("en-CA")}
                </strong>
                {STEPS[key].label}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
      <h2 className="mb-3 text-lg font-semibold">
        {STEPS[step].label}{" "}
        <span className="text-sm font-normal text-muted">
          {STEPS[step].note}
        </span>
      </h2>
      {shown.length ? (
        <Searchable
          key={step + isMine}
          label="Search name, town or person"
          rows={shown.map((prospect) => {
            const { company, lead, pipeline, ownerId, refusesEmail } = prospect;
            const tries = pipeline?.tries ?? 0;
            const owner = ownerId && nameOf.get(ownerId);
            return {
              key: company.id,
              text: [company.name, describe(company), lead?.name, owner].join(
                " ",
              ),
              row: (
                <div className="grid gap-x-5 gap-y-1 px-4 py-3 md:grid-cols-3">
                  <div className="min-w-0">
                    <Link
                      href={`/companies/${company.id}`}
                      className="break-words font-medium hover:underline"
                    >
                      {company.name}
                    </Link>
                    <p className="text-muted">{describe(company)}</p>
                  </div>
                  <div className="min-w-0 break-words">
                    <p>{lead?.name ?? "Nobody named yet"}</p>
                    <p className="text-muted">
                      {lead?.title ?? lead?.phone ?? company.phone}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p>
                      {nextActionOf(step, pipeline)}
                      {pipeline?.followUp && step !== "closed" && (
                        <span
                          className={`tabular-nums ${due(prospect) ? "font-medium text-negative" : "text-muted"}`}
                        >
                          {due(prospect) && pipeline.followUp < now
                            ? `, due since ${pipeline.followUp}`
                            : pipeline.followUp === now
                              ? ", today"
                              : `, ${pipeline.followUp}`}
                        </span>
                      )}
                    </p>
                    <p className="text-muted">
                      {[
                        owner ??
                          (members.length > 1 ? "Nobody assigned" : null),
                        tries > 0 && `${tries} of ${MAX_TRIES} tries`,
                        refusesEmail && "refuses email",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                </div>
              ),
            };
          })}
        />
      ) : (
        <NextStep
          href={step === "contacted" || step === "talking" ? "/go" : "/"}
          action={
            step === "contacted" || step === "talking"
              ? "Reach out"
              : "Find prospects"
          }
        >
          Nobody is here right now.
        </NextStep>
      )}
    </Page>
  );
}
