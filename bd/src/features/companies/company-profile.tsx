"use client";

import { useCallback, useEffect, useState } from "react";
import type { CompanyRecord } from "@/data/model";
import { CompanyActions } from "./company-actions";
import { CompanyContacts } from "./company-contacts";
import { CompanyDetails } from "./company-details";
import { canDecide } from "@/data/seniority";
import { MarketingProfile } from "@/features/fit/marketing-profile";
import { StagePicker } from "@/features/pipeline/stage-picker";
import { CompanyEmail } from "@/features/outreach/composer";
import { LogOutreach } from "@/features/outreach/log-outreach";
import { CompanyFit } from "@/features/fit/company-fit";
import { CompanyLinkedIn } from "@/features/linkedin/editor";
import { CompanyHistory } from "./company-history";
import { CompanyNotes } from "./company-notes";
import { CompanyResearch } from "./company-research";

const TABS = [
  "Overview",
  "Outreach",
  "Marketing",
  "Contacts",
  "Research",
] as const;

/** The shared company record. The map panel and the company page both show exactly this. */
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
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");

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
  return (
    <div className="grid gap-5">
      <div
        role="tablist"
        aria-label="Company card"
        className="grid grid-cols-5 border-b border-line"
      >
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`tab-${name}`}
            aria-selected={tab === name}
            aria-controls="company-tab"
            onClick={() => setTab(name)}
            className={`h-11 border-b-2 text-[13px] font-medium sm:text-sm ${
              tab === name
                ? "border-accent text-accent-strong"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {name}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id="company-tab"
        aria-labelledby={`tab-${tab}`}
        className="grid gap-6"
      >
        {tab === "Overview" && (
          <>
            <StagePicker companyId={id} pipeline={pipeline} onChange={reload} />
            <CompanyActions
              companyId={id}
              lists={record.lists}
              memberOf={record.memberOf}
              todayName={todayName}
              onChange={reload}
            />
            <CompanyDetails company={company} />
          </>
        )}
        {tab === "Outreach" && (
          <>
            <LogOutreach
              companyId={id}
              pipeline={pipeline}
              items={record.outreach}
              todayName={todayName}
              onChange={reload}
            />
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
          </>
        )}
        {tab === "Marketing" && (
          <MarketingProfile
            company={company}
            check={check}
            answers={answers}
            instagram={record.instagram}
          />
        )}
        {tab === "Contacts" && (
          <CompanyContacts
            companyId={id}
            companyName={company.name}
            contacts={contacts}
            researched={research?.status === "done"}
            onChange={reload}
          />
        )}
        {tab === "Research" && (
          <>
            <CompanyFit
              company={company}
              check={check}
              answers={answers}
              hasDecisionMaker={contacts.some(({ title }) => canDecide(title))}
              onChange={reload}
            />
            <CompanyResearch
              company={company}
              research={research}
              contacts={contacts}
              onChange={reload}
            />
            <CompanyNotes companyId={id} notes={record.notes} />
            <CompanyHistory items={record.history} />
          </>
        )}
      </div>
    </div>
  );
}
