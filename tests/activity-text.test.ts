// tests/activity-text.test.ts — offline tests for the plain names in the activity log.
import assert from "node:assert/strict";
import { test } from "node:test";
import { plainMessage, stepLabel } from "../lib/activity-text.ts";

test("steps read as plain words, and an attempt never reads as done", () => {
  assert.equal(stepLabel("send_start", "success"), "Sending started");
  assert.equal(stepLabel("approve", "success"), "Approved");
  assert.equal(stepLabel("approve", "blocked"), "Approve");
  assert.equal(stepLabel("decision_alert", "success"), "Salesperson emailed");
  assert.equal(stepLabel("decision_alert", "failure"), "Email the salesperson");
  assert.equal(stepLabel("brand_new_step", "success"), "Brand new step");
});
test("sections and versions are named properly, and other messages stay the same", () => {
  assert.equal(plainMessage("Section edited: proposed_solution (version 6)"), "Proposed Solution, Version 6");
  assert.equal(plainMessage("Proposal approved at revision 3"), "Proposal approved");
  assert.equal(plainMessage("The PDF was created"), "The PDF was created");
});
