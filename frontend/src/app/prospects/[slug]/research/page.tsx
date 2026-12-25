import { notFound } from "next/navigation";
import { LiveResearch } from "@/components/research/live-research";
import { dataSource } from "@/lib/data";

export default async function LiveResearchPage({
  params,
}: PageProps<"/prospects/[slug]/research">) {
  const { slug } = await params;
  const prospect = await dataSource.getProspect(slug);
  if (!prospect) notFound();

  return (
    <>
      <h2 className="mb-3 text-lg font-semibold">Live Research</h2>
      <LiveResearch
        key={slug}
        slug={slug}
        isSample={prospect.company.isSample}
      />
    </>
  );
}
