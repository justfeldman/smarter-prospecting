import { textLink } from "@/components/ui";
import type { Company } from "@/data/model";
import { COUNTRIES } from "@/lib/countries";
import { SEGMENTS } from "@/lib/segments";

/** The directory's facts about one company. */
export function CompanyDetails({ company }: { company: Company }) {
  const search = `https://www.google.com/search?q=${encodeURIComponent(
    `"${company.name}" ${company.city ?? ""}`,
  )}`;
  return (
    <div className="grid gap-5">
      <dl className="grid gap-3">
        <Fact label="Phone">
          {company.phone && (
            <a
              className={textLink}
              href={`tel:${company.phone.replace(/[^\d+]/g, "")}`}
            >
              {company.phone}
            </a>
          )}
        </Fact>
        <Fact label="Website">
          {company.website && (
            <a
              className={textLink}
              href={company.website}
              target="_blank"
              rel="noreferrer"
            >
              {company.website.replace("http://", "")}
            </a>
          )}
        </Fact>
        <Fact label="Email">{company.email}</Fact>
        <Fact label="Type">
          {[SEGMENTS[company.segment].label, company.activity]
            .filter(Boolean)
            .join(": ")}
        </Fact>
        <Fact label="Locations">
          {company.locations > 1 &&
            `${company.locations} found in ${COUNTRIES[company.country].label}`}
          {company.locations === 1 && "1 found"}
        </Fact>
        <Fact label="Address">
          <a
            className={textLink}
            href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: `${company.name}, ${company.address}` })}`}
            target="_blank"
            rel="noreferrer"
          >
            {company.address || "Find on Google Maps"}
          </a>
        </Fact>
      </dl>
      <p className="text-xs text-muted">
        Facts come from{" "}
        {company.segment === "other"
          ? "the City of Mississauga Business Directory 2025"
          : "Overture Maps"}
        . Confirm them before you reach out.{" "}
        <a className={textLink} href={search} target="_blank" rel="noreferrer">
          Search the web
        </a>
      </p>
    </div>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">
        {children || <span className="text-muted">Not known</span>}
      </dd>
    </div>
  );
}
