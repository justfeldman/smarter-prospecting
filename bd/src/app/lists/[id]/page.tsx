import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CompanyTable } from "@/features/companies/company-table";
import { Page, quietButton } from "@/components/ui";
import { store } from "@/data/store";
import { listTitle } from "@/data/today";

type Props = PageProps<"/lists/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await (await store()).list((await params).id);
  return { title: found ? listTitle(found.list) : undefined };
}

export default async function ListPage({ params }: Props) {
  const saved = await store();
  const found = await saved.list((await params).id);
  if (!found) notFound();
  const { list, companies } = found;
  return (
    <Page
      title={listTitle(list)}
      intro={`${companies.length} ${companies.length === 1 ? "company" : "companies"}`}
      action={
        companies.length > 0 && (
          <a href={`/lists/${list.id}/csv`} className={quietButton}>
            Export call list
          </a>
        )
      }
    >
      <CompanyTable
        companies={companies}
        summaries={await saved.summaries()}
        fits={await saved.fits()}
        listId={list.id}
      />
    </Page>
  );
}
