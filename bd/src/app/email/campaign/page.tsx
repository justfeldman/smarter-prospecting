import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, quietButton } from "@/components/ui";
import type { Stage } from "@/data/model";
import { store } from "@/data/store";
import { startOfDay, today } from "@/data/today";
import { BatchSender, BuildCampaign } from "@/features/outreach/batch-sender";
import { likeliestFirst, outcomes } from "@/features/learning/learn";
import {
  AI_PICKS,
  batchFor,
  byCompany,
  CAMPAIGN,
  EMAILS_PER_DAY,
  MIX,
} from "@/features/outreach/campaign";
import { connectedAddress } from "@/features/outreach/mail-account";
import { MAX_TRIES } from "@/features/outreach/plan";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage() {
  await connection();
  const saved = await store();
  const list = (await saved.lists()).find(({ name }) => name === CAMPAIGN);
  const intro = `${MIX.AU} businesses in Australia and ${MIX.CA} in Canada, up to ${MAX_TRIES} emails each. It stops for anyone who replies or says no.`;
  if (!list?.count)
    return (
      <Page title="Campaign" intro={intro}>
        <p className="mb-3 max-w-prose">
          We choose strong fits with a business address of their own. A named
          decision-maker comes first. Agencies, large chains and anyone who
          refuses marketing email are left out. Nothing is sent yet.
        </p>
        <BuildCampaign />
      </Page>
    );
  const picks = (await saved.lists()).find(({ name }) => name === AI_PICKS);
  // What the engine found joins after the first 1,000, unless answers say who is likelier.
  const members = new Map(
    [
      ...((await saved.list(list.id))?.companies ?? []),
      ...((picks && (await saved.list(picks.id))?.companies) ?? []),
    ].map((company) => [company.id, company]),
  );
  const pipelines = await saved.pipelines();
  const companies = likeliestFirst(
    [...members.values()],
    outcomes(
      await saved.savedCompanies(),
      await saved.allTouches(),
      pipelines,
      new Date().toISOString(),
    ),
  );
  const sender = await saved.sender();
  const connected = await connectedAddress(saved.userId);
  const sentToday = (await saved.emailedSince(startOfDay())).length;
  const count = (...stages: Stage[]) =>
    companies.filter(({ id }) => stages.includes(pipelines[id]?.stage)).length;
  const tried = companies.filter(({ id }) => pipelines[id]?.tries).length;
  const answered = count("replied", "meeting", "client");
  const figures = [
    ["In the campaign", companies.length],
    ["Not written to yet", companies.length - tried - answered],
    ["Waiting for an answer", count("contacted")],
    ["Replied", answered],
    ["Sent today", sentToday],
  ] as const;
  return (
    <Page
      title="Campaign"
      intro={intro}
      action={
        <Link href={`/lists/${list.id}`} className={quietButton}>
          See the whole list
        </Link>
      }
    >
      <Panel>
        <dl className="grid grid-cols-2 gap-4 p-4 sm:grid-cols-5">
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {value.toLocaleString("en-CA")}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
      <h2 className="mb-2 mt-6 font-semibold">Today’s emails</h2>
      {sender && connected ? (
        <BatchSender
          items={batchFor(
            companies,
            byCompany(await saved.contacts()),
            await saved.summaries(),
            pipelines,
            sender,
            today(),
            EMAILS_PER_DAY,
          )}
          room={Math.max(0, EMAILS_PER_DAY - sentToday)}
          todayName={today()}
        />
      ) : (
        <p className="text-muted">
          First connect your email and fill in “About you” on the{" "}
          <Link href="/email" className="underline underline-offset-4">
            Email page
          </Link>
          .
        </p>
      )}
    </Page>
  );
}
