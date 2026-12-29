import type { Company, Contact, Sender } from "../../data/model.ts";
import type { Country } from "../../lib/countries.ts";
import { SEGMENTS } from "../../lib/segments.ts";

/** Words in braces are filled in for each company. */
export type Template = {
  name: string;
  use: string;
  subject: string;
  body: string;
};

export const SIGN_OFF = `{sender}
{business}
{address}

If you would rather not hear from me, reply "no thanks" and I will not write again.`;

/** One for each try, in order. */
export const TEMPLATES: Template[] = [
  {
    name: "First email",
    use: "The first time you write",
    subject: "A question about video ads at {company}",
    body: `Hi {greeting},

{question}

I ask because we have an engine that turns footage a business already has into short video ads, and learns from every round:

1. It finds the content performing best in your market, your industry and retail as a whole.
2. It searches your own library (Shade, Google Drive and so on) for the best clips.
3. It edits those clips into reels.
4. It puts them out as trial reels and measures which ones people respond to.
5. The strongest become your paid ads.

The winners then go back to the start and teach the engine what works for you, so each batch starts from a better place than the last.

Would 15 minutes next week be useful? I can show you how it would work with a few of your own clips.{local}

${SIGN_OFF}`,
  },
  {
    name: "Second email",
    use: "No answer after three days",
    subject: "Re: A question about video ads at {company}",
    body: `Hi {greeting},

A short follow-up. Most teams have hours of good footage that never becomes an ad, because finding and editing the right clips takes too long. That is the part we take over.

Is this something you handle, or is there someone better for me to ask?

${SIGN_OFF}`,
  },
  {
    name: "Third email",
    use: "Still no answer",
    subject: "A small test for {company}",
    body: `Hi {greeting},

If a call is too much for now, here is a smaller step: share one folder of footage and we will turn it into a few reels to try. You decide whether any of them are worth using.

Shall I send the details?

${SIGN_OFF}`,
  },
  {
    name: "Last email",
    use: "The last try, before you leave them alone",
    subject: "Closing the loop with {company}",
    body: `Hi {greeting},

I have not heard back, so I will not keep writing. If video ads move up your list later, reply to this email and we can pick it up from there.

Thank you for your time.

${SIGN_OFF}`,
  },
];

export const ANY_QUESTION =
  "Who makes your video ads now, and how often do you change them?";

/** What to add for a country, when there is something to say. */
const LOCAL: Partial<Record<Country, string>> = {
  AU: " My co-founder is moving to Australia, so you would have someone here to work with.",
};

export type Draft = { subject: string; body: string };

export function writeDraft(
  template: Template,
  company: Pick<Company, "name" | "segment" | "country">,
  contact: Pick<Contact, "name"> | null,
  sender: Sender | null,
): Draft {
  const words: Record<string, string> = {
    greeting: contact?.name.split(" ")[0] ?? `${company.name} team`,
    company: company.name,
    local: LOCAL[company.country] ?? "",
    question: SEGMENTS[company.segment].opener ?? ANY_QUESTION,
    sender: sender?.name ?? "[your name]",
    business: sender?.business ?? "[your business]",
    address: sender?.address ?? "[your mailing address]",
  };
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (all, word) => words[word] ?? all);
  return { subject: fill(template.subject), body: fill(template.body) };
}

/** Opens a new message in Gmail, filled in. Only the person can press Send there. */
export const gmailUrl = (to: string, { subject, body }: Draft) =>
  `https://mail.google.com/mail/?${new URLSearchParams({ view: "cm", fs: "1", to, su: subject, body })}`;

/** Why the law allows this email. A published address is not a reason by itself. */
export const REASONS = {
  role: "Their work address is published, and this is about their job",
  asked: "They asked for it or agreed to it",
  known: "We already do business together",
} as const;
export type Reason = keyof typeof REASONS;
