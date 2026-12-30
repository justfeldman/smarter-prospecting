import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pipeline } from "../../data/model.ts";
import type { OutreachEvent } from "../news/edition.ts";
import { centreOf } from "./notices.ts";

const event = (
  companyId: string,
  kind: OutreachEvent["kind"],
  at: string,
  text = "",
): OutreachEvent => ({
  companyId,
  company: companyId,
  city: null,
  at: `2026-12-${at}.000Z`,
  kind,
  text,
});
const replied = (followUp: string | null): Pipeline => ({
  stage: "replied",
  followUp,
  tries: 0,
  last: "reply",
});

test("tallies answers and who waits for us", () => {
  const centre = centreOf(
    [
      event("old", "email", "01T10:00:00"),
      event("old", "reply", "02T10:00:00", "Send prices"),
      event("ruled", "no", "20T10:00:00"),
      event("quiet", "email", "20T11:00:00"),
      event("won", "call", "27T10:00:00"),
      event("won", "reply", "27T10:00:01", "They signed up"),
      event("won", "client", "27T10:00:02"),
      event("lost", "email", "27T11:00:00"),
      // The status can be a moment ahead of the words.
      event("lost", "no", "28T10:00:00"),
      event("lost", "reply", "28T10:00:01", "No thanks"),
      event("later", "reply", "28T11:00:00", "Try in March"),
      event("new", "reply", "28T12:00:00", "Tell me more"),
      event("new", "meeting", "28T13:00:00"),
    ],
    {
      old: replied("2026-12-05"),
      later: replied("2027-03-01"),
      new: { ...replied(null), stage: "meeting", last: "meeting" },
    },
    "2026-12-28T10:30:00.000Z",
    "2026-12-29T00:00:00.000Z",
  );
  assert.deepEqual(
    centre.notices.map(({ companyId, kind, text }) => [companyId, kind, text]),
    [
      ["new", "meeting", ""],
      ["new", "reply", "Tell me more"],
      ["later", "reply", "Try in March"],
      ["lost", "no", "No thanks"],
      ["won", "client", "They signed up"],
      ["old", "reply", "Send prices"],
    ],
  );
  assert.equal(centre.unseen, 3);
  assert.deepEqual(centre.week, {
    talk: 0,
    reply: 2,
    meeting: 1,
    client: 1,
    no: 1,
  });
  assert.deepEqual([centre.answered, centre.contacted], [3, 4]);
  assert.deepEqual(
    centre.waiting.map(({ companyId }) => companyId),
    ["old"],
  );
});
