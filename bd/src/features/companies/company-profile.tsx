"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { textLink } from "@/components/ui";
import type { CompanyRecord } from "@/data/model";
import { canDecide } from "@/data/seniority";
import { CompanyFit } from "@/features/fit/company-fit";
import { FitBadge } from "@/features/fit/fit-badge";
import { MarketingProfile } from "@/features/fit/marketing-profile";
import { scoreFit } from "@/features/fit/score";
import { CompanyLinkedIn } from "@/features/linkedin/editor";
import { CompanyEmail } from "@/features/outreach/composer";
import { LogOutreach } from "@/features/outreach/log-outreach";
import { NextStepBar } from "@/features/pipeline/next-step";
import { SEGMENTS } from "@/lib/segments";
import { CompanyActions } from "./company-actions";
import { CompanyContacts } from "./company-contacts";
import { CompanyDetails } from "./company-details";
import { CompanyHistory } from "./company-history";
import { CompanyNotes } from "./company-notes";
import { CompanyResearch } from "./company-research";
import { describe } from "./company-table";
import { CompanyWhy } from "./company-why";

/** The shared company record. The map panel and the company page both show exactly this, in the order of the work. */
export function CompanyProfile({
  id,
  initial = null,
  todayName,
}: {
  id: string;
  initial?: CompanyRecord | null;
  todayName: string;
}) {
  const [record, setRecord] = useState(initial);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/companies/${id}`);
      if (!response.ok) throw new Error(String(response.status));
      setRecord(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [id]);

  const waiting =
    record?.research?.status === "queued" || record?.check?.status === "queued";
  useEffect(() => {
    if (record && !waiting) return;
    const timer = setInterval(reload, waiting ? 2000 : 5000);
    // The first read of a company opened on the map.
    const first = record ? undefined : setTimeout(reload);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [record, waiting, reload]);

  if (!record) {
    return (
      <p role="status" className="text-muted">
        {failed
          ? "This company could not be loaded. Trying again."
          : "Loading."}
      </p>
    );
  }
  const { company, research, check, answers, contacts, pipeline } = record;
  const hasDecisionMaker = contacts.some(({ title }) => canDecide(title));
  const fit =
    check?.status === "done" || Object.keys(answers).length
      ? scoreFit(
          company,
          check?.status === "done" ? check.evidence : [],
          answers,
          hasDecisionMaker,
        )
      : null;
  const { opener } = SEGMENTS[company.segment];
  return (
    <div className="@container">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <header className="grid gap-2">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <FitBadge
              fit={{
                status: check?.status ?? null,
                score: fit?.score ?? null,
                priority: fit?.priority ?? null,
                adTag: false,
              }}
            />
            {describe(company)}
          </p>
          <p className="flex flex-wrap gap-x-5 gap-y-1">
            {company.phone && (
              <a
                className={`${textLink} tabular-nums`}
                href={`tel:${company.phone.replace(/[^\d+]/g, "")}`}
              >
                {company.phone}
              </a>
            )}
            {company.website && (
              <a
                className={textLink}
                href={company.website}
                target="_blank"
                rel="noreferrer"
              >
                {company.website
                  .replace(/^https?:\/\/(www\.)?/, "")
                  .replace(/\/$/, "")}
              </a>
            )}
            <a
              className={textLink}
              href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${company.name}, ${company.address}` })}`}
              target="_blank"
              rel="noreferrer"
            >
              {company.address || "Find on Google Maps"}
            </a>
          </p>
        </header>
        <NextStepBar record={record} todayName={todayName} onChange={reload} />
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-10 gap-y-7 @3xl:grid-cols-2">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
            <Part title="Why this business">
              <CompanyWhy record={record} />
              <More title="How the score adds up">
                <CompanyFit
                  company={company}
                  check={check}
                  answers={answers}
                  hasDecisionMaker={hasDecisionMaker}
                  onChange={reload}
                />
              </More>
              <More title="Their marketing">
                <MarketingProfile
                  company={company}
                  check={check}
                  answers={answers}
                  instagram={record.instagram}
                />
              </More>
              <More title="What we read on their website">
                <CompanyResearch
                  company={company}
                  research={research}
                  contacts={contacts}
                  onChange={reload}
                />
              </More>
            </Part>
            <Part title="Who to contact">
              <CompanyContacts
                companyId={id}
                companyName={company.name}
                contacts={contacts}
                researched={research?.status === "done"}
                onChange={reload}
              />
            </Part>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-7">
            <Part title="What to say">
              {opener && (
                <p>
                  <span className="text-muted">Ask:</span> “{opener}”
                </p>
              )}
              <CompanyNotes companyId={id} notes={record.notes} />
              <CompanyLinkedIn
                companyId={id}
                company={company.name}
                message={record.linkedin}
                contacts={contacts}
                onChange={reload}
              />
              <CompanyEmail
                record={record}
                todayName={todayName}
                onChange={reload}
              />
            </Part>
            <Part title="What happened">
              <LogOutreach
                companyId={id}
                pipeline={pipeline}
                items={record.outreach}
                todayName={todayName}
                onChange={reload}
              />
              <CompanyHistory items={record.history} />
            </Part>
          </div>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t border-line pt-4">
          <More title="Lists">
            <CompanyActions
              companyId={id}
              lists={record.lists}
              memberOf={record.memberOf}
              todayName={todayName}
              onChange={reload}
            />
          </More>
          <More title="Directory facts">
            <CompanyDetails company={company} />
          </More>
        </div>
      </div>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h2 className="border-b border-line pb-2 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Kept out of the way until somebody wants it. */
function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details>
      <summary className="cursor-pointer py-1 font-medium">{title}</summary>
      <div className="pb-2 pt-3">{children}</div>
    </details>
  );
}
