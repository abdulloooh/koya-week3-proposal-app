# Koya Talent Proposal App

A small web app that turns discovery-call notes into a client proposal. A salesperson fills in a form, Claude drafts six sections, the salesperson edits them, an approver approves, and only then is the proposal emailed to the client as a private link and PDF. Every step is logged.

**Live app:** https://koya-week3-proposal-app-bay.vercel.app (login details are in the project submission, not here)

**Demo video:** https://youtu.be/50udTe7JZ0E

## How it works

1. **Form:** 11 intake fields and optional notes. Only three fields are required.
2. **Draft:** Claude writes the six sections. Missing or conflicting details become `[NEEDS INPUT]` with a question, never a guess.
3. **Edit:** change a section by hand, or ask Claude to rewrite only that one. Every version is kept.
4. **Approve:** another person approves or rejects with a note, and the salesperson is emailed the decision. Changing an approved proposal cancels the approval.
5. **Send:** the client gets an email with a read-only link and can download the PDF. They need no login.

**Where "Koya Talent" and the standard lines come from:** not from the form or from Claude's own ideas. The company's [proposal](assets/proposal-template.md) and [email](assets/client-email-template.md) templates supply the Koya Talent name and sign-off, the line saying the price is an estimate, and the line about sending an agreement. Every proposal gets these. Everything else comes from the form, the call notes or a person's edits.

**Why every proposal shows "Last updated":** it is the time the proposal was last saved, read from the database, not the time the page was opened. The team and the client can tell whether they are reading the same version.

## Why it is simple

One Next.js app does everything: pages, server code, PDF and email. There are no extra services to run, and the approval rules live in one place, the database. See [docs/decisions.md](docs/decisions.md) for each choice and its trade-off.

| Part | Used for |
| --- | --- |
| Next.js and TypeScript on Vercel | Pages and server code |
| Supabase | Database and logins |
| Claude Sonnet | Writing and rewriting sections |
| Resend | Approval, decision, client and failure emails |
| React PDF | The PDF |

## Roles and security

- **Salesperson:** create, edit, submit and send. **Approver:** approve or reject. Nobody can approve their own writing.
- The server checks the role on every request, and the database checks it again.
- Row Level Security is on for every table with no public rules, so browsers cannot read the database at all. Only our server can, with the secret key.
- The publishable key is used only on the server to check logins. It cannot read any table.
- Client links use a long random code. They show only approved text and stop working if the proposal is reopened.
- Emails are really sent, but in this demo they all go to the owner's inbox, never to the client, the approver or a reviewer. The email service's test mode allows nothing else until a domain is verified. Reviewers can read the client email and open the link in the app, and **Activity** shows whether each email was accepted.

## Limits

| What | Limit |
| --- | --- |
| Claude requests (new drafts and section rewrites) | 60 an hour for the whole app, to protect the budget. Failed attempts count |
| Names and company | 120 to 160 characters |
| Longer form answers | 1,000 or 4,000 characters |
| Call notes | 20,000 characters |
| One proposal section | 10,000 characters |

The form and the server both check these, and refuse missing required answers and invalid emails or dates.

## When something fails

- A failed or cut-off Claude reply is never saved. The last good text stays, with an error and Retry.
- A failed PDF, email or log save leaves the proposal approved, and a retry cannot send two emails.
- Failures show on the proposal and on the Activity page, and email an alert.
- Reviewers can trigger failures safely. See [docs/demo-guide.md](docs/demo-guide.md).

## What I improved from my first two projects

- **Failures reach a person.** They show on the page and email the team, instead of waiting in a log.
- **Claude gets less data.** One proposal at a time, without the client's email address.
- **I check what the AI says, not only its figures.** I compared its statements with the form and notes, and fixed the instructions where it was wrong. See [docs/expected-results.md](docs/expected-results.md).

## Set it up yourself

You need Node.js 22, and accounts with Supabase, Anthropic and Resend.

1. Run `npm install`.
2. In the Supabase **SQL Editor**, run these files once each, in order: `supabase-setup.sql`, `supabase-migration-002-logins.sql`, `supabase-migration-003-client-details.sql`, `supabase-migration-004-submit-message.sql`. They create the tables, turn on Row Level Security, and give access only to the server. Each explains itself in comments.
3. Copy `.env.example` to `.env.local` and fill it in:

   | Name | What it is |
   | --- | --- |
   | `SUPABASE_URL` | Your project's address |
   | `SUPABASE_SERVICE_ROLE_KEY` | The secret key. Server only |
   | `SUPABASE_PUBLISHABLE_KEY` | Used on the server to check logins |
   | `ANTHROPIC_API_KEY` | Claude key |
   | `RESEND_API_KEY` | Email key |
   | `EMAIL_FROM` | Sender, such as `Koya Talent <onboarding@resend.dev>` |
   | `DEMO_RECIPIENT_EMAIL` | The inbox that receives every email in this demo |
   | `APP_BASE_URL` | Optional. The address used in client links |
   | `ENABLE_FAILURE_SIMULATION` | `true` shows the failure testing panel. Leave empty in real production |

4. Create the two logins with `npm run seed:users`. The comments in `scripts/seed-users.ts` say what it needs.
5. Run `npm run dev` and open http://localhost:3000.
6. To deploy, import the repo into Vercel, add the same settings for Production, and deploy.

Checks: `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`.

## Documents

- [docs/one-page-overview.pdf](docs/one-page-overview.pdf): the whole system in two pages
- [docs/expected-results.md](docs/expected-results.md): expected results, written before testing, and what happened
- [docs/decisions.md](docs/decisions.md): choices, trade-offs, failures and fixes
- [docs/demo-guide.md](docs/demo-guide.md): sample answers and how to test failures
