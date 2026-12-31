import assert from "node:assert/strict";
import { test } from "node:test";
import { findBusinesses } from "../reader/find.ts";
import { nameOf, readLead } from "../reader/lead.ts";
import type { Business } from "../reader/model.ts";
import { checkUrl, Unavailable, type Web } from "../reader/web.ts";

const business: Business = {
  name: "Quillmont Beds",
  website: "https://quillmont.example",
  phone: null,
  city: "Larkfield",
  country: "AU",
  locations: 1,
  source: "https://directory.example/1",
};
/** A website made of these pages. */
const web = (pages: Record<string, string>) =>
  ({
    read: async (url: string) => {
      const body = pages[new URL(url).pathname];
      return {
        url,
        status: body ? 200 : 404,
        type: "text/html",
        body: body ?? "",
      };
    },
  }) as Web;

const HOME = `<title>Quillmont Beds | Sleep well</title><script>fbq('init','1')</script><a href="/about-us">About us</a><a href="/our-team">Our team</a><a href="tel:+61 7 5550 0100">Call</a><p>Harriet Vale</p><p>Founder</p>`;

test("a lead has the person, the phone and reasons with their pages", async () => {
  const lead = await readLead(
    web({
      "/": HOME,
      "/our-team":
        "<h3>Dana Whitlock</h3><p>Sales Assistant</p><h3>Marlow Finch</h3><p>Owner</p>",
    }),
    business,
    "home",
  );
  assert.equal(lead.person, "Marlow Finch");
  assert.equal(lead.title, "Owner");
  assert.equal(lead.phone, "+61 7 5550 0100");
  assert.equal(lead.score, 35);
  assert.deepEqual(
    lead.why.map(({ url }) => new URL(url).pathname),
    ["/our-team", "/"],
  );
  assert.match(lead.call, /^Hi, is Marlow Finch there\?/);
});

test("nobody is made up: products and customers on the home page are not people", async () => {
  const lead = await readLead(
    web({
      "/": HOME,
      "/about-us":
        "<p>Pendant Lights</p><p>Manager</p><p>Quillmont Beds</p><p>Owner</p>",
    }),
    business,
    "home",
  );
  assert.equal(lead.person, null);
  assert.equal(lead.message, null);
  assert.match(lead.call, /who looks after your marketing/);
});

test("a site that cannot be read is said to be so", async () => {
  await assert.rejects(readLead(web({}), business, "home"), Unavailable);
  await assert.rejects(
    readLead(web({ "/": "<p>This domain is for sale</p>" }), business, "home"),
    /parked/,
  );
  await assert.rejects(
    readLead(
      web({}),
      { ...business, website: "https://facebook.com/quillmont" },
      null,
    ),
    /own website/,
  );
});

test("private addresses are never read", () => {
  for (const url of [
    "http://127.0.0.1",
    "http://169.254.169.254/latest",
    "http://[::1]",
    "http://localhost",
    "file:///etc/passwd",
    "http://quillmont.example:8080",
  ])
    assert.throws(() => checkUrl(new URL(url)), Unavailable);
});

test("a pasted site is named after itself", () => {
  assert.equal(
    nameOf({ title: "Beds & mattresses | Quillmont" }, "quillmont.example"),
    "Quillmont",
  );
  assert.equal(
    nameOf({ title: "Home" }, "quillmont.example"),
    "quillmont.example",
  );
});

const answers = (...list: unknown[]) =>
  (async () => {
    const next = list.shift();
    return next ? Response.json(next) : new Response("", { status: 504 });
  }) as typeof fetch;
const place = [{ lat: "-27.4", lon: "153", name: "Larkfield" }];
const shop = (id: number, website: string) => ({
  type: "node",
  id,
  tags: { name: `Shop ${id}`, website },
});

test("one business for each website, without chains or shared sites", async () => {
  const chain = Array.from({ length: 11 }, (_, i) =>
    shop(i + 10, "https://bigchain.example"),
  );
  const { businesses } = await findBusinesses(
    "home",
    "Larkfield",
    "AU",
    answers(place, {
      elements: [
        shop(1, "quillmont.example"),
        shop(2, "https://www.quillmont.example/x"),
        shop(3, "https://instagram.com/x"),
        ...chain,
      ],
    }),
  );
  assert.deepEqual(
    businesses.map(({ name, website, locations }) => [
      name,
      website,
      locations,
    ]),
    [["Shop 1", "https://quillmont.example", 2]],
  );
});

test("a busy directory is asked again, and is never taken for an empty one", async () => {
  const found = await findBusinesses(
    "home",
    "Larkfield",
    "AU",
    answers(
      place,
      null,
      { elements: [], remark: "timed out" },
      { elements: [shop(1, "quillmont.example")] },
    ),
    0,
  );
  assert.equal(found.businesses.length, 1);
  await assert.rejects(
    findBusinesses("home", "Larkfield", "AU", answers(place), 0),
    /busy/,
  );
  await assert.rejects(
    findBusinesses("home", "Nowhere", "AU", answers([])),
    /No town called/,
  );
});
