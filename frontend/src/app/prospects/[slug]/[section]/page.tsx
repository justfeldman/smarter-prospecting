import { notFound } from "next/navigation";
import { PlannedModule } from "@/components/ui/planned-module";
import { PLANNED_SECTIONS } from "@/components/workspace/sections";

/** Placeholder for unbuilt sections. A real folder, such as `research/`, takes over. */
export function generateStaticParams() {
  return Object.keys(PLANNED_SECTIONS).map((section) => ({ section }));
}

export default async function PlannedSectionPage({
  params,
}: PageProps<"/prospects/[slug]/[section]">) {
  const { section } = await params;
  if (!Object.hasOwn(PLANNED_SECTIONS, section)) notFound();
  const { title, ...planned } = PLANNED_SECTIONS[section];

  return (
    <>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <PlannedModule {...planned} />
    </>
  );
}
