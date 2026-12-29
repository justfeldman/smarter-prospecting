import assert from "node:assert/strict";
import { test } from "node:test";
import type { Company, Contact, Pipeline, Sender } from "../../data/model.ts";
import { matchNews } from "./match.ts";
import { type Article, parseFeed, parseWorld } from "./sources.ts";
import { type NewsItem, suggest } from "./suggest.ts";
import { topicOf } from "./topics.ts";

const NOW = new Date("2027-01-10T12:00:00Z");
const feed = {
  name: "Sample News",
  url: "https://news.example/feed",
  country: "AU",
} as const;

test("reads feeds, and never makes up a date", () => {
  const xml = `<rss><channel>
    <item><title>Quillmont &amp;amp; Co opens</title><link>https://news.example/1</link>
      <pubDate>Fri, 08 Jan 2027 09:00:00 GMT</pubDate>
      <description><![CDATA[<p>First.</p><p>Second.</p>]]></description></item>
    <item><title>From tomorrow</title><link>https://news.example/2</link>
      <pubDate>Fri, 08 Jan 2028 09:00:00 GMT</pubDate></item>
    <item><title>No date</title><link>https://news.example/3</link></item>
    <item><title>Bad link</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const articles = parseFeed(xml, feed, NOW);
  assert.deepEqual(
    articles.map(({ title, text, publishedOn }) => [title, text, publishedOn]),
    [
      ["Quillmont & Co opens", "First. Second.", "2027-01-08"],
      ["From tomorrow", "", null],
      ["No date", "", null],
    ],
  );
  const line = (more: object) =>
    JSON.stringify({
      lang: "en",
      url: "https://a.com.au/1",
      domain: "a.com.au",
      date: "2027-01-09T00:00:00Z",
      title: "Hello",
      ...more,
    });
  const world = parseWorld(
    [line({}), line({ lang: "fr" }), 'broken "en"', line({ title: "" })].join(
      "\n",
    ),
  );
  assert.equal(world.length, 1);
  assert.equal(world[0].country, "AU");
  assert.equal(world[0].publishedOn, null, "it only says when it was seen");
});

const company = (name: string, more: Partial<Company> = {}): Company => ({
  id: name,
  name,
  country: "AU",
  segment: "store",
  activity: null,
  locations: 1,
  phone: null,
  website: `https://${name.toLowerCase().replace(/\W/g, "")}.example`,
  email: `hello@${name.toLowerCase().replace(/\W/g, "")}.example`,
  address: "",
  city: "Ballarat",
  province: "VIC",
  lng: 0,
  lat: 0,
  ...more,
});
const article = (
  title: string,
  text = "",
  more: Partial<Article> = {},
): Article => ({
  url: `https://news.example/${title}`,
  title,
  text,
  publisher: "Sample News",
  publishedOn: null,
  seenOn: "2027-01-09",
  country: null,
  ...more,
});
const ORDINARY = new Set(
  "bright little shop bloom black swan the and new vista".split(" "),
);

