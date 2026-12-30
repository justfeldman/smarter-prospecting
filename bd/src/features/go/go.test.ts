import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNTRIES, COUNTRY_KEYS } from "../../lib/countries.ts";
import type { Sender } from "../../data/model.ts";
import { clockAt, mayCall, zoneOf } from "./hours.ts";
import { openingOf } from "./opening.ts";

test("knows a clock for every region", () => {
  for (const country of COUNTRY_KEYS)
    for (const province of Object.keys(COUNTRIES[country].regions))
      assert.ok(
        clockAt(zoneOf({ country, province })!, new Date()).time,
        `${country} ${province}`,
      );
  assert.equal(zoneOf({ country: "CA", province: null }), null);
});

test("calls only in working hours where they are", () => {
  // Tuesday evening in Toronto, afternoon in Vancouver, Wednesday morning in Sydney.
  const now = new Date("2026-12-29T23:30:00Z");
  assert.deepEqual(clockAt("America/Toronto", now), {
    time: "18:30",
    isOffice: false,
  });
  assert.equal(mayCall("America/Vancouver", now), true);
  assert.equal(mayCall("Australia/Sydney", now), true);
  assert.equal(mayCall(null, now), true);
  // Friday in Vancouver is Saturday in Sydney.
  assert.equal(
    mayCall("Australia/Sydney", new Date("2027-01-08T23:30:00Z")),
    false,
  );
});

test("the first words say only what we know", () => {
  const sender = { name: "Kit Sample", business: "Sample Studio" } as Sender;
  const store = { segment: "store" } as const;
  assert.match(
    openingOf(store, "Dana Whitlock", sender, undefined),
    /^Hi, is Dana Whitlock there\?\nHi Dana, it’s Kit from Sample Studio\. We turn footage/,
  );
  assert.match(
    openingOf(store, null, null, { id: "1", at: "", kind: "email", text: "" }),
    /^Hi, who looks after your marketing\?\nHi\. I sent you an email/,
  );
});
