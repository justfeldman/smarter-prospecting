import assert from "node:assert/strict";
import { test } from "node:test";
import { readable } from "./seniority.ts";

test("capitals become ordinary letters, and the rest stays as written", () => {
  const titles = {
    "CEO & FOUNDER": "CEO & Founder",
    "OWNER/DIRECTOR/REGISTERED NURSE": "Owner/Director/Registered Nurse",
    "DIRECTOR OF WOMEN'S ENGAGEMENT": "Director of Women's Engagement",
    "CO-FOUNDER, CHIEF ÉTHIQUE OFFICER": "Co-Founder, Chief Éthique Officer",
    CEO: "CEO",
    "Head of IT and SEO": "Head of IT and SEO",
  };
  for (const [raw, neat] of Object.entries(titles))
    assert.equal(readable(raw), neat);
  assert.equal(readable(null), null);
});
