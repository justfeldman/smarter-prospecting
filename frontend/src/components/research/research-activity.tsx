"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { formatDateTime } from "@/lib/format";
import { findingCountLabel, isActive } from "@/lib/research";
import { errorMessage, researchApi } from "@/lib/research-api";
import type { ResearchProvider, ResearchRunSummary } from "@/types/research";
import type { Vertical } from "@/types/verticals";
import { AddCompanyForm } from "./add-company-form";
import { RunStatusTag } from "./run-status-tag";

const REFRESH_MS = 2000;

export function ResearchActivity({ verticals }: { verticals: Vertical[] }) {
  const [runs, setRuns] = useState<ResearchRunSummary[] | null>(null);
  const [providers, setProviders] = useState<ResearchProvider[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    async function refresh() {
      try {
        const list = await researchApi.listRuns();
        if (!current) return;
        setRuns(list);
        setError(null);
        if (list.some((run) => isActive(run.status))) {
          timer = setTimeout(refresh, REFRESH_MS);
        }
      } catch (reason) {
        if (current) setError(errorMessage(reason));
      }
    }
    void refresh();
    // A failure here is already reported by the request above.
    researchApi.listProviders().then(
      (list) => current && setProviders(list),
      () => {},
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <>
      {error && <Notice>{error}</Notice>}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Panel title="Recent research">
          {runs?.length ? (
            <ul className="divide-y divide-line">
              {runs.map((run) => (
                <li
                  key={run.id}
                  className="relative flex items-start justify-between gap-3 px-4 py-3 hover:bg-page"
                >
                  <div>
                    <Link
                      href={`/prospects/${run.companySlug}/research`}
                      className="font-semibold after:absolute after:inset-0 hover:text-accent-strong"
                    >
                      {run.companyName}
                    </Link>
                    <p className="text-xs text-muted">
                      {formatDateTime(run.createdAt)}
                      {run.isSample && " · Sample company"}
                      {run.status === "completed" &&
                        ` · ${findingCountLabel(run.findingCount)}`}
                    </p>
                  </div>
                  <RunStatusTag status={run.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-muted">
              {runs
                ? "No research has been run yet. Open a prospect and choose Research Company, or add a company."
                : error
                  ? "Not available."
                  : "Loading"}
            </p>
          )}
        </Panel>
        <div className="grid gap-5">
          <Panel title="Add a public company">
            <AddCompanyForm verticals={verticals} />
          </Panel>
          {providers.length > 0 && (
            <Panel title="Sources">
              <ul className="divide-y divide-line">
                {providers.map((provider) => (
                  <li
                    key={provider.name}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    {provider.label}
                    <span className="text-xs text-muted">
                      {provider.configured ? "Ready" : "Not connected"}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
