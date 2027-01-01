# Design decisions

Notes on why the app is built this way, and what was given up. Real test failures and fixes are recorded here too.

## Initial decisions (31 Dec 2026)

| Decision | Why | Trade-off |
| --- | --- | --- |
| One Next.js app with Supabase | One codebase and one deployment to understand, test and explain. | No background job queue, so generation and sending happen while the user waits. |
| Claude Sonnet (`claude-sonnet-5-6`) | The proposal is a client document with strict rules about not inventing facts. Sonnet suits careful instruction-following and writing. The ID was checked on the official models page and in the Models API list for this key. | Haiku 5.5 is faster and much cheaper (from $0.10 in / $0.50 out per million tokens, against $2 / $10), but we judged it more likely to miss or invent details. This is a judgement, not a measured comparison. One call per proposal and one per regenerated section keeps cost down. |
| Browser never talks to Supabase | The secret key stays on the server, and one place enforces privacy and approval. | The secret key bypasses RLS, so the server code must be careful. |
| RLS on, no policies | If a public key ever leaked, it still could not read anything. | None for this app, because browsers do not need direct access. |
| Postgres functions for multi-step saves | Content, history and the log entry are saved together or not at all. | Some logic lives in SQL, so it is commented in detail. |
| Refused actions return a reply instead of an error | An SQL error would undo the transaction and lose the `blocked` event. | The server must check `ok` in every reply. |
| A trigger guards every update | Approved text stays locked even if server code has a bug. | The allowed status changes are listed in two places in the SQL. |
| Approval is tied to a revision | An approval counts only for the exact text the approver read. | Any small edit needs a new approval. |
| `withdrawn` and `revised` added to approval decisions | Every step back to draft is visible in the history. | Two more values than the original data model. |
| `failures` column on proposals | Error banners survive a refresh and Retry can reuse the earlier instruction. | One extra column to clear when an action succeeds. |
| `unknown` delivery status | If contact with the email provider is lost, we must not claim that the email failed or succeeded. A retry uses the same key, so it cannot send twice within 24 hours. | After 23 hours a person must check the Resend dashboard. |
| Next.js cache mode off | Every page shows current database content. | Pages are not pre-built, so they load slightly slower. |

## Logins and roles (1 Jan 2027)

The first plan had no logins, and approvers typed their own name. That proved an approval happened, but not who gave it, so a salesperson could approve their own work. Logins were added before the proposal features because "who did this" affects every page, action and log entry.

| Decision | Why | Trade-off |
| --- | --- | --- |
| Supabase Auth with email and password | Already part of our stack. It handles password hashing and sessions, which are risky to build by hand. | One more environment variable and setup step. |
| Role checked in the API and again in the database | One forgotten check in the app cannot allow a fake approval. | The rule exists in two places. |
| Role read from `profiles` on every request | Access can be removed immediately. People cannot edit their own role. | One extra small database read per page. |
| One salesperson and one approver in the demo | Enough to show separate duties. | Any salesperson can work on any proposal; there are no private owners. |
| Nobody approves a proposal they wrote part of | Covers someone whose role changes later. | A very small team might need a second approver. |
| Demo logins are kept out of the repo and the site | A working login can spend the Claude budget, so only reviewers get the details, in the submission. An earlier draft listed them on the login page. | Reviewers need one extra step. Shared accounts prove which account acted, not which human. In production, use company single sign-on (SSO) and invite-only accounts. |
| Login cookie is httpOnly | Page scripts cannot read it. | We cannot use Supabase's browser client, which we do not need. |
| Client links work without login | Clients should not need an account. | The link itself is the secret, so it is long, random and cancelled if a proposal is reopened. |

## Generating proposals (1 Jan 2027)

| Decision | Why | Trade-off |
| --- | --- | --- |
| One list of fields drives the form, validation and prompt | Claude is told exactly what each answer means, and the three can never disagree. | None worth noting. |
| Plain code checks Claude's reply | A rule in a prompt is a request, not proof. Code checks that every gap has a marker, blank answers are flagged, and quotes from the notes are real. | More code, covered by offline tests. |
| Unknown figures give a warning, not a block | Matching text can raise false alarms, so a person decides. | A salesperson could ignore a warning. |
| No automatic retries of Claude | One click is one request, so the limit of 60 an hour counts every attempt. | A brief outage needs a manual click. |
| The form creates the proposal's ID | A retry after a lost reply opens the saved proposal instead of paying for a second one. | None worth noting. |
| The client's email is not sent to Claude | It is not needed to write the proposal. | None. |
| Log shows which sections used the notes, not the words | Useful for tracing without copying client details into the log. | The salesperson compares the exact words with the notes. |
| Only five heading details can be edited, and only on a draft | A missing client email would otherwise make a proposal impossible to send. The other answers stay as entered, so there is always an original to compare with. | To change the scope or price, edit the section instead. |
| Editing details raises the revision | An approval can never cover details the approver did not see. | None. |
| Sample answers offered on the New proposal page | Reviewers can test quickly. They are behind the login and only fill in the form. | A small file of fictional data ships with the app. |
| A probable duplicate prompts a question before Claude is called | Testing by hand created two identical drafts. Matching the client and company catches this without cost. | Two people clicking at the same second could both get through. One client can have two projects, so it asks instead of blocking. |
| One demo salesperson, not two | Any salesperson can work on any proposal, so a second one would show nothing new. | In a larger team, each proposal might need an owner. |

