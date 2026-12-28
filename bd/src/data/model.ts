/**
 * The data model: the contract every page builds on. A company has one record, and everything
 * else points at `Company.id`. Changing a stored shape needs a new migration in store.ts.
 */
import type { Industry, Size } from "../lib/industries.ts";

/** How many prospects a day's outbound list holds. */
export const DAILY_TARGET = 100;

/** One business, as the city's directory lists it. */
export type Company = {
  id: string;
  name: string;
  industry: Industry;
  /** The directory's own description of what the business does. */
  activity: string | null;
  size: Size;
  phone: string | null;
  website: string | null;
  email: string | null;
  address: string;
  area: string | null;
  lng: number;
  lat: number;
};

export type SavedList = {
  id: number;
  /** For a daily list, the date it was made for. */
  name: string;
  isDaily: boolean;
  count: number;
};

/** A person at a company. */
export type Contact = {
  id: number;
  companyId: string;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  /** The page that names them, or null for somebody the user added. */
  sourceUrl: string | null;
  /** Added or changed by the user, so research leaves it alone. */
  isEdited: boolean;
};

/** The source's own words, and where they are. */
export type Quote = { text: string; url: string };

/** Something on the site that may be an opening for AI. */
export type Signal = {
  label: string;
  /** Our reading of it. */
  why: string;
  /** The site's own words. */
  quote: string;
  url: string;
};

/** What research read. Everything here states its page. */
export type Findings = {
  /** Pages that were read, home page first. */
  pages: string[];
  /** The other site the listed address leads to, which can mean new owners. */
  movedTo: string | null;
  /** False when the site never names the company, so it may belong to someone else. */
  namesCompany: boolean;
  about: Quote | null;
  /** Stored as contacts, not with the rest. */
  people: { name: string; title: string; email: string | null; url: string }[];
  emails: { address: string; url: string }[];
  signals: Signal[];
  news: { title: string; url: string; date: string }[];
  /** Words on the site that refuse marketing email. */
  refusesEmail: Quote | null;
};

export type Research =
  | { status: "queued" }
  | { status: "done"; at: string; findings: Omit<Findings, "people"> }
  /** Nothing could be read. That is not the same as nothing found. */
  | { status: "unavailable"; at: string; reason: string };

/** Everything known about one company. Every page that shows a company shows this. */
export type CompanyRecord = {
  company: Company;
  research: Research | null;
  contacts: Contact[];
  notes: string;
  lists: SavedList[];
  /** Ids of the lists it is in. */
  memberOf: number[];
};

/** The parts of a record that fit in one row of a table. */
export type RecordSummary = {
  status: Research["status"] | null;
  /** The most senior person known. */
  lead: Contact | null;
  signals: string[];
};
