import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FitScore } from "@/components/prospects/fit-score";
import { StageSelect } from "@/components/prospects/stage-select";
import { StageTag } from "@/components/prospects/stage-tag";
import { ResearchCompanyButton } from "@/components/research/research-company-button";
import { WorkspaceTabs } from "@/components/workspace/workspace-tabs";
import { dataSource } from "@/lib/data";
import { describe } from "@/lib/describe";

export function generateStaticParams() {
  return dataSource
    .listSamples()
    .map(({ company }) => ({ slug: company.slug }));
}

/** Titles come from the slug, so they never wait for the backend. */
export async function generateMetadata({
  params,
}: LayoutProps<"/prospects/[slug]">): Promise<Metadata> {
  const words = (await params).slug.split("-");
  return {
    title: words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" "),
  };
}

export default async function WorkspaceLayout({
  children,
  params,
}: LayoutProps<"/prospects/[slug]">) {
  const { slug } = await params;
  const prospect = await dataSource.getProspect(slug);
  if (!prospect) notFound();
  const { company } = prospect;

  return (
    <>
      <Link
        href="/prospects"
        className="inline-flex min-h-8 items-center text-muted underline-offset-4 hover:text-ink hover:underline"
      >
        My Prospects
      </Link>
      <header className="mb-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {company.name}
          </h1>
          <p className="mt-0.5 text-muted">
            {company.isSample && "Sample company · "}
            {prospect.vertical && `${prospect.vertical.name} · `}
            {describe(company)}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          <dl className="flex gap-8">
            <div>
              <dt className="mb-1 text-xs text-muted">Stage</dt>
              <dd>
                {company.isSample ? (
                  <StageTag stage={prospect.stage} />
                ) : (
                  <StageSelect slug={slug} stage={prospect.stage} />
                )}
              </dd>
            </div>
            <div className={company.isSample ? "" : "hidden"}>
              <dt className="mb-1 text-xs text-muted">Fit score</dt>
              <dd>
                <FitScore score={prospect.fitScore} />
              </dd>
            </div>
          </dl>
          <ResearchCompanyButton slug={slug} />
        </div>
      </header>
      <WorkspaceTabs slug={slug} />
      {children}
    </>
  );
}