## Editing and regenerating sections (1 Jan 2027)

| Decision | Why | Trade-off |
| --- | --- | --- |
| Claude gets the current text, and is told a person has checked it | Otherwise, regenerating after a price conflict was settled would bring the conflict back. | A mistake in the current text is kept until someone corrects it. |
| Only the chosen section is sent and returned | The other five cannot change by accident. | Claude cannot spot a mismatch with another section. |
| Figures typed by a person count as known | Warning about a price the salesperson just entered would teach people to ignore warnings. | A typing mistake in a price is not flagged, so the approver must check it. |
| Code puts back a question that a rewrite dropped | "Make it shorter" could remove a missing-price marker and hide the problem. | An answer given in unusual words may need the marker removed by hand. |
| One section is worked on at a time | Two saves from one tab would clash, because each save changes the revision. | Slightly slower for someone changing several sections. |
| An old version is reused by opening it in the editor | The person sees the text before saving, and history only grows. | One more click than an instant restore. |
| Code compares figures across all six sections after an edit | Changing the timeline can leave an old duration in the introduction. Plain code does this free and the same way every time. | It catches figures, not changes in meaning. |
| Every version is kept, but five are shown | Nothing is lost, and a long history does not fill the page. | Very old versions take one more click. |
| History says "AI draft", "AI rewrite" or "Edited" | The team can see what a person has checked. Clients never see it. | None. |

## Approval (1 Jan 2027)

