import assert from "node:assert/strict";
import { test } from "node:test";
import { seniority } from "../../data/seniority.ts";
import {
  findPeople,
  isJobTitle,
  parsePage,
  personName,
  refusesEmail,
} from "./extract.ts";
import { findEvidence } from "../fit/evidence.ts";
import { namesCompany } from "./names.ts";
import {
  checkUrl,
  isPublicAddress,
  type Page,
  Unavailable,
  type Web,
} from "./web.ts";
import { checkWebsite, readDate, researchWebsite } from "./website.ts";

const people = (html: string) =>
  findPeople(parsePage(html, "https://quillmont.example/team")).map(
    ({ name, title, email }) => [name, title, email],
  );

test("reads people with their titles", () => {
  assert.deepEqual(
    people(`<div><h3>Dana Whitlock, CPA</h3><p>Operations Manager</p>
        <a href="mailto:dwhitlock@quillmont.example">Email</a></div>
      <div><h3>RAFI O'DELL</h3><p>President &amp; CEO</p></div>
      <p>Mira Delacourt - VP, Finance</p><p>Controller: Sam Peverell</p>
      <p>Write to mira@quillmont.example</p>`),
    [
      ["Dana Whitlock", "Operations Manager", "dwhitlock@quillmont.example"],
      ["Rafi O'Dell", "President & CEO", null],
      ["Mira Delacourt", "VP, Finance", "mira@quillmont.example"],
      ["Sam Peverell", "Controller", null],
    ],
  );
});

test("reads a title that ends in two capitalised words as a title", () => {
  assert.deepEqual(
    people(`<p>Dana Whitlock</p><p>Sales Manager - Conveyor Belting</p>`),
    [["Dana Whitlock", "Sales Manager - Conveyor Belting", null]],
  );
});

test("does not take customers, places or headings for staff", () => {
  for (const html of [
    `<h2>What our customers say</h2><p>Great work.</p><p>Dana Whitlock</p><p>Owner</p>`,
    `<p>Dana Whitlock</p><p>Birch Pipe Company, Operations Manager</p>`,
    `<p>Andre Birch, CEO Birch</p>`,
    `<p>Czech Republic</p><p>Head of Sales</p>`,
    `<p>Customer Service</p><p>Manager</p>`,
    `<p>Dana Whitlock</p><p>Our manager will call you back.</p>`,
  ]) {
    assert.deepEqual(people(html), [], html);
  }
  assert.equal(personName("Quality Control"), null);
  assert.equal(isJobTitle("Contact our sales manager"), false);
});

test("ranks who can decide", () => {
  assert.deepEqual(
    ["Owner", "Head of Growth", "VP, Marketing", "Sales Manager", null].map(
      seniority,
    ),
    [1, 2, 2, 3, 3],
  );
});

test("sees ad tags, accounts and words, and says where", () => {
  const url = "https://quillmont.example/";
  const see = (html: string) =>
    findEvidence(html, parsePage(html, url).lines, url).map(
      ({ kind, quote }) => [kind, quote],
    );
  assert.deepEqual(
    see(`<script>fbq('init', '1');gtag('config', "AW-123456789")</script>
      <a href="https://www.instagram.com/quillmont/">Instagram</a>
      <a href="/cart">Cart</a><p>Save 20% off this week</p>`),
    [
      ["metaTag", "fbq('init"],
      ["googleAds", '"AW-123456789'],
      ["instagram", "instagram.com/quillmont"],
      ["shop", 'href="/cart'],
      ["offers", "Save 20% off this week"],
    ],
  );
  assert.deepEqual(
    see(`<a href="https://www.instagram.com/p/abc">A post</a>
      <a href="https://www.facebook.com/quillmont">Facebook</a><p>Our products are 100% cotton.</p>`),
    [],
  );
  assert.deepEqual(see("<p>We run paid social for growing brands.</p>"), [
    ["paidSocial", "We run paid social for growing brands."],
  ]);
});

test("reads refusals of marketing email", () => {
  assert.ok(refusesEmail(["We do not accept unsolicited commercial email."]));
  assert.equal(refusesEmail(["No unsolicited resumes from agencies."]), null);
  assert.ok(refusesEmail(["No spam please."]));
  assert.equal(refusesEmail(["No spam. Unsubscribe anytime."]), null);
});

