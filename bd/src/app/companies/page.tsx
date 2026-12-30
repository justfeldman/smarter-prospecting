import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { DeleteListButton } from "@/features/companies/company-actions";
import { CompanyTable } from "@/features/companies/company-table";
import { NextStep, Page, Panel, quietButton } from "@/components/ui";
import { store } from "@/data/store";
import { listTitle } from "@/data/today";

export const metadata: Metadata = { title: "Companies" };

export default async function CompaniesPage() {
  await connection();
  const saved = await store();
  const lists = await saved.lists();
  const companies = await saved.savedCompanies();
  return (
    <Page
      title="Companies"
      intro="Every business you have picked from the map. Each one has a single record, shared by every page."
      action={
        <Link href="/" className={quietButton}>
          Find more on the map
        </Link>
      }
    >
      {lists.length > 0 && (
        <>
          <h2 className="mb-2 font-semibold">Lists</h2>
          <Panel>
            <ul className="divide-y divide-line">
              {lists.map((list) => (
                <li
                  key={list.id}
                  className="flex items-center gap-3 px-4 py-1.5"
                >
                  <Link
                    href={`/lists/${list.id}`}
                    className="flex-1 font-medium hover:underline"
                  >
                    {listTitle(list)}
                  </Link>
                  <span className="tabular-nums text-muted">{list.count}</span>
                  <DeleteListButton listId={list.id} title={listTitle(list)} />
                </li>
              ))}
            </ul>
          </Panel>
        </>
      )}
      <h2 className="mb-2 mt-6 font-semibold">
        All companies{" "}
        <span className="font-normal tabular-nums text-muted">
          {companies.length}
        </span>
      </h2>
      {companies.length ? (
        <CompanyTable
          companies={companies}
          summaries={await saved.summaries()}
          fits={await saved.fits()}
          hasSearch
        />
      ) : (
        <NextStep href="/" action="Pick on the map">
          Nothing saved yet. Businesses you pick appear here.
        </NextStep>
      )}
    </Page>
  );
}
