// tests/client-email.test.ts — offline tests for the client email and the text layout.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildClientEmail, maskEmail } from "../lib/client-email.ts";
import { parseBlocks } from "../lib/section-blocks.ts";

const intake = { client_name: "Ada Obi", company_name: "Test\nLtd", salesperson_name: "Sam" };

test("the email has the link, both names and a one-line subject", () => {
  const email = buildClientEmail(intake, "https://example.com/p/abc", "Thank you for your time.");
  assert.equal(email.subject, "Proposal for Test Ltd");
  assert.match(email.text, /^Hi Ada Obi,/);
  assert.match(email.text, /here: https:\/\/example\.com\/p\/abc\n/);
  assert.match(email.text, /Best regards,\nSam\nKoya Talent$/);
});
test("the greeting matches the proposal", () => {
  assert.match(buildClientEmail(intake, "x", "Dear Ada,\n\nThank you").text, /^Dear Ada,\n\nThanks again/);
  assert.match(buildClientEmail(intake, "x", "Dear [NEEDS INPUT]").text, /^Hi Ada Obi,/);
});
test("a blank salesperson leaves no empty line", () => {
  assert.match(buildClientEmail({ ...intake, salesperson_name: "" }, "x", "").text, /Best regards,\nKoya Talent$/);
});
test("an address is masked for the screen", () => {
  assert.equal(maskEmail("adaobi@example.com"), "ad•••@example.com");
  assert.equal(maskEmail(""), "•••");
});
test("section text splits into headings, bullets and paragraphs", () => {
  assert.deepEqual(parseBlocks("### Scope\nLine one\nLine two\n\n- a\n- b\nAfter"), [
    { type: "heading", text: "Scope" }, { type: "paragraph", text: "Line one\nLine two" },
    { type: "bullets", items: ["a", "b"] }, { type: "paragraph", text: "After" },
  ]);
});
