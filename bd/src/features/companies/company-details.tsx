import { textLink } from "@/components/ui";
import type { Company } from "@/data/model";
import { INDUSTRIES, SIZES } from "@/lib/industries";

/** The directory's facts about one company. */
export function CompanyDetails({ company }: { company: Company }) {
  const search = `https://www.google.com/search?q=${encodeURIComponent(
    `"${company.name}" Mississauga`,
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
        <Fact label="Staff here">
          {company.size === "unknown" ? null : SIZES[company.size].label}
        </Fact>
        <Fact label="Industry">{INDUSTRIES[company.industry].label}</Fact>
        <Fact label="What they do">{company.activity}</Fact>
        <Fact label="Address">{company.address}</Fact>
      </dl>
      <p className="text-xs text-muted">
        Facts come from the City of Mississauga Business Directory 2025. Confirm
        them before you reach out.{" "}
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
