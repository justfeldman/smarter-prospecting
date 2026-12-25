import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ownership } from "@/types/ownership";
import { summariseOwnership } from "./ownership.ts";

const none: Ownership = {
  ownership: "unknown",
  parentName: null,
  isManual: false,
  note: null,
  decidedAt: null,
  checkedAt: null,
  checkedOwnership: null,
  checkedParentName: null,
  confidence: null,
  reason: null,
  evidence: [],
  sources: [],
  isChecking: false,
  error: null,
};

test("unknown says whether anyone has looked", () => {
  assert.equal(summariseOwnership(none), "Unknown, not checked yet");
  assert.equal(
    summariseOwnership({ ...none, checkedAt: "2026-12-25T00:00:00Z" }),
    "Unknown",
  );
  assert.equal(
    summariseOwnership({ ...none, error: "x" }),
    "Unknown, last check failed",
  );
});

test("a correction is marked as one", () => {
  assert.equal(
    summariseOwnership({
      ...none,
      ownership: "part_of_group",
      parentName: "Osprey",
      isManual: true,
    }),
    "Part of larger group: Osprey, set by you",
  );
});
