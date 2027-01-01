// lib/checks.ts — plain code that checks Claude's work. Asking Claude to follow the rules is not
// proof that it did, so these checks run on every result. They cost nothing and never call Claude.
import { FIELD_LIST, type Intake } from "./fields.ts";
import { GAP_MARKER, SECTION_KEYS, SECTION_TITLES, type Gap, type SectionKey, type Sections } from "./types.ts";

// ---- Gaps: the marker in the text and the list of questions must agree ------------------------

// Changes variations such as "[Needs input: price]" to the exact marker the database looks for.
export function normaliseMarkers(text: string): string {
  return text.replace(/\[\s*needs[\s_]+input[^\]]*\]/gi, GAP_MARKER);
}

// Repairs one section so that every gap has a marker and every marker has a gap.
export function alignSectionGaps(
  key: SectionKey, rawText: string, gaps: Gap[],
): { text: string; gaps: Gap[] } {
  let text = normaliseMarkers(rawText).trim();
  const own = gaps.filter((gap) => gap.section === key);
  if (own.length > 0 && !text.includes(GAP_MARKER)) {
    text += `\n\n${GAP_MARKER} ${own.map((gap) => gap.question).join(" ")}`;
  }
  if (own.length === 0 && text.includes(GAP_MARKER)) {
    own.push({
      section: key, field: "other", kind: "missing",
      question: `What should replace ${GAP_MARKER} in ${SECTION_TITLES[key]}?`,
    });
  }
  return { text, gaps: own };
}

// After a rewrite, puts back questions that vanished without being answered. Claude is told to
// keep them, but "make it shorter" could still drop one. A missing price or timeline counts as
// answered only if the instruction gave a number that is now in the text.
export function keepUnansweredGaps(
  key: SectionKey, oldGaps: Gap[], newGaps: Gap[], newText: string, instruction: string,
): Gap[] {
  if (normaliseMarkers(newText).includes(GAP_MARKER)) return newGaps;
  const supplied = readNumbers(instruction);
  const inText = new Set(readNumbers(newText));
  const unanswered = oldGaps.filter((gap) => gap.section === key).filter((gap) =>
    gap.field === "estimated_pricing" || gap.field === "proposed_timeline"
      ? !supplied.some((number) => inText.has(number))
      : instruction.trim() === "");
  return [...newGaps, ...unanswered];
}

// Does the same for a whole new proposal. It also catches blank answers Claude did not mention.
export function alignGaps(
  sections: Sections, gaps: Gap[], intake: Intake, supportingMaterial: string,
): { sections: Sections; gaps: Gap[] } {
  const all = [...gaps];
  if (supportingMaterial.trim() === "") {
    // With no notes, a blank answer cannot have come from anywhere else, so it must be a gap.
    // (With notes, Claude may have found the answer there, which the figure check below covers.)
    for (const field of FIELD_LIST) {
      if (!field.section || intake[field.key].trim() !== "") continue;
      if (all.some((gap) => gap.field === field.key)) continue;
      all.push({
        section: field.section, field: field.key, kind: "missing",
        question: `Please give the ${field.label.toLowerCase()}.`,
      });
    }
  }
  const result = { sections: { ...sections }, gaps: [] as Gap[] };
  for (const key of SECTION_KEYS) {
    const fixed = alignSectionGaps(key, sections[key], all);
    result.sections[key] = fixed.text;
    result.gaps.push(...fixed.gaps);
  }
  return result;
}

// ---- Figures: prices and durations must come from the input -----------------------------------

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12,
};
const MULTIPLIERS: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 };

// Reads "1,800,000", "1.8m", "1.8 million" and "four" as plain numbers, so they can be compared.
export function readNumbers(text: string): number[] {
  const numbers: number[] = [];
  for (const match of text.toLowerCase().matchAll(/(\d[\d,]*(?:\.\d+)?)(?:\s*(k|m|thousand|million)\b)?/g)) {
    const value = Number(match[1].replace(/,/g, "")) * (MULTIPLIERS[match[2]] ?? 1);
    if (Number.isFinite(value)) numbers.push(Math.round(value * 100) / 100);
  }
  for (const match of text.toLowerCase().matchAll(/\b[a-z]+\b/g)) {
    if (Object.hasOwn(NUMBER_WORDS, match[0])) numbers.push(NUMBER_WORDS[match[0]]);
  }
  return numbers;
}