| Decision | Why | Trade-off |
| --- | --- | --- |
| The approver's name comes from their account | A typed name proves nothing. | Approvers need a login. |
| A missing client email blocks submission | Approved proposals are locked, so adding it later would mean approving again. | The salesperson needs the email earlier. |
| The approver sees blank answers and typed figures | Those have no source in the form, and the app cannot tell a wrong price from a right one. | Figures only; other typed text is in the version history. |
| The decision is made on the proposal page, not in the list | Nobody can approve without opening the text. | One more click. |
| A failed alert email does not undo the submission | The proposal really is waiting. The page warns the salesperson, and the count comes from the database, not from email. | The approver must check the app or be told. |
| Messages travel with approval steps instead of a separate chat | Each message belongs to a submission or decision, so the reason and the outcome stay together. | Replying to a rejection takes two clicks: Revise, then submit with a message. |
| A section with no price or timeline blocks submission | A deleted answer is as unfinished as a marked gap. | A proposal cannot say only "price to be agreed". |
| Both roles see the full activity log | The brief asks for failures that are clear enough to debug. Sharing the log inside the team makes each step easy to explain. Clients never see it. | The approver sees more detail than they need, so it stays collapsed. |
| An unsent note is kept in the approver's browser | If the proposal changes before they click, they should not have to type it again. | It does not follow them to another device. |
| Messages show only steps with a message, newest three first in view | The approver sees what matters, plus which sections changed since the last submission. The full history is one click away. | Steps without a message need that click. |
| Code checks that a price and timeline are present; a person checks that they make sense | Code is free, instant and gives the same answer every time. Asking Claude would add cost and could still be wrong. | "6 weeks" passes even if 6 weeks is unrealistic. |
| All emails go to one address, kept in a server setting | Resend's test mode delivers only to the account owner, and a public demo must not email strangers. A setting can be changed without changing code and keeps the address out of the public repo. | Approval, client and error emails share an inbox, so the subject tells them apart. A real company would email each approver at their login address. |
| The client link is a random 256-bit token, with no login | Clients should not need an account, and nobody can guess the address. Reopening switches it off. | Anyone the client forwards it to can read it. |
| The link works as soon as sending starts, even if the result is unknown | The email may have arrived although we got no reply, and a dead link would look worse. | A link can briefly work for a proposal not yet marked sent. It is always approved text. |
| "Sent" means the email service accepted the email | That is all the app can know at that moment. | A later bounce is not detected. Webhooks would be the next step. |
| The PDF is made before the email goes | A client should never get a link to a broken document. | Sending takes slightly longer. |
| No follow-up or correction emails | The brief ends at delivery, and the client can reply to the email. A sent proposal stays exactly as it was approved. | A mistake found after sending needs a new proposal. A "create a corrected version" button is the next improvement. |
| The demo inbox address is masked on screen | It is a personal address and the app will be shown in a video. | The full address is only in the database. |
| Reviewers can trigger failures on the live site, from a visible panel | Failure handling is a main part of this project, and it is hard to see otherwise. A server setting is the master switch, and only signed-in people see the panel. | A real production site must leave the setting off. |
| A simulated failure affects one step of one proposal, for the person who chose it | It is tied to their checked login and that proposal, and ends within 15 minutes, so it cannot disturb anyone else. Client links never use it. | One more value to check. |
| Only the outside failure is fake | Claude's error, the cut-off reply, the PDF fault and the refused email go through the same checks as real ones, so the test shows what really happens next. | It cannot prove how Claude or Resend behave in a real outage. |
| Failure alerts are limited to one per step every 10 minutes | Repeated retries should not flood the inbox, or people stop reading alerts. | A second, different cause within 10 minutes appears only in the app. |
| A failed alert is only logged | Alerting about a failed alert could go on forever. | If email is down, the app is the only place that shows it. |
| The app cannot report its own outage | If the website is down, none of its code runs. | An outside uptime monitor would be the next step. |
| Supporting material is pasted text, not a file upload | The brief asks for relevant use of the material, not for uploads. Files would add parsing, size limits and storage of client documents. | The salesperson must copy text out of a document. |
| Warnings do not block submission, but gaps do | A gap is known to be unfinished. A warning can be a false alarm, so a person decides. | A careless team could ignore warnings. |
| Each missing detail has its own box | The salesperson answers the question where it is asked. Plain code puts the answer where the marker was, so it is free and changes nothing else. | If Claude's questions and markers don't line up, the section must be edited by hand. |
| One part of a proposal is changed at a time | Submitting while a section is open could leave typed text behind. | Finish or cancel an edit before submitting. |
| Sign-ins are hidden from the activity log at first | They outnumbered the real work. They are one click away. | None. |
| The PDF tries a slightly smaller layout before using a second page | Most proposals spilled only a few lines, leaving page 2 almost empty. | Making a PDF takes a little longer, still about a second. |
| The server runs in Dublin | The database is in Ireland. The server was in Washington by default, so every step crossed the Atlantic several times. | One region only, so an outage there stops the app. |

### What counts as a price or timeline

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

## Before submission (1 Jan 2027)

| Decision | Why | Trade-off |
| --- | --- | --- |
| The whole journey was tested again on the live site | The earlier full run came before the last fixes, so it did not prove that the current version works. | Two more fictional proposals in the list, and four more Claude calls. |
| "Last updated" stays on the client page and PDF | Client and team can check that they are reading the same version. It is the saved time, not the time of the visit. | The client sees one detail that looks internal. |
| The overview has two pages, not one | It now says how to use the app and what to do when something fails. One page would need tiny text. | Slightly longer to read. |
| The salesperson is emailed the decision | A rejection could sit unnoticed until someone opened the app. Added on the last day because it runs after the decision is saved, so it cannot affect the approval itself. | The approver waits about a second longer. If the email fails, they are asked to tell the salesperson themselves. |
| The whole app can ask Claude at most 60 times an hour | Protects the budget from a mistake or misuse. Every attempt counts, including a failed one. | Everyone shares the limit, so one busy person could use it up. A bigger team would need a limit for each person. |
| Only three form answers are required: client name, company and needs | After a call, the price or timeline may not be known yet, or may be only in the notes, where Claude can find it. A required box invites "TBC", which hides the gap. A blank is marked and must be answered before approval. | The salesperson may get questions later that the form could have asked first. |
| Different greetings were left as they are | Claude greets some clients by first name and others by full name. Both are polite, and the salesperson can edit it. Changing the prompt this late could break something that works. | Proposals are not fully consistent. |

### Left for later

Good ideas that came up too late to build and test safely.

| Idea | Today |
| --- | --- |
| After a rejection, require a change or a reply before resubmitting. A reply counts because sometimes the approver only needs an answer | It can be resubmitted unchanged. The approver is told that no section was changed |
| Save an unfinished form before Claude writes anything | The form is saved only after Claude has written the proposal |
| Show a character counter | Text pasted over the limit is cut off without a message |
| Let a tester get the emails in their own inbox | All emails go to the owner. This needs a verified domain first, then a box for the address and a cap on sending, so nobody can use it for spam |
| Upload a file of notes | Notes are pasted |
| Correct a proposal that was already sent | A new proposal is needed |

