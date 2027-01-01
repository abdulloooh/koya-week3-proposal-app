// tests/status-text.test.ts — offline tests for the sentences about a proposal's status.
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeStatus, explainRefusal } from "../lib/status-text.ts";

const step = (decision: string) => ({ decision, created_at: "2027-01-01T04:43:00Z", profiles: { full_name: "Ada" } });

test("an approver whose proposal was withdrawn is told who, when and that the note is kept", () => {
  const text = explainRefusal("approve", "wrong_status", step("withdrawn"));
  assert.match(text, /Ada withdrew this proposal while you had it open \(1 Jan 2027, 05:43 WAT\)/);
  assert.match(text, /not saved.*note you typed is kept.*once it is submitted again/);
});
test("a salesperson who withdraws too late is told about the decision, without advice for approvers", () => {
  const text = explainRefusal("withdraw", "wrong_status", step("approved"));
  assert.match(text, /Ada approved/);
  assert.doesNotMatch(text, /note|decide/);
});
test("each role gets its own explanation of a draft", () => {
  assert.match(describeStatus("draft", "approver", step("withdrawn")), /Ada withdrew.*nothing to decide/);
  assert.match(describeStatus("draft", "approver"), /still working/);
  assert.match(describeStatus("draft", "salesperson", step("withdrawn")), /Submit it when it is ready/);
});
