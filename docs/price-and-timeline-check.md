# What counts as a price or timeline

A proposal can't be submitted without a clear price and timeline. Ordinary code checks this (`findUnanswered` in `lib/checks.ts`), not Claude, so it is free and always gives the same answer.

| Section | Accepted | Blocked |
| --- | --- | --- |
| Timeline | A time word: "6 weeks", "a month", "before q2 of this year", "mid-march" | "The proposed timeline is" (nothing given) |
| Timeline | A number followed by a word: "3 sprints" | "The timeline is 1" (one what?) |
| Timeline | A date: "15/03/2027" | "We will agree this later" |
| Pricing | An amount with a currency: "₦500,000", "#200,000", "$90", "KES 500", "500 naira" | "The price is 1" |
| Pricing | Any number from 1,000 up: "300000", "1.8 million" | "To be agreed" |
| Pricing | Deliberately free work: "free of charge", "no charge", "no cost" | Nothing given |

Any section that still contains `[NEEDS INPUT]` is blocked too.

**Accepted, but with a warning:** "3,000,000" has no currency, and "₦3,00000" has misplaced commas.

**Known limit:** the code checks that an answer is there, not that it makes sense. "Before 2 years of this year" passes because it mentions a time. The approver judges the meaning.
