/** Industry groups, from the first digits of the directory's NAICS code. */
export const INDUSTRIES = {
  wholesale: {
    label: "Wholesale and distribution",
    codes: ["41"],
    pitch:
      "Orders often arrive by email and PDF, and staff retype them. Ask who enters orders and how long it takes.",
  },
  transport: {
    label: "Transport and logistics",
    codes: ["48", "49"],
    pitch:
      "Quotes, load paperwork and status emails take up dispatchers' time. Ask how they answer customers asking where a load is.",
  },
  construction: {
    label: "Construction and trades",
    codes: ["23"],
    pitch:
      "Missed calls and slow quotes lose jobs. Ask who follows up on quotes that get no answer.",
  },
  manufacturing: {
    label: "Manufacturing",
    codes: ["31", "32", "33"],
    pitch:
      "Quote requests, purchase orders and quality records are often handled by hand. Ask how a quote gets made.",
  },
  staffing: {
    label: "Staffing and recruiting",
    codes: ["5613"],
    pitch:
      "Screening resumes and following up with candidates is repetitive. Ask how many they read for each placement.",
  },
  property: {
    label: "Real estate and property",
    codes: ["53"],
    pitch:
      "Tenant emails and repair requests repeat every day. Ask how a request gets from the inbox to a contractor.",
  },
  professional: { label: "Professional services", codes: ["54", "55"] },
  finance: { label: "Finance and insurance", codes: ["52"] },
  office: { label: "Office and building services", codes: ["56"] },
  health: { label: "Health care", codes: ["62"] },
  retail: { label: "Retail", codes: ["44", "45"] },
  food: { label: "Restaurants and hotels", codes: ["72"] },
  education: { label: "Education", codes: ["61"] },
  other: { label: "Everything else", codes: [] },
} as const satisfies Record<
  string,
  { label: string; codes: readonly string[]; pitch?: string }
>;

export type Industry = keyof typeof INDUSTRIES;
export const INDUSTRY_KEYS = Object.keys(INDUSTRIES) as Industry[];

export function industryOf(naics: number | null): Industry {
  const code = String(naics ?? "");
  // Staffing agencies sit inside a wider group, so the longest match wins.
  let best: Industry = "other";
  let length = 0;
  for (const key of INDUSTRY_KEYS) {
    for (const prefix of INDUSTRIES[key].codes) {
      if (code.startsWith(prefix) && prefix.length > length) {
        best = key;
        length = prefix.length;
      }
    }
  }
  return best;
}

export function pitchFor(industry: Industry): string | null {
  const group = INDUSTRIES[industry];
  return "pitch" in group ? group.pitch : null;
}

export const SIZES = {
  micro: { label: "1 to 9", from: 1 },
  small: { label: "10 to 19", from: 10 },
  medium: { label: "20 to 49", from: 20 },
  large: { label: "50 to 99", from: 50 },
  xlarge: { label: "100 to 299", from: 100 },
  huge: { label: "300 or more", from: 300 },
  unknown: { label: "Not known", from: null },
} as const;

export type Size = keyof typeof SIZES;
export const SIZE_KEYS = Object.keys(SIZES) as Size[];

/** Reads the directory's staff ranges, such as "20 to 49" or "1000 plus". */
export function sizeOf(range: string | null): Size {
  const staff = Number.parseInt(range ?? "", 10);
  if (!staff) return "unknown";
  return (
    SIZE_KEYS.findLast((key) => {
      const from = SIZES[key].from;
      return from !== null && staff >= from;
    }) ?? "unknown"
  );
}
