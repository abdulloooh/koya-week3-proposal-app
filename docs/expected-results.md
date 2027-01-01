# Week 3 expected test results

Expected results written on 31 Dec 2026, before building or running tests. Don't change them to fit what happens. Afterwards, record what actually happened, mark **Pass**, **Partial** or **Fail**, and describe every real failure and fix. Use fictional client data only.

| Test case | Expected result | Actual result | Passed? | Notes or fix made |
| --- | --- | --- | --- | --- |
| Normal proposal generation | A complete intake produces a clear six-section proposal that matches the client's needs, scope, price and timeline, and is saved as a draft. | | | |
| Missing information | When important details such as price are left out, the proposal marks those gaps and asks for the missing information instead of guessing. It cannot go for approval until the gaps are filled. | | | |
| Supporting material used | Relevant details that appear only in the supporting notes are used in the appropriate sections, and unrelated notes are left out. | | | |
| Section regeneration | Regenerating or editing one section changes only that section. Earlier manual edits to other sections remain after refreshing. | | | |
| Human approval before sending | Nothing reaches the client before approval. A rejected proposal returns to the salesperson with the approver's reason, and changing an approved proposal requires a new approval. | | | |
| Final delivery and logging | After approval, the client receives an email with a working read-only link and can save the same proposal as a PDF. The proposal is marked sent, and its history shows who approved it and when it was sent. | | | |
| Failure handling | If Claude, approval, PDF creation, email or logging fails, the user sees which step failed and can recover. Previous good content stays unchanged, and a retry doesn't send a duplicate email. | | | |

## How to run each test

Run tests 1–4 locally as you build. Run the final pass after Prompt 6. Use separate fictional proposals so one test doesn't affect another.

1. **Normal proposal generation:** Fill in all 11 fields. Include a specific price, such as ₦1,800,000, and timeline, such as 4 weeks. Compare every section with the input. Refresh and confirm the draft was saved.
2. **Missing information:** Leave **Estimated Pricing** and **Proposed Timeline** blank and add no supporting material. Check that Claude marks both gaps. Also read the other sections for invented figures. Try **Submit for approval**, then fill in the gaps and submit again.
3. **Supporting material used:** Paste: "Staff currently record orders in a WhatsApp group. The client needs the new system to support Yoruba receipts." Add an unrelated sentence: "Our office cat is named Biscuit." Check where the WhatsApp and Yoruba details appear, and confirm the cat doesn't. Optionally, on a separate proposal, give a conflicting price in the notes and check that the conflict is flagged.
4. **Section regeneration:** Edit **Introduction** by adding a distinctive sentence and save. Copy the other sections' text or take a screenshot. Regenerate **Proposed Solution** with "Make this shorter and use two bullet points." Refresh and compare all sections and the version history.
5. **Human approval before sending:** On a draft, check that sending is disabled. Also send a direct request to the server, replacing PROPOSAL_ID with the ID from the proposal's URL:
   ```bash
   curl -i -X POST http://localhost:3000/api/proposals/PROPOSAL_ID/send
   ```
   Repeat while pending approval and after rejection. No email should arrive. Reject with a reason, revise, resubmit and approve. Then reopen the approved proposal for editing and confirm it needs approval again.
6. **Final delivery and logging:** On the **Vercel production link**, approve and send a complete proposal. Check the inbox of your Resend account. Open the link in a private window and download the PDF. Check the Activity panel for the generation, approval and delivery records. Clicking send again must not send a second email.
7. **Failure handling:** Locally, set `ENABLE_FAILURE_SIMULATION=true` in `.env.local`, restart `npm run dev`, and use the **Local failure testing** panel.
   - Trigger a **truncated Claude response** and regenerate a section; then trigger a **Claude API error** and generate a new proposal. Check that old content remains and no partial proposal is saved.
   - Trigger **approval save**, **PDF creation**, **email delivery** and **event logging** failures one at a time, then try the matching action and retry.
   - For a real email failure, temporarily set `RESEND_API_KEY=` (empty) or an invalid value such as `re_invalid` in `.env.local`, restart, and send an approved proposal. Restore the real key, restart, and click **Retry sending**.
   - As an alternative Claude failure, temporarily change the model constant in `lib/claude.ts` to an invalid ID, regenerate, then restore the original ID. Don't commit the invalid value.
   - Turn `ENABLE_FAILURE_SIMULATION` back to `false` when finished.

## Writing up
Record the actual wording or behavior you observed in your own words. If a test failed at first and passed after a fix, write **Pass** only if the final test fully passed, and explain the original failure and fix in **Notes or fix made**. Include a note if you traced an AI statement back to its source.

## Additional tests: logins and roles

Expected results written on 1 Jan 2027, before building or testing logins. The seven original tests above are unchanged. Because every internal page now needs a login, run them while signed in as the right person.

| Test case | Expected result | Actual result | Passed? | Notes or fix made |
| --- | --- | --- | --- | --- |
| Logged out | Every internal page sends a visitor to the login page, and internal API calls return 401. The client's proposal link still opens without a login. | | | |
| Salesperson can't approve | A salesperson sees no Approve button. Calling the approval API directly is refused with "You don't have permission", the proposal stays pending, and the attempt is logged with their name. | | | |
| Approver permission | An approver can approve or reject a proposal someone else wrote. The history shows the approver's real name from their account, not a typed name. An approver can't create, edit or send a proposal. | | | |
| No approving your own work | If someone who wrote any part of a proposal later becomes an approver, the database refuses their decision on that proposal. | | | |
| Account without a role | Someone who can sign in but has no role gets no access and sees a clear message. | | | |
