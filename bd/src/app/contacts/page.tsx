import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Searchable } from "@/components/searchable";
import { NextStep, Page, Source } from "@/components/ui";
import { seniority } from "@/data/seniority";
import { store } from "@/data/store";

export const metadata: Metadata = { title: "People" };

export default async function ContactsPage({
  searchParams,
}: PageProps<"/contacts">) {
  await connection();
  const everyone = (await searchParams).show === "all";
  const saved = await store();
  const all = await saved.contacts();
  const deciders = all.filter(
    (contact) => contact.isEdited || seniority(contact.title) < 3,
  );
  const names = await saved.names([
    ...new Set(all.map(({ companyId }) => companyId)),
  ]);
  const shown = (everyone ? all : deciders).toSorted((a, b) =>
    names[a.companyId].localeCompare(names[b.companyId]),
  );
  const tab = (active: boolean) =>
    `inline-flex h-10 items-center border-b-2 font-medium ${
      active
        ? "border-accent text-accent-strong"
        : "border-transparent text-muted hover:text-ink"
    }`;
  return (
    <Page
      section="find"
      title="People"
      intro="People named on company websites, or added by you. Each links to the company’s record."
    >
      <nav aria-label="Which contacts" className="mb-3 flex gap-5">
        <Link
          href="/contacts"
          aria-current={everyone ? undefined : "page"}
          className={tab(!everyone)}
        >
          Decision-makers ({deciders.length})
        </Link>
        <Link
          href="/contacts?show=all"
          aria-current={everyone ? "page" : undefined}
          className={tab(everyone)}
        >
          Everyone ({all.length})
        </Link>
      </nav>
      {shown.length ? (
        <Searchable
          key={everyone ? "all" : "deciders"}
          label="Search person, title or company"
          rows={shown.map((contact) => ({
            key: contact.id,
            text: [
              contact.name,
              contact.title,
              names[contact.companyId],
              contact.email,
            ].join(" "),
            row: (
              <div className="grid gap-x-4 px-4 py-2.5 md:grid-cols-3">
                <div>
                  <p className="font-medium">{contact.name}</p>
                  <p className="text-muted">
                    {contact.title ?? "Title not known"}
                  </p>
                </div>
                <div>
                  <Link
                    href={`/companies/${contact.companyId}`}
                    className="hover:underline"
                  >
                    {names[contact.companyId]}
                  </Link>
                  <p className="text-xs text-muted">
                    {contact.sourceUrl ? (
                      <Source url={contact.sourceUrl} />
                    ) : (
                      "Added by you"
                    )}
                  </p>
                </div>
                <div className="min-w-0 break-words text-muted">
                  {contact.email && <p>{contact.email}</p>}
                  {contact.doNotEmail && (
                    <p className="font-medium text-negative">Do not email</p>
                  )}
                  {contact.phone && (
                    <p className="tabular-nums">{contact.phone}</p>
                  )}
                  {!contact.email && !contact.phone && "No direct details"}
                </div>
              </div>
            ),
          }))}
        />
      ) : (
        <NextStep href="/outbound" action="Open today’s list">
          Nobody yet. Research today’s list, or add people on a company’s
          record.
        </NextStep>
      )}
    </Page>
  );
}
