import assert from "node:assert/strict";
import { test } from "node:test";
import { countThemes } from "./themes.ts";
import {
  dateIn,
  findByName,
  followUpFor,
  understand,
  whatIn,
} from "./understand.ts";

// A Tuesday.
const TODAY = "2026-12-29";
const named = (...names: string[]) => names.map((name) => ({ id: name, name }));
const known = named(
  "Harbour Med Spa & Laser",
  "Bright Gym Pty Ltd",
  "Bedrockery",
  "Sunny Skin and Body",
);
const others = named("Northwind Shoes", "Budget", "Harbour Med", "Quillmont");

test("tells what happened", () => {
  for (const [text, what] of [
    ["Called them, went to voicemail", "noAnswer"],
    ["Rang and they didn’t pick up", "noAnswer"],
    ["Spoke to Kim, too expensive right now", "later"],
    ["She said no budget until March", "later"],
    ["They said no.", "no"],
    ["not really interested", "no"],
    ["they signed with another agency", "no"],
    ["they signed up", "client"],
    ["they want a demo", "interested"],
    ["demo on Thursday", "meeting"],
    ["booked a meeting with the owner", "meeting"],
    ["wrote back asking about price", "interested"],
    ["talked for ten minutes", "call"],
    ["emailed the owner", "email"],
    ["sent them a DM on insta", "dm"],
    ["DM’d the owner and she replied", "interested"],
    ["the first video is nearly done", "note"],
  ])
    assert.equal(whatIn(text).what, what, text);
  assert.equal(whatIn("Called, they want a demo").byPhone, true);
  assert.equal(whatIn("They want a demo").byPhone, false);
});

test("finds the day that was named", () => {
  for (const [text, date] of [
    ["demo Thursday", "2026-12-31"],
    ["on Tuesday", "2027-01-05"],
    ["we spoke last Monday", null],
    ["tomorrow", "2026-12-30"],
    ["in two weeks", "2027-01-12"],
    ["in a couple of days", "2026-12-31"],
    ["next week", "2027-01-04"],
    ["try again in February", "2027-02-01"],
    ["until March 15th", "2027-03-15"],
    ["15 Jan", "2027-01-15"],
    ["they may call", null],
    ["February 31", null],
  ] as const)
    assert.equal(dateIn(text, TODAY), date, text);
  assert.equal(followUpFor("later", "too busy", TODAY), "2027-01-28");
  assert.equal(followUpFor("no", "not interested, maybe Friday", TODAY), null);
});

const read = (text: string) =>
  understand(text, known, others).map(({ company, what, text }) => [
    company?.name ?? null,
    what,
    text,
  ]);

test("files each business on its own", () => {
  assert.deepEqual(
    read(
      "Called Harbour Med Spa, too expensive, try again in February. Bright gym booked a demo for Thursday",
    ),
    [
      [
        "Harbour Med Spa & Laser",
        "later",
        "Called Harbour Med Spa, too expensive, try again in February.",
      ],
      [
        "Bright Gym Pty Ltd",
        "meeting",
        "Bright gym booked a demo for Thursday",
      ],
    ],
  );
  // Speech has no full stops, and splits and misspells names.
  assert.deepEqual(
    read("called bright gym no answer then bed rockery wants a demo").map(
      ([name, what]) => [name, what],
    ),
    [
      ["Bright Gym Pty Ltd", "noAnswer"],
      ["Bedrockery", "interested"],
    ],
  );
  assert.equal(read("Harber Med Spa and Laser signed up")[0][0], known[0].name);
  // A name with "and" in it is not cut in two.
  assert.deepEqual(
    read("Sunny Skin & Body replied, Northwind Shoes said no thanks").map(
      ([name, what]) => [name, what],
    ),
    [
      ["Sunny Skin and Body", "interested"],
      ["Northwind Shoes", "no"],
    ],
  );
});

test("asks when it is not sure", () => {
  const [entry, ...rest] = understand("quillmont has no budget", known, others);
  assert.deepEqual(rest, []);
  assert.equal(entry.company, null);
  assert.deepEqual(
    entry.choices.map(({ name }) => name),
    ["Quillmont"],
  );
  const two = [
    { id: "1", name: "Bright Gym" },
    { id: "2", name: "Bright Gym" },
  ];
  const [twice] = understand("Bright Gym replied", two, []);
  assert.equal(twice.company, null);
  assert.equal(twice.choices.length, 2);
  assert.deepEqual(
    understand("they want a demo", known, others)[0].choices,
    [],
  );
  assert.deepEqual(
    findByName("harbour", known, others).map(({ name }) => name),
    ["Harbour Med Spa & Laser", "Harbour Med"],
  );
});

test("counts what they tell us once for each business", () => {
  const event = (companyId: string, kind: string, text: string) => ({
    companyId,
    kind,
    text,
  });
  assert.deepEqual(
    countThemes(
      [
        event("a", "call", "Too expensive"),
        event("a", "reply", "Still no budget"),
        event("b", "reply", "What does it cost?"),
        event("c", "email", "Cheaper video ads"),
        event("c", "reply", "They have an agency"),
      ],
      new Map([
        ["a", "medspa"],
        ["b", "medspa"],
      ]),
    ),
    [
      {
        name: "Price or budget",
        companies: 2,
        mostly: "Med spas and aesthetics",
      },
      { name: "They have somebody already", companies: 1, mostly: null },
    ],
  );
});
