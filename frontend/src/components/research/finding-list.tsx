import { Panel } from "@/components/ui/panel";
import { formatDate } from "@/lib/format";
import { CONFIDENCE_LABELS } from "@/lib/labels";
import { CATEGORY_LABELS } from "@/lib/research";
import {
  FINDING_CATEGORIES,
  type Evidence,
  type Finding,
} from "@/types/research";

function published(date: string | null) {
  return date ? formatDate(date, "long") : "date not stated";
}

export function Source({
  item,
  isSample,
}: {
  item: Evidence;
  isSample: boolean;
}) {
  return (
    <li className="break-words">
      {isSample ? (
        // Sample addresses do not exist, so they are not links.
        <span>{item.url}</span>
      ) : (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="font-medium text-accent-strong underline underline-offset-2"
        >
          {item.title}
        </a>
      )}{" "}
      <span className="text-muted">
        {item.publisher},{" "}
        {!item.publishedOn && item.seenOn
          ? `date not stated, first seen ${formatDate(item.seenOn, "long")}`
          : published(item.publishedOn)}
      </span>
    </li>
  );
}

export function FindingItem({
  finding,
  isSample,
}: {
  finding: Finding;
  isSample: boolean;
}) {
  return (
    <li className="px-4 py-3">
      <p className="font-medium break-words">{finding.statement}</p>
      <p className="mt-0.5 text-xs text-muted">
        Published: {published(finding.publishedOn)} ·{" "}
        {CONFIDENCE_LABELS[finding.confidence]}: {finding.confidenceReason}
      </p>
      <ul className="mt-2 grid gap-1 text-xs">
        {finding.evidence.map((item) => (
          <Source key={item.id} item={item} isSample={isSample} />
        ))}
      </ul>
      {finding.possibleRelevance && (
        <p className="mt-2 text-xs">
          <span className="text-muted">
            Possible relevance (our inference):
          </span>{" "}
          {finding.possibleRelevance}
        </p>
      )}
    </li>
  );
}

export function FindingList({
  findings,
  isSample,
}: {
  findings: Finding[];
  isSample: boolean;
}) {
  const reasons = findings.filter((f) => f.isReasonToCall);
  const others = findings.filter((f) => !f.isReasonToCall);

  return (
    <>
      <Panel title="Why contact this company now?">
        {reasons.length > 0 ? (
          <ul className="divide-y divide-line">
            {reasons.map((finding) => (
              <FindingItem
                key={finding.id}
                finding={finding}
                isSample={isSample}
              />
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-muted">
            No recent development stands out. The company may still be a good
            fit.
          </p>
        )}
      </Panel>
      {FINDING_CATEGORIES.map((category) => {
        const items = others.filter((f) => f.category === category);
        if (items.length === 0) return null;
        return (
          <Panel key={category} title={CATEGORY_LABELS[category]}>
            <ul className="divide-y divide-line">
              {items.map((finding) => (
                <FindingItem
                  key={finding.id}
                  finding={finding}
                  isSample={isSample}
                />
              ))}
            </ul>
          </Panel>
        );
      })}
    </>
  );
}