test("knows the company by its name", () => {
  assert.ok(namesCompany("Welcome to QuillMont", "Quill Mont Packaging Inc."));
  assert.ok(namesCompany("ABX is a distributor", "A B X Supplies"));
  assert.ok(!namesCompany("Canadian steel", "Canadian Birch Metals"));
});

test("reads dates only when they are written", () => {
  assert.equal(readDate("Posted March 3rd, 2026"), "2026-03-03");
  assert.equal(readDate("3 Mar 2026"), "2026-03-03");
  assert.equal(readDate("March 2026"), null);
});

test("refuses private addresses", () => {
  for (const address of [
    "127.0.0.1",
    "10.1.2.3",
    "192.168.1.1",
    "169.254.169.254",
    "::1",
    "fd00::1",
    "::ffff:10.0.0.1",
    "64:ff9b::a00:1",
    "2002:a00:1::",
    "x",
  ])
    assert.equal(isPublicAddress(address), false, address);
  for (const address of ["8.8.8.8", "2606:4700::1111"])
    assert.equal(isPublicAddress(address), true, address);
  for (const url of [
    "http://localhost/",
    "http://router/",
    "http://nas.local/",
    "http://192.168.0.1/",
    "http://2130706433/",
    "http://[::1]/",
    "https://a.example:8080/",
    "ftp://a.example/",
    "https://u:p@a.example/",
  ])
    assert.throws(() => checkUrl(new URL(url)), Unavailable, url);
  checkUrl(new URL("https://quillmont.example/"));
});

function site(pages: Record<string, string>): Web {
  return {
    read: async (url: string): Promise<Page> => {
      const body = pages[url];
      if (body === undefined)
        throw new Unavailable("The site could not be reached");
      return { url, status: 200, type: "text/html", body };
    },
  } as unknown as Web;
}

test("researches a site and says where each fact is", async () => {
  const home = "https://quillmont.example/";
  const found = await researchWebsite(
    site({
      [home]: `<title>Quillmont Packaging</title><a href="/about">About</a><a href="/news">News</a>
        <a href="https://other.example/team">Team</a>`,
      [`${home}about`]: `<p>Quillmont Packaging has supplied boxes and tape to small shops across the region since 1988.</p>
        <a href="/our-team">Our team</a>`,
      [`${home}our-team`]: `<p>Dana Whitlock</p><p>Owner</p>`,
      [`${home}news`]: `<p>May 4, 2026</p><a href="/news/1">Quillmont opens a second warehouse</a>
        <p>June 1, 2019</p><a href="/news/2">Quillmont wins an award for boxes</a>`,
    }),
    home,
    "Quillmont Packaging Ltd.",
    new Date("2026-12-28"),
  );
  assert.deepEqual(found.people, [
    {
      name: "Dana Whitlock",
      title: "Owner",
      email: null,
      url: `${home}our-team`,
    },
  ]);
  assert.equal(found.about?.url, `${home}about`);
  assert.deepEqual(found.news, [
    {
      title: "Quillmont opens a second warehouse",
      url: `${home}news/1`,
      date: "2026-05-04",
    },
  ]);
  assert.equal(found.namesCompany, true);
  assert.equal(found.movedTo, null);
  assert.equal(found.pages.length, 4);
  assert.deepEqual(found.evidence, []);
  // A quick check reads the home page alone, and notices when it is somebody else's.
  const [wrong] = await checkWebsite(
    site({ [home]: "<p>Welcome to Birch Pipe</p>" }),
    home,
    "Tallis Shoes",
  );
  assert.equal(wrong.kind, "unnamed");
});

test("a site that cannot be read is not an empty one", async () => {
  await assert.rejects(
    researchWebsite(site({}), "http://quillmont.example", "Quillmont"),
    Unavailable,
  );
  await assert.rejects(
    researchWebsite(
      site({ "https://quillmont.example": "<p>This domain is for sale</p>" }),
      "http://quillmont.example",
      "Quillmont",
    ),
    /parked/,
  );
});
