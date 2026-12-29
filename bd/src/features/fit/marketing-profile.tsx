import { Source, textLink } from "@/components/ui";
import { LAST_POSTS } from "@/features/instagram/queue";
import type {
  Answers,
  InstagramReview,
  Check,
  Company,
  EvidenceKind,
} from "@/data/model";
import { adLibraryUrl } from "./links";

/** What their marketing looks like from outside. Each line says how we know, or that we do not. */
export function MarketingProfile({
  company,
  check,
  answers,
  instagram,
}: {
  company: Company;
  check: Check | null;
  answers: Answers;
  instagram: InstagramReview | null;
}) {
  const evidence = check?.status === "done" ? check.evidence : null;
  const find = (kind: EvidenceKind) =>
    evidence?.find((item) => item.kind === kind);
  const seen = (label: string, kind: EvidenceKind, isLink = false) => {
    const item = find(kind);
    return (
      <Field key={kind} label={label} state={item ? "Seen" : "Not found yet"}>
        {item &&
          (isLink ? (
            <a
              className={textLink}
              href={`https://www.${item.quote}`}
              target="_blank"
              rel="noreferrer"
            >
              {item.quote.replace(/^[a-z]+\.com\//i, "")}
            </a>
          ) : (
            <details>
              <summary className="cursor-pointer">Yes, on their site</summary>
              <p className="break-words text-xs text-muted">
                “{item.quote}” on <Source url={item.url} />
              </p>
            </details>
          ))}
      </Field>
    );
  };
  const confirmed = (label: string, answer: "yes" | "no" | undefined) => (
    <Field label={label} state={answer ? "You confirmed" : "Not found yet"}>
      {answer && (answer === "yes" ? "Yes" : "No")}
    </Field>
  );
  const isAgency = company.segment === "agency";
  return (
    <div className="grid gap-5">
      {!evidence && (
        <p className="text-muted">
          {check?.status === "unavailable"
            ? "Their site could not be read, so nothing below is known yet."
            : "Their site has not been checked, so nothing below is known yet."}
        </p>
      )}
      <Group title="Content">
        {seen("Instagram", "instagram", true)}
        {seen("TikTok", "tiktok", true)}
        {seen("YouTube", "youtube", true)}
        {seen("Video", "video")}
        {seen("Customer stories", "stories")}
        <Field
          label="Instagram followers"
          state={
            typeof instagram?.followers === "number"
              ? "You confirmed"
              : "Not found yet"
          }
        >
          {instagram?.followers?.toLocaleString("en-CA")}
        </Field>
        <Field
          label="Last post"
          state={instagram?.lastPost ? "You confirmed" : "Not found yet"}
        >
          {instagram?.lastPost
            ? `${LAST_POSTS[instagram.lastPost]}, when checked on ${instagram.at.slice(0, 10)}`
            : find("instagram") && (
                <span className="text-muted">Open their account to see.</span>
              )}
        </Field>
        {confirmed("Footage to reuse", answers.footage)}
      </Group>
      <Group title="Paid advertising">
        {seen("Meta ad tag", "metaTag")}
        {seen("TikTok ad tag", "tiktokTag")}
        {seen("Google Ads tag", "googleAds")}
        <Field
          label="Ads running now"
          state={answers.ads ? "You confirmed" : "Not found yet"}
        >
          {answers.ads && (answers.ads === "yes" ? "Yes. " : "No. ")}
          {!isAgency && (
            <a
              className={textLink}
              href={adLibraryUrl(company)}
              target="_blank"
              rel="noreferrer"
            >
              Look in Meta’s Ad Library
            </a>
          )}
        </Field>
        {seen("Offers and new products", "offers")}
      </Group>
      {isAgency && (
        <Group title="What the agency sells">
          {seen("Social ads", "paidSocial")}
          {seen("Search and other ads", "paidSearch")}
          {seen("Video or ad creative", "adCreative")}
          {seen("Client work", "clients")}
          {seen("Measured results", "results")}
        </Group>
      )}
      <Group title="Business">
        <Field label="Locations" state="Directory">
          {company.locations}
        </Field>
        {seen("Sells online", "shop")}
        {seen("Books online", "booking")}
        {seen("Analytics", "analytics")}
        <Field label="Marketing team" state="Not found yet">
          <span className="text-muted">Look under Contacts, or ask.</span>
        </Field>
      </Group>
      <p className="text-xs text-muted">
        An ad tag shows that they are set up to track ads, not that ads are
        running. Tags can be hidden, so “not found yet” is not a no.
      </p>
    </div>
  );
}

function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h3 className="font-semibold">{title}</h3>
      <dl className="divide-y divide-line">{children}</dl>
    </section>
  );
}

type State = "Seen" | "You confirmed" | "Directory" | "Not found yet";

function Field({
  label,
  state,
  children,
}: {
  label: string;
  state: State;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[8rem_1fr_auto] items-start gap-3 py-2">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
      <dd
        className={`text-xs ${
          state === "You confirmed"
            ? "font-medium text-positive"
            : state === "Not found yet"
              ? "text-muted"
              : "font-medium text-accent-strong"
        }`}
      >
        {state}
      </dd>
    </div>
  );
}
