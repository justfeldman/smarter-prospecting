export type EvidenceKind =
  | "metaTag"
  | "tiktokTag"
  | "googleAds"
  | "analytics"
  | "video"
  | "instagram"
  | "tiktok"
  | "youtube"
  | "shop"
  | "booking"
  | "offers"
  | "stories"
  | "paidSocial"
  | "paidSearch"
  | "adCreative"
  | "clients"
  | "results";
/** Something seen on a page, with the words or code it came from. */
export type Evidence = { kind: EvidenceKind; quote: string; url: string };
export type FoundPerson = { name: string; title: string; email: string | null };

/** A business the directory lists, before anybody has read its website. */
export type Business = {
  name: string | null;
  website: string;
  phone: string | null;
  city: string | null;
  country: string | null;
  locations: number;
  source: string;
};
/** What the reader puts on the board. The columns have the same names in the database. */
export type Lead = {
  site: string;
  name: string;
  kind: string | null;
  country: string | null;
  city: string | null;
  locations: number;
  phone: string | null;
  website: string;
  person: string | null;
  title: string | null;
  score: number;
  why: { text: string; url: string }[];
  call: string;
  message: string | null;
  /** Only what their own website shows. */
  research: {
    emails: { address: string; url: string }[];
    refusesEmail: boolean;
  };
  source: string;
};
