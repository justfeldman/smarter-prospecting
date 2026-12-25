import Link from "next/link";
import { FindingItem, Source } from "@/components/research/finding-list";
import { Panel } from "@/components/ui/panel";
import { Tag } from "@/components/ui/tag";
import { formatDate } from "@/lib/format";
import type { CompanyNews, News, NewsSource } from "@/types/verticals";

const MENTIONS = 5;

function Mentions({ articles }: { articles: CompanyNews["mentions"] }) {
  const [first, more] = [articles.slice(0, MENTIONS), articles.slice(MENTIONS)];
  return (
    <div className="px-4 py-3">
      <h4 className="text-xs text-muted">
        Also mentioned in. Check that it is the same company.
      </h4>
      <ul className="mt-1 grid gap-1 text-xs">
        {first.map((item) => (
          <Source key={item.id} item={item} isSample={false} />
        ))}
      </ul>
      {more.length > 0 && (
        <details>
          <summary className="inline-flex min-h-10 cursor-pointer items-center text-xs font-medium text-accent-strong">
            {more.length} more
          </summary>
          <ul className="grid gap-1 text-xs">
            {more.map((item) => (
              <Source key={item.id} item={item} isSample={false} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Company({ news, showName }: { news: CompanyNews; showName: boolean }) {
  return (
    <li>
      {showName && (
        <h3 className="flex flex-wrap items-center gap-2 px-4 pt-3 font-semibold">
          {news.companySlug ? (
            <Link
              href={`/prospects/${news.companySlug}`}
              className="min-w-0 break-words underline-offset-4 hover:underline"
            >
              {news.name}
            </Link>
          ) : (
            <span className="min-w-0 break-words">{news.name}</span>
          )}
          {news.companySlug && <Tag>In My Prospects</Tag>}
          {news.findings.some((f) => f.isReasonToCall) && (
            <Tag tone="accent">Reason to call</Tag>
          )}
        </h3>
      )}
      {news.findings.length > 0 && (
        <ul>
          {news.findings.map((finding) => (
            <FindingItem key={finding.id} finding={finding} isSample={false} />
          ))}
        </ul>
      )}
      {news.mentions.length > 0 && <Mentions articles={news.mentions} />}
    </li>
  );
}

function coverage(source: NewsSource) {
  const from = formatDate(source.readFrom, "long");
  const until = formatDate(source.readUntil, "long");
  const read =
    source.readFrom === source.readUntil
      ? "not read yet"
      : `${from} to ${until}`;
  if (source.error) return `${read}. Last read failed: ${source.error}`;
  return source.isBehind ? `${read}, still catching up` : read;
}

/** What the news reports, and how much of it was read. */
export function NewsPanel({
  news,
  showCompanies = false,
  className,
}: {
  news: News | null;
  showCompanies?: boolean;
  className?: string;
}) {
  return (
    <Panel title="In the news" className={className}>
      {!news ? (
        <p className="px-4 py-4 text-muted">The news could not be loaded.</p>
      ) : (
        <>
          {news.companies.length > 0 ? (
            <ul className="divide-y divide-line">
              {news.companies.map((company) => (
                <Company
                  key={company.companySlug ?? company.name}
                  news={company}
                  showName={showCompanies}
                />
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-muted">
              {news.sources.length > 0
                ? `No article that was read names ${showCompanies ? "these companies" : "this company"}.`
                : "No news has been read yet. The research worker reads it in the background."}
            </p>
          )}
          {news.sources.length > 0 && (
            <details className="border-t border-line px-4 text-xs text-muted">
              <summary className="inline-flex min-h-10 cursor-pointer items-center">
                What was read, from {news.sources.length} sources
                {news.sources.some((s) => s.error) && ", some with problems"}
              </summary>
              <ul className="grid gap-1 pb-3">
                {news.sources.map((source) => (
                  <li key={source.source} className="break-words">
                    {source.label}: {coverage(source)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </Panel>
  );
}
