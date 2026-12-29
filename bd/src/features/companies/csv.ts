import type {
  Company,
  FitSummary,
  Pipeline,
  RecordSummary,
} from "../../data/model.ts";
import { SEGMENTS } from "../../lib/segments.ts";
import { compareFit, PRIORITIES } from "../fit/score.ts";
import { PINS, pinOf } from "../outreach/plan.ts";

/** A call list with the column names NextCall imports. */
export function callListCsv(
  companies: readonly Company[],
  summaries: Record<string, RecordSummary>,
  fits: Record<string, FitSummary>,
  /** Adds where each company stands with us. */
  pipelines?: Record<string, Pipeline>,
): string {
  const rows = [
    [
      "Company",
      "Contact",
      "Title",
      "Phone",
      "Email",
      "Type",
      "Location",
      "Notes",
      ...(pipelines ? ["Status", "Follow up"] : []),
    ],
    ...companies
      .toSorted((a, b) => compareFit(fits[a.id], fits[b.id]))
      .map((company) => [
        company.name,
        summaries[company.id]?.lead?.name,
        summaries[company.id]?.lead?.title,
        summaries[company.id]?.lead?.phone ?? company.phone,
        summaries[company.id]?.lead?.email ?? company.email,
        company.activity ?? SEGMENTS[company.segment].label,
        company.address,
        [
          priorityNote(fits[company.id]),
          company.website?.replace("http://", ""),
        ]
          .filter(Boolean)
          .join(", "),
        ...(pipelines ? standing(pipelines[company.id]) : []),
      ]),
  ];
  return (
    "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}

const standing = (pipeline?: Pipeline) => [
  pipeline ? PINS[pinOf(pipeline)].label : PINS.none.label,
  pipeline?.followUp,
];

const priorityNote = (fit?: FitSummary) =>
  fit?.priority && `${PRIORITIES[fit.priority].label} priority (${fit.score})`;

function cell(value: string | null | undefined): string {
  const text = value ?? "";
  // A leading = + - or @ would run as a formula when Excel opens the file.
  // A phone number such as +61 2 is safe, and must stay one for the app that dials it.
  const safe =
    /^[=+\-@]/.test(text) && !/^\+\d+( \d+)+$/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
