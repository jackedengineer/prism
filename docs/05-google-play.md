# Publishing on Google Play

What to enter in Play Console for the app as it is now, and in what order. The answers describe what the code does. **If a change collects new data, adds a permission or adds an AI company, update this file in the same change.** The rules behind it are in [04-store-rules.md](04-store-rules.md). Google changes its forms, so the wording there may differ a little from this page.

## Order

1. **Create the app.** Play Console → Create app. Name `Prism`, language English, type App, Free. (Free can't become paid later; purchases inside a free app are fine.)
2. **Internal testing, for your own phone.** Testing → Internal testing → Create release. Upload the `.aab` from the `production` build on expo.dev, add yourself as a tester, and open the tester link on the phone. This works before the forms below are finished. Remove Prism from the phone first if it was installed from an APK: Google signs its copy with a different key.
3. **App content.** Policy and programs → App content. Use the answers below.
4. **Store listing.** Text and images are below.
5. **Closed testing.** Create a closed track, promote the release, and add the testers' Google addresses. **At least 12 people must have opted in for 14 days in a row.** Add 14 or 15, because if someone leaves and fewer than 12 remain, the days no longer count. Ask them to use the app during the test: Google asks how testing went.
6. **Apply for production** from the Dashboard once the 14 days are done. Google usually answers within 7 days.

## App content

| Form | Answer |
|---|---|
| Privacy policy | `https://prism.jacked.dev/privacy` |
| Ads | No ads |
| App access | Some functions need sign-in. Give the reviewer account below |
| Target audience | 18 and over only. Doesn't appeal to children |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | No health features |
| Advertising ID | Not used |

**Reviewer account.** Make a new Google account just for this, with 2-Step Verification off, sign in to Prism with it once, allow Anthropic and ask a question. Enter its address and password in App access with this note:

> Tap "Continue with Google", then sign in with this Google account in the browser page that opens, and tap Continue. The first message asks for permission to send it to Anthropic: tap "Allow Anthropic". To report an answer, tap Report under it. To delete the account: Settings, Delete account.

## Data safety

- Does the app collect or share user data? **Yes**
- Is all of it encrypted in transit? **Yes**
- How do people create an account? **OAuth** (Google)
- Delete account address: `https://prism.jacked.dev/delete-account`
- Can people delete some data without deleting the account? **Yes** (any thread, in the app)

| Google's type | Collected | Shared | Required | Purpose | What it is |
|---|---|---|---|---|---|
| Personal info → Email address | Yes | No | Yes | Account management | From Google sign-in |
| Personal info → User IDs | Yes | No | Yes | Account management | Google's number for the account, and ours |
| Messages → Other in-app messages | Yes | No | Yes | App functionality | Questions, answers, titles, drafts, and reports of an answer |
| App activity → App interactions | Yes | No | Yes | App functionality | Which model answered, how long the answer was, what it cost |
| App info and performance → Crash logs | Yes | No | Yes | App functionality, Analytics | Sentry; no message text |
| App info and performance → Diagnostics | Yes | No | Yes | Analytics | Start-up and answer speed; not linked to an account |
| Device or other IDs | Yes | No | Yes | App functionality, Security | A random number for each device signed in |

None of it is processed only for a moment, so answer **No** to "processed ephemerally" each time.

**Why "Shared" is No.** Google leaves out companies that process data for us, and transfers people agree to after a clear notice. Anthropic is covered by both: the app names it and asks before the first message. Check this again before adding an AI company.

**Everything else is No:** name, location, contacts, photos, files, audio, calendar, health, financial information, web history, advertising.

## Content rating

Category: the one for all other apps, not a game or a social network. Answer for what the app can show:

- People can't talk to each other or share content with each other in the app. The AI writes the answers.
- It doesn't share anyone's location, sell anything, or offer gambling.
- Violence, sex, drugs, hate: the app contains no such content of its own. If a question asks about AI-generated or unrestricted content, say yes, and that answers come from an AI that is told to refuse it.

## Permissions

Internet, network state and vibration. None needs a declaration. CI fails if another one appears (`apps/mobile/scripts/check-permissions.mjs`). Play Console lists the final set after the upload; compare it once.

## Store listing

**App name** (30 characters at most)

> Prism: AI chat

**Short description** (80 at most)

> Ask Claude, see what each answer costs, and keep it on your phone and the web.

**Full description**

> Prism is a calm place to ask an AI and keep the answers.
>
> Ask on your phone and carry on in your browser. Your threads stay in step on every device where you sign in.
>
> • Choose the model. Pick a faster or a deeper Claude model for each question.
> • See the cost. Every answer says which model wrote it and what it cost.
> • Works with a bad connection. Read your threads offline. A message you write offline waits, and goes when you're back.
> • Your permission first. Prism names the AI company and asks before it sends anything. You can take that back in Settings.
> • Easy to leave. Delete a thread or your whole account in the app, for good.
> • Made to be read. Light and dark, and text that follows your phone's size setting.
>
> No ads. We don't sell your data or train AI on your messages.
>
> Answers come from AI and can be wrong, so check anything that matters. You can report an answer in two taps. There is a daily limit on answers.
>
> Prism is for people aged 18 and over. It is made by an independent developer, and isn't made or endorsed by Anthropic. Claude is a trademark of Anthropic.

**Category:** Productivity. **Email:** trainwithchirag@gmail.com. **Website:** `https://prism.jacked.dev`

**Images**

| What | File |
|---|---|
| Icon, 512 × 512 | `apps/mobile/store/icon-512.png` |
| Banner, 1024 × 500 | `apps/mobile/store/feature-1024x500.png` |
| Phone screenshots, at least 2, better 4 | Take these on the phone: Home, an answer, the model list, Settings. They must show the real app. Hide anything private |

Google shows the developer's name on the listing, and may show an address and more for some account types. Look at the preview before publishing.