// Money: a currency sign or code next to a number. Time: a number next to a unit such as "weeks".
// People often type # for naira. It counts only before an amount, so "#1 priority" is not a price.
const MONEY = /(?:₦|#(?=\s*(?:\d{1,3},\d|\d{4}|\d+(?:\.\d+)?\s*[km]\b))|\$|£|€|\bngn|\busd|\bgbp|\beur)\s*\d[\d,.]*(?:\s*(?:k|m|thousand|million)\b)?|\d[\d,.]*(?:\s*(?:k|m|thousand|million))?\s*(?:naira|dollars|pounds|euros|ngn|usd|gbp|eur)\b/gi;
const DURATION = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*(?:-|–|to)\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve))?[\s-]*(?:working |business )?(?:hour|day|week|month|year)s?\b/gi;

const figuresIn = (text: string) => [...(text.match(MONEY) ?? []), ...(text.match(DURATION) ?? [])].map((figure) => figure.trim().replace(/[.,]+$/, "")); // drop a full stop that ends the sentence

// What the checks need to know about a section's history.
export type VersionFacts = {
  section_key: SectionKey; version: number; content: string;
  change_type: "generated" | "edited" | "regenerated"; instruction: string | null;
};

// Figures a salesperson supplied after the form was sent: typed in an edit, or given to Claude as
// an instruction. Their source is a person, so they must not be reported as unknown. For an edit,
// only numbers that were not in the version before it count, as the rest may still be Claude's.
export function figuresAddedByPeople(versions: VersionFacts[]): number[] {
  return versions.flatMap((version) => {
    if (version.change_type === "regenerated") return figuresIn(version.instruction ?? "").flatMap(readNumbers);
    if (version.change_type !== "edited") return [];
    const before = versions.find((other) => other.section_key === version.section_key && other.version === version.version - 1);
    const old = new Set(readNumbers(before?.content ?? ""));
    return readNumbers(version.content).filter((number) => !old.has(number));
  });
}

export type Warning = { section: SectionKey; message: string };

// Lists figures to double-check. These are warnings, not blocks: matching text can raise a false
// alarm, and a person should decide. They are worked out on each view, so they are never stale.
export function findFigureWarnings(
  sections: Sections, intake: Intake, supportingMaterial: string, addedByPeople: number[] = [],
): Warning[] {
  const warnings: Warning[] = [];
  const known = new Set([...readNumbers([...Object.values(intake), supportingMaterial].join("\n")), ...addedByPeople]);

  for (const section of SECTION_KEYS) {
    for (const figure of new Set(figuresIn(sections[section]))) {
      if (readNumbers(figure).some((number) => !known.has(number))) {
        warnings.push({ section, message: `"${figure}" is not in the intake or the notes. Check where it came from.` });
      }
    }
  }

  // The other direction: a figure the salesperson supplied that the proposal left out.
  const supplied = [["pricing", intake.estimated_pricing], ["timeline", intake.proposed_timeline]] as const;
  for (const [section, answer] of supplied) {
    // A marker means a gap already asks about this section, so a second warning would be noise.
    if (sections[section].includes(GAP_MARKER)) continue;
    const used = new Set(readNumbers(sections[section]));
    if (used.size === 0) continue; // findUnanswered below handles a section with no figure at all
    // A person replaced the original figure on purpose, for example to settle a conflict.
    if (addedByPeople.some((number) => used.has(number))) continue;
    if (readNumbers(answer).some((number) => !used.has(number))) {
      warnings.push({ section, message: "A figure from the intake form is missing here. Check that this section is right." });
    }
  }
  return warnings;
}