test("credits news only when more than an ordinary name fits", () => {
  const names = (companies: Company[], ...articles: Article[]) =>
    matchNews(articles, companies, ORDINARY).map((m) => m.company.name);
  const quill = company("Quillmont Outfitters");
  assert.deepEqual(
    names(
      [quill],
      article("x", "Today Quillmont Outfitters of Ballarat grew."),
    ),
    ["Quillmont Outfitters"],
  );
  assert.deepEqual(
    names([quill], article("x", "Today Quillmont Outfitters grew.")),
    [],
    "it could be anywhere",
  );
  assert.deepEqual(
    names([quill], article("x", "See quillmontoutfitters.example for more.")),
    ["Quillmont Outfitters"],
  );
  const bloom = company("Bloom");
  assert.deepEqual(
    names([bloom], article("x", "Flowers in Ballarat: Bloom is here.")),
    [],
    "one ordinary word",
  );
  const swan = company("Black Swan");
  assert.deepEqual(
    names([swan], article("x", "A Black Swan event hit Ballarat.")),
    [],
    "only ordinary words",
  );
  const vista = company("Quillmont Vista");
  assert.deepEqual(
    names(
      [vista],
      article(
        "x",
        "He was moved last night from Quillmont Vista Hospital in Ballarat.",
      ),
    ),
    [],
    "a longer name",
  );
  assert.deepEqual(
    names([vista], article("x", "the quillmont vista in Ballarat")),
    [],
    "names have capitals",
  );
  assert.deepEqual(
    names(
      [company("PointFour")],
      article("x", "PointFour grew.", { country: "AU" }),
    ),
    ["PointFour"],
  );
  const video = company("Quillmont Vista", {
    website: "https://video.example",
  });
  assert.deepEqual(
    names([video], article("x", "Watch it on video.example today.")),
    [],
    "not their own site",
  );
  assert.deepEqual(
    names(
      [quill],
      article("x", "All of quillmontoutfitters.example", {
        url: "https://quillmontoutfitters.example/a",
      }),
    ),
    [],
    "their own page is not news",
  );
  const [inText] = matchNews(
    [article("Ten shops", "Quillmont Outfitters of Ballarat is one.")],
    [quill],
    ORDINARY,
  );
  assert.equal(inText.isSubject, false);
  // The same story in two papers counts once.
  const story = article("Quillmont Outfitters grows", "In Ballarat.");
  assert.deepEqual(
    names([quill], story, { ...story, url: "https://b.example" }),
    ["Quillmont Outfitters"],
  );
});

test("sorts news, with trouble before anything else", () => {
  assert.equal(topicOf("Quillmont opens in Perth", ""), "opening");
  assert.equal(topicOf("Quillmont closes its new store", ""), "trouble");
  assert.equal(topicOf("Quillmont appoints a marketing head", ""), "people");
  assert.equal(topicOf("A day at Quillmont", ""), "other");
});

test("suggests an email only when the news and the company allow it", () => {
  const quill = company("Quillmont Outfitters");
  const sender: Sender = {
    name: "Kit",
    email: "kit@us.example",
    business: "Us",
    address: "1 Sample St",
  };
  const item: NewsItem = {
    id: "1",
    companyId: quill.id,
    company: quill.name,
    url: "https://news.example",
    title: "Quillmont opens {company} in Perth",
    publisher: "Sample News",
    excerpt: "",
    publishedOn: "2027-01-08",
    seenOn: "2027-01-09",
    topic: "opening",
    matchedBy: "",
  };
  const ask = (
    more: Partial<NewsItem> = {},
    pipeline?: Partial<Pipeline>,
    last: string | null = null,
    contacts: Contact[] = [],
  ) =>
    suggest(
      { ...item, ...more },
      quill,
      contacts,
      undefined,
      pipeline &&
        ({ tries: 0, followUp: null, last: null, ...pipeline } as Pipeline),
      last,
      sender,
      "2027-01-10",
    );
  const why = (result: ReturnType<typeof ask>) =>
    "reason" in result ? result.reason : "email";
  const first = ask();
  assert.ok("email" in first);
  assert.equal(first.email.reason, "role");
  assert.match(
    first.email.draft.body,
    /“Quillmont opens \{company\} in Perth” \(Sample News\)/,
  );
  assert.match(first.email.draft.body, /no thanks/);
  assert.ok(
    !/\{(greeting|question|sender|headline|publisher)\}/.test(
      first.email.draft.body,
    ),
  );
  const client = ask({}, { stage: "client" });
  assert.ok("email" in client);
  assert.equal(client.email.reason, "known");
  assert.match(why(ask({ topic: "trouble" })), /Bad news/);
  assert.match(why(ask({ topic: "mention" })), /only mentions/);
  assert.match(why(ask({ topic: "other" })), /Nothing in it/);
  assert.match(why(ask({ publishedOn: "2026-11-01" })), /Too old/);
  assert.match(why(ask({}, { stage: "notFit" })), /not a fit/);
  assert.match(
    why(ask({}, { stage: "contacted", tries: 1, followUp: "2027-01-20" })),
    /Next try on 2027-01-20/,
  );
  assert.match(
    why(ask({}, { stage: "client" }, "2027-01-09T08:00:00Z")),
    /wrote to them since/,
  );
  assert.match(
    why(ask({}, undefined, null, [{ doNotEmail: true } as Contact])),
    /refuse/,
  );
});
