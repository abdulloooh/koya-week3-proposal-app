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
| Internal pages have no login | Reviewers can test the full flow in a private window. Only fictional data is used. | Anyone with the link can use the demo. A real version needs sign-in and separate salesperson and approver roles. |

## Test failures and fixes

- **31 Dec 2026, database rules (offline test):** the first run failed at "begin send" with `approval_mismatch`, and the later sending checks failed as a result. **Root cause:** the latest approval was found by timestamp, and two decisions had the same timestamp in the test database. **Fix:** approvals and events now have a sequence number, which always gives one clear order.

## Reflection notes

- **Business questions to ask:** Who may approve, and does it depend on price? How long should client data be kept? Should a client be able to accept a proposal online?
- **Model choice:** see the Claude Sonnet row above.
- **Edge cases so far:** double clicks, stale tabs, retried requests, a lost reply from the email provider, and reopening a proposal while an email may be on its way.