// A price or timeline can disappear without leaving a marker, for example when someone deletes it in
// an edit. "The timeline is 1" is no better, because nobody can tell one what. This blocks
// submission, so it must only catch text that clearly has no answer. People word things in many ways,
// and wrongly blocking a good answer is worse than letting an odd one reach the approver, who judges
// whether it makes sense.
export function findUnanswered(sections: Sections): Warning[] {
  const missing: Warning[] = [];
  const { timeline, pricing } = sections;
  const hasTimeline = TIME_WORD.test(timeline) || NUMBER_AND_WORD.test(timeline) || NUMERIC_DATE.test(timeline);
  if (!timeline.includes(GAP_MARKER) && !hasTimeline) {
    missing.push({ section: "timeline", message: "There is no clear timeline. Give a length or a date, such as 6 weeks." });
  }
  const hasPrice = pricing.match(MONEY) || OTHER_PRICE.test(pricing) || readNumbers(pricing).some((amount) => amount >= 1000);
  if (!pricing.includes(GAP_MARKER) && !hasPrice) {
    missing.push({ section: "pricing", message: "There is no clear price. Give an amount, such as ₦500,000." });
  }
  return missing;
}
// Any mention of time: "before q2", "a month", "by mid-march". "May" needs its capital letter,
// because "may" is usually not the month.
const TIME_WORD = /\b(?:[Hh]ours?|[Dd]ays?|[Ww]eeks?|[Ff]ortnights?|[Mm]onths?|[Qq]uarters?|[Yy]ears?|[Qq][1-4]|[Jj]an(?:uary)?|[Ff]eb(?:ruary)?|[Mm]arch|[Aa]pr(?:il)?|May|[Jj]une?|[Jj]uly?|[Aa]ug(?:ust)?|[Ss]ept?(?:ember)?|[Oo]ct(?:ober)?|[Nn]ov(?:ember)?|[Dd]ec(?:ember)?)\b/;
const NUMBER_AND_WORD = /\d\s*[a-z]/i; // "3 sprints", "6wks"; a bare "1" has no word after it
const NUMERIC_DATE = /\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}/;
// Any other currency sign or code, and work that is deliberately free.
const OTHER_PRICE = /\p{Sc}\s*\d|\b[A-Z]{3}\s*\d|\bfree of charge\b|\bno (?:charge|cost)\b/u;

// Tells the approver what did not come from the original form: answers that were blank, and figures
// a person typed later. Nobody has compared these with a source yet, so they deserve a closer look.
export function findLaterAdditions(sections: Sections, intake: Intake, notes: string, addedByPeople: number[]) {
  const original = new Set(readNumbers([...Object.values(intake), notes].join("\n")));
  const added = new Set(addedByPeople.filter((number) => !original.has(number)));
  return {
    blank: FIELD_LIST.filter((field) => field.key !== "client_email" && intake[field.key] === "").map((field) => field.label),
    typed: SECTION_KEYS.flatMap((section) =>
      [...new Set(figuresIn(sections[section]))]
        .filter((figure) => readNumbers(figure).some((number) => added.has(number)))
        .map((figure) => ({ section, figure }))),
  };
}

// Looks for numbers that are hard to read, such as "2,00000", and prices with no currency. A client
// could not tell which amount was meant, whoever typed it.
export function findFormatWarnings(sections: Sections): Warning[] {
  const warnings: Warning[] = [];
  for (const section of SECTION_KEYS) {
    const text = sections[section];
    const badCommas = (text.match(/\d[\d,]*\d/g) ?? []).filter((number) =>
      number.includes(",") && number.replace(/,/g, "").length > 3 && !/^\d{1,3}(,\d{3})+$/.test(number));
    for (const number of new Set(badCommas)) {
      warnings.push({ section, message: `The commas in "${number}" look wrong. Check the amount.` });
    }
    if (section !== "pricing") continue;
    // Take out amounts that have a currency, including both ends of "₦200,000 to 300,000".
    const range = new RegExp(`(?:${MONEY.source})(?:\\s*(?:-|–|to)\\s*\\d[\\d,.]*)?`, "gi");
    const rest = text.replace(range, " ").match(/\d[\d,]*(?:\.\d+)?(?:\s*(?:k|m|thousand|million)\b)?/gi) ?? [];
    for (const amount of new Set(rest.map((found) => found.replace(/,$/, "")))) {
      // Small numbers are usually not prices, and a plain number like 2027 is usually a year.
      const isPrice = readNumbers(amount).some((value) => value >= 1000) && !/^(19|20)\d\d$/.test(amount);
      if (isPrice) warnings.push({ section, message: `"${amount}" has no currency. Add one, such as ₦.` });
    }
  }
  return warnings;
}

