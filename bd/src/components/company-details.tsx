import type { Company } from "@/lib/company";
import { INDUSTRIES, pitchFor, SIZES } from "@/lib/industries";

/** The facts and opening for one company, the same wherever it is opened. */
export function CompanyDetails({ company }: { company: Company }) {
  const pitch = pitchFor(company.industry);
  const search = `https://www.google.com/search?q=${encodeURIComponent(
    `"${company.name}" Mississauga`,
  )}`;
  return (
    <div className="grid gap-5">
      <dl className="grid gap-3">
        <Fact label="Phone">
          {company.phone && (
            <a
              className={link}
              href={`tel:${company.phone.replace(/[^\d+]/g, "")}`}
            >
              {company.phone}
            </a>
          )}
        </Fact>
        <Fact label="Website">
          {company.website && (
            <a
              className={link}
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
        <Fact label="Decision-maker">{null}</Fact>
      </dl>
      {pitch && (
        <div className="rounded-md bg-accent-soft px-4 py-3">
          <h3 className="font-semibold">Where AI may help</h3>
          <p className="mt-1">{pitch}</p>
          <p className="mt-2 text-xs text-muted">
            Our starting point for this industry. This company has not been
            researched.
          </p>
        </div>
      )}
      <p className="text-xs text-muted">
        Facts come from the City of Mississauga Business Directory 2025. Confirm
        them before you reach out.{" "}
        <a className={link} href={search} target="_blank" rel="noreferrer">
          Search the web
        </a>
      </p>
    </div>
  );
}

const link = "text-accent-strong underline underline-offset-4 break-words";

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