## Test failures and fixes

- **31 Dec 2026, database rules (offline test):** the first run failed at "begin send" with `approval_mismatch`, and the later sending checks failed as a result. **Root cause:** the latest approval was found by timestamp, and two decisions had the same timestamp in the test database. **Fix:** approvals and events now have a sequence number, which always gives one clear order.
- **1 Jan 2027, login check (production build):** the build listed the home page as static, meaning one saved copy for everyone. **Root cause:** with the login key missing at build time, the check returned before reading cookies, so Next did not know the page depends on the visitor. **Fix:** always read cookies first. The build now lists the page as dynamic.
- **1 Jan 2027, notes treated as conflicts (real Claude run):** "needs Yoruba receipts" appeared only in the notes, and Claude flagged it as a conflict with the form. **Root cause:** the prompt said to flag disagreements but never said that extra detail is not a disagreement. **Fix:** the prompt now defines both. Extra details are used, and a real price conflict is still flagged.
- **1 Jan 2027, duplicate warning:** a section already marked as a gap also got a "figure is missing" warning. **Fix:** the warning is skipped when a gap covers the section, so real warnings stand out.
- **1 Jan 2027, disappearing error:** after adding the duplicate prompt, editing any answer cleared every error message. **Root cause:** one line cleared all messages instead of only the prompt. Found by the browser test. **Fix:** only the duplicate prompt clears.
- **1 Jan 2027, a test changed real data:** tests share the live database, and an older test expected saving to fail. Once saving worked, it changed a test proposal. **Lesson:** automated tests should use a separate database, which is the first thing to improve after this demo.
- **1 Jan 2027, unreadable price accepted (found by hand):** "2,00000" with no currency was saved without a warning. **Root cause:** figures typed by a person were trusted completely, but trusted is not the same as readable. **Fix:** the page warns about misplaced commas and missing currency, whoever typed the figure.
- **1 Jan 2027, confusing refusal (found by hand):** approving a proposal that had just been withdrawn said only that the action was "not allowed while the proposal is draft". **Root cause:** the message described the database's state, not what happened to the person. **Fix:** it now names who acted first and when, and keeps the typed note.
- **1 Jan 2027, deleted timeline could be submitted (found by hand):** deleting [NEEDS INPUT] without answering removed the blocker and left only a warning. **Root cause:** the block looked for the marker, not for the answer. **Fix:** a section with no price or no timeline now blocks submission. The first fix still accepted "the timeline is 1", because any number counted. The second fix accepted only set wordings, so it wrongly blocked "before q2 of this year". **Final fix:** block only text that clearly has no answer, and leave unusual wording to the approver.
- **1 Jan 2027, PDF layout:** the footer was missing and a section title could sit alone at the bottom of a page. **Root cause:** a line spacing setting on the whole page made the PDF library drop the footer, and its "keep with next" option did not hold for short paragraphs. Checking only that a PDF existed would have missed both. **Fix:** spacing is set on the text, and each title is grouped with its first paragraph.
- **1 Jan 2027, blank page during a login outage:** with the login service unavailable, pages hung instead of explaining. **Root cause:** the library retries for about 30 seconds on its own. **Fix:** the check stops after 8 seconds and says that sign-in is unavailable. An outage is no longer treated as being signed out.
- **1 Jan 2027, old text after saving (found in live testing):** a saved edit closed the editor and showed the old text for a moment, as if it had failed. Submitting in that moment was refused as out of date. **Root cause:** the page closed the editor when the server replied, before the new text had loaded. **Fix:** closing the editor and showing the new text now happen together, and the button says "Saving…" until then.
- **1 Jan 2027, hesitant and repeated wording (found in live testing):** the Introduction gave the same fact twice, and deliverables sounded unsure ("you would receive"). **Root cause:** the rule to avoid promises was meant for benefits and approaches, but nothing said that agreed deliverables are different. **Fix:** the prompt asks for each fact once and firm deliverables, only for things that were supplied. Aims are still worded as aims.

## Reflection notes

- **Business questions to ask:** Who may approve, can they approve their own work, and does it depend on price? How long should client data be kept? Should a client be able to accept a proposal online?
- **Model choice:** see the Claude Sonnet row above.
- **Edge cases so far:** double clicks, stale tabs, retried requests, a lost reply from the email provider, and reopening a proposal while an email may be on its way.
