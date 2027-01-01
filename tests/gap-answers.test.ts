// tests/gap-answers.test.ts — offline tests for answering a question in its own box.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fillGap, gapContext } from "../lib/gap-answers.ts";
import type { Gap } from "../lib/types.ts";

const gap = (question: string): Gap => ({ section: "pricing", field: "other", kind: "missing", question });

test("the answer replaces the marker and nothing else", () => {
  assert.equal(fillGap("The price is [NEEDS INPUT]. This is an estimate.", [gap("Price?")], 0, "₦500,000."), "The price is ₦500,000. This is an estimate.");
  assert.equal(fillGap("Price: [NEEDS INPUT]", [gap("Price?")], 0, "$& $1 ₦5,000"), "Price: $& $1 ₦5,000");
});
test("a question our own code added is removed with its marker", () => {
  assert.equal(fillGap("A tracker.\n\n[NEEDS INPUT] Scope?", [gap("Scope?")], 0, "Three shops"), "A tracker.\n\nThree shops");
});
test("two questions fill their own markers", () => {
  const text = "From [NEEDS INPUT] to [NEEDS INPUT].";
  assert.equal(fillGap(text, [gap("Start?"), gap("End?")], 1, "May"), "From [NEEDS INPUT] to May.");
  assert.equal(gapContext(text, 2, 0), "From [NEEDS INPUT] to ");
});
test("an answer with no clear place is refused", () => {
  assert.equal(fillGap("Only [NEEDS INPUT]", [gap("A?"), gap("B?")], 0, "x"), null);
  assert.equal(gapContext("Only [NEEDS INPUT]", 2, 0), null);
  assert.equal(fillGap("[NEEDS INPUT]", [gap("A?")], 3, "x"), null);
});
