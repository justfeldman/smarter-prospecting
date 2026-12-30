import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pipeline, Stage } from "../../data/model.ts";
import { nextActionOf, stepOf } from "./steps.ts";

const company = { phone: "+61 2 5550 0101", email: null };
const at = (stage: Stage, last: Pipeline["last"] = null): Pipeline => ({
  stage,
  last,
  tries: 0,
  followUp: null,
});

test("a prospect is ready once we know whom to ask for and how to reach them", () => {
  assert.equal(stepOf(company, null, undefined, null), "research");
  const named = { hasDecisionMaker: true };
  assert.equal(stepOf(company, null, named, null), "ready");
  assert.equal(
    stepOf({ phone: null, email: null }, null, named, null),
    "research",
  );
  assert.equal(stepOf(company, at("research"), named, null), "research");
  assert.equal(stepOf(company, at("ready"), undefined, null), "ready");
});

test("a draft waits for approval until something passed between us", () => {
  const draft = { status: "draft" } as const;
  assert.equal(stepOf(company, null, undefined, draft), "draft");
  assert.equal(
    stepOf(company, at("contacted", "call"), undefined, draft),
    "contacted",
  );
});

test("a conversation is not the same as waiting", () => {
  assert.equal(
    stepOf(company, at("contacted", "talk"), undefined, null),
    "talking",
  );
  assert.equal(
    nextActionOf("contacted", { ...at("contacted", "email"), tries: 4 }),
    "Leave them alone for a while",
  );
});