// Gives "4 weeks", "four weeks" and "4-week" the same label, so they can be compared.
function labelFigure(figure: string): { kind: "time" | "money"; label: string } {
  const unit = figure.toLowerCase().match(/(hour|day|week|month|year)s?$/)?.[1];
  return { kind: unit ? "time" : "money", label: `${readNumbers(figure).join("-")} ${unit ?? "money"}` };
}

// An edit never changes another section, but the facts can stop matching. If a figure was replaced
// in one section, point out any other section that still gives the old one.
export function findMismatchWarnings(sections: Sections, versions: VersionFacts[]): Warning[] {
  const warnings = new Map<string, Warning>(); // the key stops the same warning appearing twice
  for (const changed of SECTION_KEYS) {
    const now = figuresIn(sections[changed]).map((figure) => ({ figure, ...labelFigure(figure) }));
    const past = versions.filter((version) => version.section_key === changed).flatMap((version) => figuresIn(version.content));
    for (const { kind, label } of past.map(labelFigure)) {
      const replacement = now.find((figure) => figure.kind === kind);
      if (!replacement || now.some((figure) => figure.label === label)) continue; // not replaced
      for (const section of SECTION_KEYS) {
        const left = section !== changed && figuresIn(sections[section]).find((figure) => labelFigure(figure).label === label);
        if (left) {
          warnings.set(`${section} ${label} ${changed}`, {
            section, message: `This still says "${left}", but ${SECTION_TITLES[changed]} now says "${replacement.figure}". Check that they agree.`,
          });
        }
      }
    }
  }
  return [...warnings.values()];
}

// Names live in the heading and inside the text. If a detail is corrected later, the text may still
// use the old name, so point out any current name that no longer appears where it should.
export function findNameWarnings(sections: Sections, intake: Intake): Warning[] {
  const has = (text: string, name: string) => text.toLowerCase().includes(name.toLowerCase());
  const everything = Object.values(sections).join("\n");
  const warnings: Warning[] = [];
  // Letters often use only a first name or surname, so any part of the client's name counts.
  if (!intake.client_name.split(/\s+/).some((part) => part.length > 1 && has(everything, part))) {
    warnings.push({ section: "introduction", message: `The text does not mention ${intake.client_name}. Check the client's name.` });
  }
  if (!has(everything, intake.company_name)) {
    warnings.push({ section: "introduction", message: `The text does not mention ${intake.company_name}. Check the company name.` });
  }
  if (intake.salesperson_name && !has(sections.next_steps, intake.salesperson_name)) {
    warnings.push({ section: "next_steps", message: `This is not signed by ${intake.salesperson_name}. Check the salesperson's name.` });
  }
  return warnings;
}

// Two proposals probably cover the same work if the client and company match. Capital letters and
// extra spaces are ignored, because people type names slightly differently each time.
export function isSameClient(
  a: { client_name: string; company_name: string }, b: { client_name: string; company_name: string },
): boolean {
  const tidy = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  return tidy(a.client_name) === tidy(b.client_name) && tidy(a.company_name) === tidy(b.company_name);
}

// ---- Supporting notes: a detail only counts as "used" if the quote is really in the notes -----

const flatten = (text: string) => text.toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();

export function traceSupportingDetails(
  used: { section: SectionKey; quote: string }[], supportingMaterial: string,
): { sections: SectionKey[]; unmatched: number } {
  const notes = flatten(supportingMaterial);
  const real = used.filter(({ quote }) => flatten(quote) !== "" && notes.includes(flatten(quote)));
  return {
    sections: SECTION_KEYS.filter((key) => real.some((detail) => detail.section === key)),
    unmatched: used.length - real.length,
  };
}
