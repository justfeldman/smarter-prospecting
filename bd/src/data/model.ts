/**
 * The data model: the contract every page builds on. A company has one record, and everything
 * else points at `Company.id`. Changing a stored shape needs a new migration in platform/migrations.
 */
import type { Country } from "../lib/countries.ts";
import type { Segment } from "../lib/segments.ts";

/** How many prospects a day's outbound list holds. */
export const DAILY_TARGET = 100;
/** How many of those get a personal pitch. */
export const TOP_TARGET = 10;
/** How often the engine looks for new companies, until somebody changes it. */
export const ROUNDS_PER_DAY = 4;

/** One business, as Overture Maps lists it. */
export type Company = {
  id: string;
  name: string;
  country: Country;
  segment: Segment;
  /** The source's own category. */
  activity: string | null;
  /** Places that share its website. The address is one of them. */
  locations: number;
  phone: string | null;
  website: string | null;
  email: string | null;
  address: string;
  city: string | null;
  /** Its province or state: a code of its country, such as ON or NSW. */
  province: string | null;
  lng: number;
  lat: number;
};

export type SavedList = {
  id: string;
  /** For a daily list, the date it was made for. */
  name: string;
  isDaily: boolean;
  count: number;
};

/** A person at a company. */
export type Contact = {
  id: string;
  companyId: string;
  name: string;
  title: string | null;
  email: string | null;
  phone: string | null;
  /** The page that names them, or null for somebody the user added. */
  sourceUrl: string | null;
  /** Added or changed by the user, so research leaves it alone. */
  isEdited: boolean;
  /** They or their company refused marketing email. False is not permission. */
  doNotEmail: boolean;
};

/** One thing that happened to a company's record. */
export type HistoryItem = {
  at: string;
  text: string;
  byUser: boolean;
  /** Who, when it was somebody else on the team. */
  by: string | null;
};

/** The source's own words, and where they are. */
export type Quote = { text: string; url: string };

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
  | "results"
  | "unnamed";

/** Something on their site that bears on fit: the words or code seen, and the page. */
export type Evidence = { kind: EvidenceKind; quote: string; url: string };

/** Things only a person can find out. An answer replaces our estimate. */
export type Question = "ads" | "footage" | "capacity";
export type Answers = Partial<Record<Question, "yes" | "no">>;

/** A quick look at the home page, for scoring many companies. */
export type Check =
  | { status: "queued" }
  | { status: "done"; at: string; evidence: Evidence[] }
  | { status: "unavailable"; at: string; reason: string };

/** Where the company stands with us. It is not a client: that is a later relationship. */
export type Stage =
  | "research"
  | "qualified"
  | "contact"
  | "ready"
  | "contacted"
  | "replied"
  | "meeting"
  | "client"
  | "notFit";
export type Pipeline = {
  stage: Stage;
  followUp: string | null;
  /** Emails, calls, visits and messages since they last answered. */
  tries: number;
  /** The latest thing between us, or null when nothing was logged. */
  last: OutreachKind | null;
};

/** Somebody on the team. */
export type Member = { id: string; name: string };

/** What passes between a company and us. We log it; nothing here is sent by the app. */
export type OutreachKind =
  "email" | "call" | "visit" | "dm" | "linkedin" | "talk" | "reply" | "meeting";
export type OutreachItem = {
  id: string;
  at: string;
  kind: OutreachKind;
  text: string;
};
/** Who our emails come from. */
export type Sender = {
  name: string;
  /** Where tests to yourself go. */
  email: string;
  business: string;
  /** The law wants a mailing address in every marketing email. */
  address: string;
};

/** One thing that passed between a company and us, without its words. */
export type Touch = { companyId: string; at: string; kind: OutreachKind };

/** A part of a country whose businesses are in the database. */
export type Region = {
  country: Country;
  region: string;
  businesses: number;
  readAt: string;
};

/** Whether the engine runs by itself, and how often. */
export type Growth = { isOn: boolean; roundsPerDay: number };

/** One round of the engine: where it looked, why, and what came of it. */
export type Round = {
  at: string;
  country: Country;
  region: string;
  segment: Segment;
  reason: string;
  /** It went where we knew least, instead of where it went best. */
  isNewGround: boolean;
  sites: number;
  strong: number;
  people: number;
  picked: number;
  problem: string | null;
};

export type Priority = "high" | "medium" | "low";
/** The score is null until the company has been checked. */
export type FitSummary = {
  status: Check["status"] | null;
  score: number | null;
  priority: Priority | null;
  /** Their site carries a Meta, TikTok or Google ad tag. */
  adTag: boolean;
  /** Their site shows video or customer stories. */
  footage?: boolean;
  /** Their site has changing offers or new products. */
  offers?: boolean;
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
  /** Stored as the company's check, not with the rest. */
  evidence: Evidence[];
  news: { title: string; url: string; date: string }[];
  /** Words on the site that refuse marketing email. */
  refusesEmail: Quote | null;
};

export type SavedFindings = Omit<Findings, "people" | "evidence">;

export type Research =
  | { status: "queued" }
  | { status: "done"; at: string; findings: SavedFindings }
  /** Nothing could be read. That is not the same as nothing found. */
  | { status: "unavailable"; at: string; reason: string };

/** An account that a company's own website links to. */
export type InstagramAccount = {
  companyId: string;
  account: string;
  country: Country;
};
/** What a person saw on an account. Without a verdict it is waiting at the front of the queue. */
export type InstagramReview = {
  account: string;
  country: Country;
  followers: number | null;
  lastPost: "week" | "month" | "older" | "none" | null;
  verdict: "good" | "maybe" | "no" | null;
  note: string;
  at: string;
};

/** Where a LinkedIn message stands. A person sends each one by hand and tells us. */
export type LinkedInStatus =
  "draft" | "approved" | "sent" | "accepted" | "done";
/** Our approach to one person at a company on LinkedIn. */
export type LinkedInMessage = {
  person: string;
  title: string | null;
  /** The address of their profile, once somebody has found it. */
  profileUrl: string | null;
  /** What we found that is a reason to write, and where. Null when there was nothing. */
  angle: Quote | null;
  text: string;
  status: LinkedInStatus;
  /** When the status last changed. */
  at: string;
  acceptedAt?: string;
};

/** Everything known about one company. Every page that shows a company shows this. */
export type CompanyRecord = {
  company: Company;
  research: Research | null;
  check: Check | null;
  answers: Answers;
  instagram: InstagramReview | null;
  linkedin: LinkedInMessage | null;
  pipeline: Pipeline | null;
  contacts: Contact[];
  notes: string;
  /** Newest first. */
  outreach: OutreachItem[];
  sender: Sender | null;
  lists: SavedList[];
  /** Ids of the lists it is in. */
  memberOf: string[];
  /** What happened lately, newest first. */
  history: HistoryItem[];
  /** Who looks after them. */
  ownerId: string | null;
  members: Member[];
};

/** The parts of a record that fit in one row of a table. */
export type RecordSummary = {
  status: Research["status"] | null;
  /** The most senior person known. */
  lead: Contact | null;
  /** Somebody who runs the company or a relevant part of it is named. */
  hasDecisionMaker: boolean;
  refusesEmail: boolean;
};
