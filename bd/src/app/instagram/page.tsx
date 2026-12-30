import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, textLink } from "@/components/ui";
import { store } from "@/data/store";
import { startOfDay } from "@/data/today";
import { AskForm } from "@/features/instagram/ask-form";
import { Checkup, type Item } from "@/features/instagram/checkup";
import {
  accountUrl,
  LAST_POSTS,
  PICKS,
  queueOf,
  VERDICTS,
} from "@/features/instagram/queue";
import { COUNTRIES, COUNTRY_KEYS, isCountry } from "@/lib/countries";

export const metadata: Metadata = { title: "Instagram" };

/** Enough to skip a few without asking the database again. */
const SHOWN = 20;
const number = (value: number) => value.toLocaleString("en-CA");

export default async function InstagramPage({
  searchParams,
}: PageProps<"/instagram">) {
  await connection();
  const show = String((await searchParams).show ?? "all");
  const saved = await store();
  const reviews = await saved.instagramReviews();
  const checked = Object.entries(reviews)
    .filter(([, { verdict }]) => verdict)
    .toSorted(([, a], [, b]) => b.at.localeCompare(a.at));
  const fits = await saved.fits();
  const all = queueOf(
    await saved.instagramAccounts(),
    reviews,
    fits,
    await saved.pipelines(),
  );
  const queue = isCountry(show)
    ? all.filter(({ country }) => country === show)
    : all;
  const picks = (await saved.lists()).find(({ name }) => name === PICKS);
  const today = checked.filter(([, { at }]) => at >= startOfDay()).length;
  const tabs = [
    ["all", "Everywhere", all.length],
    ...COUNTRY_KEYS.map((key) => [
      key,
      COUNTRIES[key].label,
      all.filter(({ country }) => country === key).length,
    ]),
    ["done", "Checked", checked.length],
  ] as [string, string, number][];
  return (
    <Page
      section="reach"
      title="Instagram"
      intro="Accounts from the companies’ own websites, best fit first. Open one, write down what you see, and go to the next."
      action={
        picks && (
          <Link href={`/lists/${picks.id}`} className={textLink}>
            Good leads ({number(picks.count)})
          </Link>
        )
      }
    >
      <nav
        aria-label="Which accounts"
        className="mb-4 flex flex-wrap gap-x-5 border-b border-line"
      >
        {tabs.map(([key, label, count]) => (
          <Link
            key={key}
            href={key === "all" ? "/instagram" : `/instagram?show=${key}`}
            aria-current={key === show ? "page" : undefined}
            className={`inline-flex h-10 items-center border-b-2 font-medium ${
              key === show
                ? "border-accent text-accent-strong"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {label} ({number(count)})
          </Link>
        ))}
      </nav>
      {show === "done" ? (
        <Done
          checked={checked}
          names={await saved.names(checked.map(([id]) => id))}
        />
      ) : (
        <>
          <AskForm />
          <p className="mb-3 text-muted" aria-live="polite">
            <strong className="font-semibold text-ink">
              {number(today)} checked today.
            </strong>{" "}
            Instagram does not let programs read it, so the looking is yours.
          </p>
          {queue.length ? (
            <Checkup key={show} items={await itemsFor(queue)} />
          ) : (
            <p className="text-muted">
              No accounts are waiting. More appear as websites are checked for
              fit.
            </p>
          )}
        </>
      )}
    </Page>
  );

  async function itemsFor(list: typeof queue): Promise<Item[]> {
    const items = await Promise.all(
      list.slice(0, SHOWN).map(async ({ companyId, account }) => {
        const record = await saved.record(companyId);
        return record
          ? [
              {
                company: record.company,
                account,
                fit: fits[companyId],
                answers: record.answers,
                review: record.instagram,
              },
            ]
          : [];
      }),
    );
    return items.flat();
  }
}

function Done({
  checked,
  names,
}: {
  checked: [
    string,
    Awaited<
      ReturnType<Awaited<ReturnType<typeof store>>["instagramReviews"]>
    >[string],
  ][];
  names: Record<string, string>;
}) {
  if (!checked.length)
    return <p className="text-muted">You have not checked any account yet.</p>;
  return (
    <Panel>
      <ul className="divide-y divide-line">
        {checked.map(([id, review]) => (
          <li
            key={id}
            className="grid gap-x-4 gap-y-1 px-4 py-3 md:grid-cols-[2fr_2fr_1fr]"
          >
            <div className="min-w-0 break-words">
              <a
                className={`${textLink} font-medium`}
                href={accountUrl(review.account)}
                target="_blank"
                rel="noreferrer"
              >
                @{review.account}
              </a>
              <p>
                <Link href={`/companies/${id}`} className="hover:underline">
                  {names[id]}
                </Link>
              </p>
            </div>
            <div className="min-w-0 break-words text-muted">
              <p>
                {review.followers === null
                  ? "Followers not written down"
                  : `${number(review.followers)} followers`}
                {review.lastPost &&
                  `. Last post: ${LAST_POSTS[review.lastPost].toLowerCase()}`}
              </p>
              {review.note && <p>{review.note}</p>}
            </div>
            <p className="font-medium md:text-right">
              {VERDICTS[review.verdict!]}
              <span className="block font-normal tabular-nums text-muted">
                {review.at.slice(0, 10)}
              </span>
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
