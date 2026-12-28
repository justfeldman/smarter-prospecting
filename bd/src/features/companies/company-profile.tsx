"use client";

import { useCallback, useEffect, useState } from "react";
import type { CompanyRecord } from "@/data/model";
import { CompanyActions } from "./company-actions";
import { CompanyContacts } from "./company-contacts";
import { CompanyDetails } from "./company-details";
import { CompanyNotes } from "./company-notes";
import { CompanyResearch } from "./company-research";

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

  const waiting = record?.research?.status === "queued";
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
  return (
    <div className="grid gap-6">
      <CompanyActions
        companyId={id}
        lists={record.lists}
        memberOf={record.memberOf}
        todayName={todayName}
        onChange={reload}
      />
      <CompanyDetails company={record.company} />
      <CompanyContacts
        companyId={id}
        contacts={record.contacts}
        researched={record.research?.status === "done"}
        onChange={reload}
      />
      <CompanyResearch
        company={record.company}
        research={record.research}
        contacts={record.contacts}
        onChange={reload}
      />
      <CompanyNotes companyId={id} notes={record.notes} />
    </div>
  );
}
