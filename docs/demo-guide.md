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

## Seeing an error safely

1. Open a sample in Chrome and press Cmd+Option+I (Mac) or F12 (Windows).
2. In the **Network** tab, change **No throttling** to **Offline**, then click **Generate proposal**.
3. The page explains that the connection was lost, and every answer is still there.
4. Change back to **No throttling** and click **Try again**.

## Checking a proposal against its source

Open any proposal and expand **Submitted answers and notes** at the bottom to compare Claude's text with what was entered.
