"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { formatDateTime } from "@/lib/format";
import { findingCountLabel, isActive, RUN_STATUS_LABELS } from "@/lib/research";
import { errorMessage, researchApi } from "@/lib/research-api";
import type { ResearchRun, ResearchRunSummary } from "@/types/research";
import { FindingList } from "./finding-list";
import { RunStatusTag } from "./run-status-tag";
import { SourceProgress } from "./source-progress";

function Results({ run }: { run: ResearchRun }) {
  if (run.status === "failed") {
    return <Notice>{run.error}</Notice>;
  }
  if (isActive(run.status)) {
    return (
      <p className="rounded-lg border border-line bg-surface px-4 py-6 text-muted">
        {run.evidenceCount > 0 ? `${run.evidenceCount} sources captured. ` : ""}
        Findings appear here once every source has been read.
      </p>
    );
  }
  if (run.findings.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-surface px-4 py-6">
        <p className="font-medium">Nothing relevant found</p>
        <p className="mt-1 text-muted">
          {run.evidenceCount > 0
            ? `${run.evidenceCount} sources were read, and none reported a relevant development.`
            : "The sources that could be read had nothing about this company."}
        </p>
      </div>
    );
  }
  return <FindingList findings={run.findings} isSample={run.isSample} />;
}

export function LiveResearch({
  slug,
  isSample,
}: {
  slug: string;
  isSample: boolean;
}) {
  const [runs, setRuns] = useState<ResearchRunSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [run, setRun] = useState<ResearchRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  // Open the newest run each time the section is shown, so progress resumes.
  useEffect(() => {
    let current = true;
    researchApi.listCompanyRuns(slug).then(
      (list) => {
        if (!current) return;
        setRuns(list);
        setSelectedId(list[0]?.id ?? null);
        setError(null);
      },
      (reason) => current && setError(errorMessage(reason)),
    );
    return () => {
      current = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!selectedId) return;
    return researchApi.follow(
      selectedId,
      (next) => {
        setRun(next);
        setRuns(
          (list) =>
            list?.map((item) =>
              item.id === next.id
                ? { ...item, ...next, findingCount: next.findings.length }
                : item,
            ) ?? null,
        );
      },
      setError,
    );
  }, [selectedId]);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const started = await researchApi.start(slug);
      setRuns((list) => [
        started,
        ...(list ?? []).filter((item) => item.id !== started.id),
      ]);
      setRun(started);
      setSelectedId(started.id);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setStarting(false);
    }
  }

  const busy = starting || (runs?.some((r) => isActive(r.status)) ?? false);
  const shown = run?.id === selectedId ? run : null;
  const missing =
    shown?.sources.filter(
      ({ status }) => status === "unavailable" || status === "not_configured",
    ) ?? [];

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-muted">
          {isSample
            ? "This company is fictional, so research reads bundled sample sources and never searches the web."
            : "Reads the company website, news and web search, and SEC filings. Public sources only."}
        </p>
        <Button onClick={start} disabled={busy}>
          {busy ? "Researching" : "Research Company"}
        </Button>
      </div>

      {error && <Notice>{error}</Notice>}
      <p role="status" className="sr-only">
        {shown && `Research status: ${RUN_STATUS_LABELS[shown.status]}`}
      </p>

      {runs?.length === 0 && (
        <p className="rounded-lg border border-line bg-surface px-4 py-6">
          This company has not been researched yet.
        </p>
      )}

      {shown && (
        <div className="grid items-start gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className="grid gap-5">
            <Panel
              title="Sources"
              aside={<RunStatusTag status={shown.status} />}
            >
              {shown.sources.length > 0 ? (
                <SourceProgress sources={shown.sources} />
              ) : (
                <p className="px-4 py-4 text-muted">
                  Waiting for the research worker to pick this up.
                </p>
              )}
            </Panel>
            {runs && runs.length > 1 && (
              <Panel title="Research history">
                <ul className="divide-y divide-line">
                  {runs.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        aria-pressed={item.id === selectedId}
                        onClick={() => setSelectedId(item.id)}
                        className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left -outline-offset-2 hover:bg-page aria-pressed:bg-subtle"
                      >
                        {formatDateTime(item.createdAt)}
                        <span className="text-xs text-muted">
                          {item.status === "completed"
                            ? findingCountLabel(item.findingCount)
                            : RUN_STATUS_LABELS[item.status]}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
          <div className="grid min-w-0 gap-5">
            {shown.status === "completed" && missing.length > 0 && (
              <p className="rounded-lg bg-notice-soft px-4 py-3 text-notice">
                These results are incomplete. Not read:{" "}
                {missing.map((source) => source.label).join(", ")}.
              </p>
            )}
            <Results run={shown} />
            {shown.analyzer && (
              <p className="text-xs text-muted">
                Statements are quoted from their sources and sorted by fixed
                rules. No AI model was used.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
