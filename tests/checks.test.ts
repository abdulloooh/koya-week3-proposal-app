// tests/checks.test.ts — offline tests for the checks on Claude's work. Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { alignGaps, figuresAddedByPeople, findFigureWarnings, findFormatWarnings, findLaterAdditions, findMismatchWarnings, findNameWarnings, findUnanswered, isSameClient, keepUnansweredGaps, normaliseMarkers, traceSupportingDetails } from "../lib/checks.ts";
import type { Intake } from "../lib/fields.ts";
import type { Gap, Sections } from "../lib/types.ts";
import { newProposalSchema } from "../lib/validation.ts";

const intake: Intake = {
  client_name: "Zainab Musa", client_email: "", company_name: "Test Ltd", date_of_call: "2026-12-30",
  salesperson_name: "Sam", client_needs_summary: "Track orders", project_scope: "A dashboard",
  goals_and_objectives: "Less manual work", recommended_services: "Dashboard and training",
  proposed_timeline: "4 weeks", estimated_pricing: "₦1,800,000",
};
const sections: Sections = {
  introduction: "Hello", proposed_solution: "A dashboard", deliverables: "- Dashboard",
  timeline: "Four weeks", pricing: "₦1.8 million", next_steps: "Regards, Sam",
};

test("the same figure written differently raises no warning", () => {
  assert.deepEqual(findFigureWarnings(sections, intake, ""), []);
});
test("an invented price and an invented duration are both flagged", () => {
  const changed = { ...sections, pricing: "₦1,800,000 plus ₦250,000 support", timeline: "4 weeks, then 3 months of support" };
  const messages = findFigureWarnings(changed, intake, "").map((warning) => warning.message).join(" ");
  assert.match(messages, /₦250,000/);
  assert.match(messages, /3 months/);
  assert.doesNotMatch(messages, /₦1,800,000/);
});
test("a figure found only in the notes is accepted", () => {
  const changed = { ...sections, proposed_solution: "Weekly calls for 6 weeks" };
  assert.equal(findFigureWarnings(changed, intake, "Calls for six weeks").length, 0);
});
test("a supplied price that was left out is flagged", () => {
  assert.equal(findFigureWarnings({ ...sections, pricing: "₦900,000" }, { ...intake, estimated_pricing: "₦900,000 or ₦1.8m" }, "")[0].section, "pricing");
});
test("no second warning when a gap already covers the missing figure", () => {
  assert.deepEqual(findFigureWarnings({ ...sections, pricing: "The price is [NEEDS INPUT]." }, intake, ""), []);
});
test("blank answers become gaps even if Claude forgets them", () => {
  const blank = { ...intake, estimated_pricing: "", proposed_timeline: "" };
  const result = alignGaps({ ...sections, pricing: "We will discuss this.", timeline: "Soon" }, [], blank, "");
  assert.deepEqual(result.gaps.map((gap) => gap.field), ["proposed_timeline", "estimated_pricing"]);
  assert.match(result.sections.pricing, /\[NEEDS INPUT\]/);
});
test("a marker without a question gets one, and odd markers are corrected", () => {
  assert.equal(normaliseMarkers("Cost: [Needs input: price]"), "Cost: [NEEDS INPUT]");
  const result = alignGaps({ ...sections, next_steps: "Call [needs input]" }, [], intake, "");
  assert.equal(result.gaps.length, 1);
  assert.equal(result.gaps[0].section, "next_steps");
});
test("a complete proposal gets no gaps", () => {
  assert.deepEqual(alignGaps(sections, [], intake, "").gaps, []);
});
const blankPrice = { ...intake, estimated_pricing: "" };
const priceV1 = { section_key: "pricing", version: 1, content: "Price: [NEEDS INPUT]. Support is $900.", change_type: "generated", instruction: null } as const;
test("a price typed by a person is trusted, but Claude's own unknown figure is still flagged", () => {
  const text = "Price: ₦2,500,000. Support is $900.";
  const added = figuresAddedByPeople([priceV1, { ...priceV1, version: 2, content: text, change_type: "edited" }]);
  assert.deepEqual(added, [2500000]);
  const messages = findFigureWarnings({ ...sections, pricing: text }, blankPrice, "", added).map((warning) => warning.message).join(" ");
  assert.doesNotMatch(messages, /2,500,000/);
  assert.match(messages, /\$900/);
});
test("a price given in an instruction is trusted, but ordinary numbers in it are not", () => {
  const version = { ...priceV1, version: 2, change_type: "regenerated", instruction: "Use 2 paragraphs and ₦3,000,000" } as const;
  assert.deepEqual(figuresAddedByPeople([priceV1, version]), [3000000]);
});
test("a deleted price or timeline counts as unanswered, whatever the form said", () => {
  const missing = (changed: Partial<Sections>) => findUnanswered({ ...sections, ...changed }).map((item) => item.section);
  assert.deepEqual(missing({ timeline: "The proposed timeline for this work is", pricing: "To be agreed" }), ["timeline", "pricing"]);
  assert.deepEqual(missing({ timeline: "The proposed timeline for this work is 1", pricing: "The price is 1" }), ["timeline", "pricing"]);
  for (const timeline of ["The timeline is 1.", "We will agree this later", "It may change"]) assert.deepEqual(missing({ timeline }), ["timeline"], timeline);
  for (const timeline of ["1 week", "About a month", "Done in Q2", "Ready by 15 March", "By 15/03/2027", "4-6 weeks", "to be completed before q2 of this year", "3 sprints", "6wks", "mid-march", "within a fortnight"]) assert.deepEqual(missing({ timeline }), [], timeline);
  for (const pricing of ["₦500", "#200,000", "3,00000", "$90", "1.8 million", "KES 500", "₵300", "This pilot is free of charge."]) assert.deepEqual(missing({ pricing }), [], pricing);
  assert.deepEqual(missing({ pricing: "The price is [NEEDS INPUT]." }), []); // already listed as a question
  assert.deepEqual(missing({}), []);
});
test("# before an amount counts as naira, but #1 is not a price", () => {
  const formats = (pricing: string) => findFormatWarnings({ ...sections, pricing }).length;
  for (const price of ["#3,000,000", "# 3,000,000.", "#300000", "#3m", "#200,000 to 300,000"]) assert.equal(formats(price), 0, price);
  assert.equal(formats("3,000,000"), 1);
  assert.deepEqual(findFigureWarnings({ ...sections, introduction: "Your #1 priority" }, intake, ""), []);
});
test("choosing a different price by hand is not reported as a missing figure", () => {
  assert.deepEqual(findFigureWarnings({ ...sections, pricing: "₦2,400,000" }, intake, "", [2400000]), []);
});
test("a rewrite cannot drop an unanswered question", () => {
  const gap: Gap = { section: "pricing", field: "estimated_pricing", kind: "missing", question: "What is the price?" };
  assert.equal(keepUnansweredGaps("pricing", [gap], [], "We will discuss this.", "Make it 2 sentences").length, 1);
  assert.equal(keepUnansweredGaps("pricing", [gap], [], "The price is ₦900,000.", "The price is ₦900,000").length, 0);
  assert.equal(keepUnansweredGaps("timeline", [gap], [], "4 weeks", "").length, 0);
});
test("badly placed commas and a missing currency are both reported", () => {
  const messages = (pricing: string) => findFormatWarnings({ ...sections, pricing }).map((warning) => warning.message).join(" ");
  assert.match(messages("The price is 2,00000."), /commas in "2,00000".*"2,00000" has no currency/);
  assert.match(messages("The price is ₦2,00000."), /commas/);
  assert.doesNotMatch(messages("The price is ₦2,00000."), /no currency/);
  for (const fine of ["₦200,000", "₦200,000 to 300,000", "₦1,800,000 in 2027, due in 30 days", "1.5 million naira", "[NEEDS INPUT]"]) {
    assert.equal(messages(fine), "", fine);
  }
});
test("a section that still gives a replaced figure is pointed out", () => {
  const version = (number: number, content: string) =>
    ({ section_key: "timeline", version: number, content, change_type: "edited", instruction: null }) as const;
  const now = { ...sections, introduction: "A four-week project.", deliverables: "Two weeks of support.", timeline: "6 weeks" };
  const found = findMismatchWarnings(now, [version(2, "6 weeks"), version(1, "4 weeks")]);
  assert.equal(found.length, 1);
  assert.equal(found[0].section, "introduction");
  assert.match(found[0].message, /still says "four-week", but Timeline now says "6 weeks"/);
  assert.deepEqual(findMismatchWarnings({ ...now, introduction: "A 6 week project." }, [version(2, "6 weeks"), version(1, "4 weeks")]), []);
});
test("the approver is told what did not come from the form", () => {
  const text = { ...sections, pricing: "₦2,400,000 as quoted, or ₦2,500,000." };
  const found = findLaterAdditions(text, blankPrice, "Client was told ₦2,400,000", [2500000, 2400000]);
  assert.equal(found.typed.length, 1); // the quoted price is in the notes, so it has a source
  assert.equal(found.typed[0].section, "pricing");
  assert.equal(found.typed[0].figure, "₦2,500,000");
  assert.ok(found.blank.some((label) => /pric/i.test(label)));
});
test("names in the text are compared with the current details", () => {
  const text = { ...sections, introduction: "Dear Zainab, thank you for telling us about Test Ltd." };
  assert.deepEqual(findNameWarnings(text, intake), []);
  const renamed = { ...intake, client_name: "Halima Bello", company_name: "New Ltd", salesperson_name: "Uche" };
  assert.deepEqual(findNameWarnings(text, renamed).map((warning) => warning.section), ["introduction", "introduction", "next_steps"]);
});
test("the same client is recognised despite spacing and capitals, but a colleague is not", () => {
  const saved = { client_name: "Kemi Balogun", company_name: "Harbourlight Clinics" };
  assert.equal(isSameClient(saved, { client_name: " kemi  balogun", company_name: "HARBOURLIGHT clinics " }), true);
  assert.equal(isSameClient(saved, { client_name: "Femi Balogun", company_name: "Harbourlight Clinics" }), false);
});
test("only quotes that are really in the notes count as used", () => {
  const used = [{ section: "pricing", quote: "made up" }, { section: "deliverables", quote: "Yoruba  receipts" }] as const;
  assert.deepEqual(traceSupportingDetails([...used], "They need yoruba receipts."), { sections: ["deliverables"], unmatched: 1 });
});
test("the form accepts blanks but refuses missing essentials and bad emails", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(newProposalSchema.safeParse({ id, intake, supporting_material: "" }).success, true);
  for (const change of [{ client_name: " " }, { company_name: "" }, { client_needs_summary: "" }, { client_email: "nope" }, { date_of_call: "2026-02-31" }, { project_scope: "x".repeat(4001) }]) {
    assert.equal(newProposalSchema.safeParse({ id, intake: { ...intake, ...change }, supporting_material: "" }).success, false, JSON.stringify(change).slice(0, 60));
  }
});
