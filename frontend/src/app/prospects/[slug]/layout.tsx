import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FitScore } from "@/components/prospects/fit-score";
import { StageTag } from "@/components/prospects/stage-tag";
import { WorkspaceTabs } from "@/components/workspace/workspace-tabs";
import { dataSource } from "@/lib/data";

export async function generateStaticParams() {
  const prospects = await dataSource.listProspects();
  return prospects.map(({ company }) => ({ slug: company.slug }));
}

export async function generateMetadata({
  params,
}: LayoutProps<"/prospects/[slug]">): Promise<Metadata> {
  const prospect = await dataSource.getProspect((await params).slug);
  return { title: prospect?.company.name ?? "Prospect not found" };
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
        All prospects
      </Link>
      <header className="mb-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {company.name}
          </h1>
          <p className="mt-0.5 text-muted">
            {company.industry}, {company.headquarters}
          </p>
        </div>
        <dl className="flex gap-8">
          <div>
            <dt className="mb-1 text-xs text-muted">Stage</dt>
            <dd>
              <StageTag stage={prospect.stage} />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">Fit score</dt>
            <dd>
              <FitScore score={prospect.fitScore} />
            </dd>
          </div>
        </dl>
      </header>
      <WorkspaceTabs slug={slug} />
      {children}
    </>
  );
}
