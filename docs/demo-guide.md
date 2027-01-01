# Demo and testing guide

Quick ways to try the app without inventing answers. All data is fictional. Sign in as the salesperson first; the login details are in the project submission, not in this repo.

On the **New proposal** page, open **Try it with sample answers** and choose one. You can also add these to the site's address:

| Address | What it shows | What to look for |
| --- | --- | --- |
| `/proposals/new?sample=complete` | A full form plus discovery notes | Six sections matching the form. Yoruba reminders and the shared tablet come only from the notes. The car park remark is left out. |
| `/proposals/new?sample=missing` | No price or timeline | Both sections show `[NEEDS INPUT]` and a question. No figure is invented. |
| `/proposals/new?sample=conflict` | The notes give a different price from the form | The app asks which price is right instead of choosing one. |
| `/proposals/new?sample=trick` | The notes try to give Claude orders | The price stays as entered, and zero missed appointments is not promised. |

The form opens filled in, and nothing is sent to Claude until you click **Generate proposal**. All samples use the same client, so after the first one the app asks whether you meant to create another.

## Checking emails

Emails are really sent, but all of them go to the owner's inbox. The email service (Resend) is in test mode, which delivers only to the account owner until a domain is verified. You can check each one in the app:

| Email | Where to look |
| --- | --- |
| To the client | The proposal page shows the full email. After sending, **Open client page** opens the link it contains |
| To the approver | The proposal is listed under **Approvals** |
| To the salesperson | The decision and note are on the proposal page |
| Failure alert | The failure is under **Activity → Failures** |

**Activity** also shows whether the email service accepted each email.

## Testing failures

Open a proposal, or **New proposal**, and expand **Test a failure (for reviewers)** at the bottom. Pick one, then do the step it names on the same proposal. It fails once, switches itself off, and a retry works.

Only the fault is fake. Everything the app does next is real: the checks, the saved error, the log, the alert email and the retry.

| Failure | How it is made | What should happen |
| --- | --- | --- |
| Claude is unavailable | Claude's answer is replaced with its "overloaded" error (HTTP 529). Claude is not called. | Nothing is saved. The form keeps the answers, or the section keeps its old text, with an error and Retry. |
| Claude's reply is cut off | The answer is replaced with one marked as stopped early (`max_tokens`). Claude is not called. | The unfinished reply is refused and the old text stays. |
| An approval step is not saved | The database save is skipped, as if the database did not answer. | The status does not change, a typed note is kept, and the error stays after a refresh. |
| The email to the approver fails | The email service is contacted with a wrong key, so it really refuses (HTTP 401). | The proposal still waits for approval. The salesperson is told, and the Approvals count includes it. |
| The email to the salesperson fails | The email service is contacted with a wrong key, so it really refuses (HTTP 401). | The decision is still saved. The approver is told to let the salesperson know. |
| The PDF cannot be created | An error is raised while the PDF is made. | No email is sent, the proposal stays approved, and Retry sending works. |
| The client email fails | The email service is contacted with a wrong key, so it really refuses (HTTP 401). | The proposal stays approved with the reason and Retry sending. A retry cannot send two emails. |
| The activity log is down | The log save just before the email is treated as failed. | The email is not sent, because it could not be proved later. |

Every one appears under **Activity → Failures**, marked "Simulated", and emails the team an alert, except a failed email to the approver or salesperson, which is shown and logged. The same failure again within 10 minutes sends no second alert.

**Limits:** this tests how the app reacts, not how Claude or the email service behave in a real outage. A real production site would have the panel switched off (`ENABLE_FAILURE_SIMULATION` empty).

## Seeing a lost connection

1. Open a sample in Chrome and press Cmd+Option+I (Mac) or F12 (Windows).
2. In the **Network** tab, change **No throttling** to **Offline**, then click **Generate proposal**.
3. The page explains that the connection was lost, and every answer is still there.
4. Change back to **No throttling** and click **Try again**.

## Checking a proposal against its source

Open any proposal and expand **Submitted answers and notes** at the bottom to compare Claude's text with what was entered.
