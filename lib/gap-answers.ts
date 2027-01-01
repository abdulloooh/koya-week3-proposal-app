// lib/gap-answers.ts — puts an answer typed beside a question into the section, where [NEEDS INPUT]
// was. Plain code, so no Claude call is needed and nothing else in the section changes.
import { GAP_MARKER, type Gap } from "./types.ts";

// One question can fill every marker. Several questions need one marker each, in the same order;
// otherwise we cannot know which marker an answer belongs to, and the section must be edited by hand.
const canPlace = (markers: number, questions: number) => markers > 0 && (questions === 1 || markers === questions);

// The line the answer will go into, so the salesperson sees where it lands. Null if it can't be placed.
export function gapContext(text: string, questions: number, position: number): string | null {
  const parts = text.split(GAP_MARKER);
  if (!canPlace(parts.length - 1, questions) || parts[position + 1] === undefined) return null;
  const before = parts[position].split("\n").at(-1) ?? "";
  const after = parts[position + 1].split("\n")[0];
  return `${before.slice(-120)}${GAP_MARKER}${after.slice(0, 120)}`;
}

// "gaps" are this section's questions. Returns the new text, or null if the answer can't be placed.
export function fillGap(text: string, gaps: Gap[], position: number, answer: string): string | null {
  const parts = text.split(GAP_MARKER);
  if (!gaps[position] || !canPlace(parts.length - 1, gaps.length)) return null;
  return parts.slice(1).reduce((done, rest, index) => {
    if (gaps.length > 1 && index !== position) return done + GAP_MARKER + rest;
    // Our own code sometimes writes the question after the marker. It is answered now, so remove it.
    const asked = ` ${gaps[position].question}`;
    const after = rest.startsWith(asked) ? rest.slice(asked.length) : rest;
    // "6 weeks." typed into "... is [NEEDS INPUT]." must not end with two full stops.
    return done + (after.startsWith(".") ? answer.replace(/\.+$/, "") : answer) + after;
  }, parts[0]);
}
