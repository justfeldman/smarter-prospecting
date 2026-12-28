import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page } from "@/components/ui";

/** Pages in the menu that are not built. Each becomes its own folder when it is. */
const PLANNED: Record<string, [title: string, purpose: string]> = {
  contacts: [
    "Contacts",
    "Decision-makers and their contact details, linked to each company’s record.",
  ],
  templates: ["Templates", "Reusable pitches and email formats."],
  resources: [
    "Resources",
    "Demos, PDFs, case studies and newsletters to attach to a pitch.",
  ],
  analytics: [
    "Analytics",
    "What converts, from companies picked through to customers won.",
  ],
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(PLANNED).map((planned) => ({ planned }));
}

type Props = PageProps<"/[planned]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: PLANNED[(await params).planned]?.[0] };
}

export default async function PlannedPage({ params }: Props) {
  const page = PLANNED[(await params).planned];
  if (!page) notFound();
  return (
    <Page title={page[0]} intro={page[1]}>
      <p className="rounded-lg bg-notice-soft px-4 py-3 text-notice">
        Not built yet.
      </p>
    </Page>
  );
}
