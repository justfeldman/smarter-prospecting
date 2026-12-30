import assert from "node:assert/strict";
import { test } from "node:test";
import { fits } from "./search.ts";

test("finds every typed word in any order, whatever the accents", () => {
  const text = "Café Quillmont Gyms and studios Montréal QC Ana O’Sample";
  for (const typed of ["", " ", "quill", "montreal cafe", "osample, qc"])
    assert.ok(fits(text, typed), typed);
  assert.ok(!fits(text, "quillmont toronto"));
});
