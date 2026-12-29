import assert from "node:assert/strict";
import { test } from "node:test";
import { makeEdition } from "./edition.ts";
import { sampleLog } from "./sample.ts";

test("the sample fills every part of the page", () => {
  const today = "2027-01-15";
  const { events, pipelines, articles } = sampleLog(today);
  const paper = makeEdition(events, pipelines, articles, "week", today);
  assert.equal(paper.headline, "Saltmarsh Swim is now a client");
  assert.equal(paper.stories.length, 6);
  assert.equal(paper.news.length, 3);
  assert.ok(paper.waiting.length && paper.next.length);
});
