/**
 * What goes into and comes out of the platform API. These schemas are the only definition: the
 * types are derived from them, and pages can import both. Nothing here touches the database.
 */
import { z } from "zod";
import { COUNTRY_KEYS } from "../src/lib/countries.ts";

export const LIST_LIMIT = 100;
export const TOP_LIMIT = 10;

const id = z.uuid();
const text = z.string().trim().min(1).max(500);
const optional = text.nullable().default(null);
const time = z.iso.datetime();
const day = z.iso.date();
const email = z.string().trim().toLowerCase().pipe(z.email());
const web = z.url({ protocol: /^https?$/ });

// Companies

export const RELATIONSHIPS = {
  prospect: [
    "new",
    "research",
    "qualified",
    "contact",
    "ready",
    "contacted",
    "replied",
    "meeting",
    "won",
    "lost",
    "not_a_fit",
  ],
  client: ["onboarding", "active", "paused", "ended"],
  partner: ["active", "ended"],
} as const;
/** These close a relationship. A new one can start later. */
export const CLOSING: readonly string[] = ["won", "lost", "ended"];

const nextStepOn = day.nullable().optional();
/** What the company is to us. It is not part of what the company is. */
export const RelationshipInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("prospect"),
    status: z.enum(RELATIONSHIPS.prospect),
    nextStepOn,
  }),
  z.strictObject({
    kind: z.literal("client"),
    status: z.enum(RELATIONSHIPS.client),
    nextStepOn,
  }),
  z.strictObject({
    kind: z.literal("partner"),
    status: z.enum(RELATIONSHIPS.partner),
    nextStepOn,
  }),
]);
export type RelationshipInput = z.infer<typeof RelationshipInput>;

export const Relationship = z.object({
  id,
  kind: z.enum(["prospect", "client", "partner"]),
  status: z.string(),
  nextStepOn: day.nullable(),
  startedOn: day,
  endedOn: day.nullable(),
});
export type Relationship = z.infer<typeof Relationship>;

const country = z.enum(COUNTRY_KEYS);

const companyFields = {
  country: country.default("CA"),
  segment: optional,
  activity: optional,
  locations: z.int().positive().nullable().default(null),
  phone: optional,
  website: web.nullable().default(null),
  email: email.nullable().default(null),
  address: optional,
  city: optional,
  province: optional,
  latitude: z.number().min(-90).max(90).nullable().default(null),
  longitude: z.number().min(-180).max(180).nullable().default(null),
};

export const CompanyCreate = z.strictObject({
  name: text,
  ...companyFields,
  relationship: RelationshipInput.optional(),
});
export type CompanyCreate = z.infer<typeof CompanyCreate>;

/** Leaves out what stays the same. Null clears a field. */
export const CompanyUpdate = partial({ name: text, ...companyFields }).extend({
  relationship: RelationshipInput.optional(),
  deleted: z.boolean().optional(),
});
export type CompanyUpdate = z.infer<typeof CompanyUpdate>;

export const Company = z.object({
  id,
  name: z.string(),
  country,
  segment: z.string().nullable(),
  activity: z.string().nullable(),
  locations: z.number().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  province: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  createdAt: time,
  updatedAt: time,
  deletedAt: time.nullable(),
});
export type Company = z.infer<typeof Company>;

const whole = (standard: number, max: number) =>
  z.coerce.number().int().min(0).max(max).default(standard);
export const CompanyQuery = z.strictObject({
  search: z.string().trim().optional(),
  segment: z.string().optional(),
  country: country.optional(),
  province: z.string().optional(),
  relationship: z.enum(["prospect", "client", "partner"]).optional(),
  status: z.string().optional(),
  limit: whole(50, 200),
  offset: whole(0, 10_000_000),
});
export type CompanyQuery = z.infer<typeof CompanyQuery>;

export const CompanyPage = z.object({
  items: z.array(Company),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
});
export type CompanyPage = z.infer<typeof CompanyPage>;

// Contacts

export const CASL_BASES = [
  "none_recorded",
  "published_address_unverified",
  "published_address_verified",
  "existing_business_relationship",
  "express_consent",
] as const;

const contactFields = {
  title: optional,
  email: email.nullable().default(null),
  phone: optional,
  /** The page that names them, or how a person learned the details. */
  source: text,
  collectedAt: time.nullable().default(null),
  caslBasis: z.enum(CASL_BASES).default("none_recorded"),
  caslEvidenceNote: optional,
  caslEvidenceUrl: web.nullable().default(null),
  unsubscribedAt: time.nullable().default(null),
  suppressed: z.boolean().default(false),
};
export const ContactCreate = z.strictObject({ name: text, ...contactFields });
export type ContactCreate = z.infer<typeof ContactCreate>;
export const ContactUpdate = partial({ name: text, ...contactFields }).extend({
  deleted: z.boolean().optional(),
});
export type ContactUpdate = z.infer<typeof ContactUpdate>;

/**
 * The evidence for whether somebody may be emailed, and never a verdict. A published address is
 * not permission.
 */
export const Contact = z.object({
  id,
  companyId: id,
  name: z.string(),
  title: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  source: z.string(),
  collectedAt: time.nullable(),
  caslBasis: z.enum(CASL_BASES),
  caslEvidenceNote: z.string().nullable(),
  caslEvidenceUrl: z.string().nullable(),
  unsubscribedAt: time.nullable(),
  /** Also true when the address is on the organization's do-not-email list. */
  suppressed: z.boolean(),
  createdAt: time,
  updatedAt: time,
  deletedAt: time.nullable(),
});
export type Contact = z.infer<typeof Contact>;

// Prospect lists

export const ListCreate = z.discriminatedUnion("type", [
  /** Gives the day's list, and makes it the first time. */
  z.strictObject({ type: z.literal("daily"), listDate: day }),
  z.strictObject({ type: z.literal("custom"), name: text }),
]);
export type ListCreate = z.infer<typeof ListCreate>;

export const EntryInput = z.strictObject({
  companyId: id,
  isTop10Selected: z.boolean().default(false),
  rank: z.int().positive().nullable().default(null),
});
export type EntryInput = z.infer<typeof EntryInput>;
export const EntryUpdate = z.strictObject({
  isTop10Selected: z.boolean(),
  rank: z.int().positive().nullable().default(null),
});
export type EntryUpdate = z.infer<typeof EntryUpdate>;

export const ProspectList = z.object({
  id,
  name: z.string(),
  type: z.enum(["daily", "custom"]),
  listDate: day.nullable(),
  maxCompanies: z.number().nullable(),
  maxTop: z.number(),
  entries: z.array(
    z.object({
      company: Company,
      isTop10Selected: z.boolean(),
      rank: z.number().nullable(),
    }),
  ),
});
export type ProspectList = z.infer<typeof ProspectList>;

/** One company with everything the profile needs. */
export const CompanyDetail = Company.extend({
  relationships: z.array(Relationship),
  contacts: z.array(Contact),
  lists: z.array(
    z.object({ id, name: z.string(), isTop10Selected: z.boolean() }),
  ),
});
export type CompanyDetail = z.infer<typeof CompanyDetail>;

/** Every field may be left out, and one left out gets no default. */
function partial<T extends z.ZodRawShape>(shape: T) {
  const plain = Object.fromEntries(
    Object.entries(shape).map(([key, field]) => [
      key,
      field instanceof z.ZodDefault ? field.unwrap() : field,
    ]),
  ) as {
    [K in keyof T]: T[K] extends z.ZodDefault<infer Inner> ? Inner : T[K];
  };
  return z.strictObject(plain).partial();
}
