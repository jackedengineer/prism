# Store rules: Google Play and App Store

Read from the stores' own pages on 17 December 2026, and Google's again on 22 December, unless marked otherwise. The answers to give Google Play are in [05-google-play.md](05-google-play.md). Policies change, so this is a living document. It is a build plan, not legal advice.

## 1. How we avoid a mess at the end

1. **One owner.** One person keeps this file current and reads both stores' policy updates every month.
2. **Part of "done".** A feature isn't finished until its rows in section 3 pass.
3. **In the stores early.** The app goes to Google's internal testing and Apple's TestFlight in Phase 1, not in the last weeks before launch.
4. **Answers live with the code.** Data safety answers, permission reasons and reviewer notes sit in the repository. A change to data collection or permissions must update them in the same pull request.
5. **Checked by machine.** Every build checks the permission list, target version, native libraries, download size, and that the privacy and deletion pages are reachable.

## 2. Start now, because these take time

| Item | Why it can't wait |
|---|---|
| **Company developer accounts** with Google and Apple | Google makes personal accounts created after 13 November 2023 run a closed test with at least 12 people for 14 days in a row before launch. ([Google](https://support.google.com/googleplay/android-developer/answer/14151465)) The page doesn't mention company accounts, so confirm this when signing up |
| **A D-U-N-S number** for the company | Google needs it for a company account, and it can take a while. Google also shows the company's legal address and a developer phone number publicly ([Google](https://support.google.com/googleplay/android-developer/answer/13628312)) |
| **EU trader status** with Apple | Needed to sell in the EU ([Apple](https://developer.apple.com/news/upcoming-requirements/)) |
| **The name** | The store listing, app ID and icon depend on it |
| **AI provider contracts** | Minimum age, use of their names, data retention, and whether they act only on our instructions |
| **Privacy policy and terms** | Needed on the listing and inside the app |
| **Legal advice on child safety and US age laws** | Several state laws are active, delayed or in court |

Run the 12-person closed test even if it isn't required. It is a cheap rehearsal.

**Decided:** we publish from the owner's **personal** Google Play developer account, created after 13 November 2023, so the closed test is required: at least 12 testers opted in for 14 days in a row before production access can be requested. The owner recruits and runs the testers. Plan for it: the closed-test build has to be ready about three weeks before the intended launch (14 days of testing plus Google's review of the production access request), and testers must stay opted in for the whole 14 days.

## 3. Requirements

### AI content

| Rule | What we build | Phase | Proof |
|---|---|---|---|
| People can report an AI answer without leaving the app ([Google](https://support.google.com/googleplay/android-developer/answer/13985936)) | **Report** on every answer, two taps. Extended to Compare and shared threads as those arrive | 1, then 2 and 4 | Automated test on every answer type |
| Prevent restricted content, especially anything harming children (Google), and filter it (Apple 1.2) | At launch: only Claude models, which decline it, and the limits in our instructions ([ADR 0004](adr/0004-safety-at-launch.md)). Google calls filters a best practice, not a requirement. Our own check on questions and answers comes before a second AI company | 1 | Fixed test set, run on each model change |
| Reports lead to action (both) | Every report raises an alert, and an account can be blocked (runbook, "Reports"). The app promises no reply time | 1 | Monthly drill |
| Shared public threads need terms accepted first, reporting of the thread and its author, and blocking ([Google](https://support.google.com/googleplay/android-developer/answer/9876937), Apple 1.2) | Terms at sign-up. Report and block on every shared page. We can take a page down | 4 | Tested signed out, in the app and on the web |
| Published contact details (Apple 1.2) | Support address in Settings and on the listing | 1 | Visible in the app |

### Accounts and data

| Rule | What we build | Phase | Proof |
|---|---|---|---|
| Delete the account **in the app** and from **a web page that works without the app** ([Google](https://support.google.com/googleplay/android-developer/answer/13327111), Apple 5.1.1(v)) | Settings → Account → Delete, and a public page naming the app. Freezing an account doesn't count. [Sign in with Apple access is revoked](https://developer.apple.com/support/offering-account-deletion-in-your-app/) too | 1 | Deletion test checks every place data is stored |
| Clear permission before personal data goes to outside AI companies (Apple 5.1.2(i), and Google's [user data policy](https://support.google.com/googleplay/android-developer/answer/10144311)) | One screen before the first message, naming the companies. A clear yes, recorded for each company. No pre-ticked boxes. Closing it isn't a yes. A switch for each company in Settings | 1 | Server refuses a run to any company without consent |
| Privacy policy in the app and on the listing, as a public page, not a PDF (Google) | Linked from sign-in and Settings | 1 | Link check in every build |
| Another private sign-in option if Google sign-in is offered (Apple 4.8) | Sign in with Apple, added with the paid Apple account and before the App Store. Google Play doesn't ask for it | Before the App Store | Present on iPhone |
| Data safety form is accurate ([Google](https://support.google.com/googleplay/android-developer/answer/10787469)) | Draft in section 4 | 1 | Reviewed with each release |

### Payments

| Rule | What we build | Phase | Proof |
|---|---|---|---|
| Digital purchases use the store's own system (both, with exceptions) | App Store and Google Play purchases inside the apps | 4 | Test purchases on both |
| Plans sold on the web must also be sold in the app (Apple 3.1.3(b)) | Same plans and credit in all three places | 4 | Catalogue check |
| Purchased credit never expires (Apple 3.1.1) | Separate balances for allowance and credit | 2 | Balance test over a month change |
| Confirm each purchase within three days, or Google refunds it ([Google](https://developer.android.com/google/play/billing/integrate)) | The server confirms it, with the account ID attached before buying | 4 | Test with the app closed straight after paying |
| Restore purchases (Apple 3.1.1) | Restore button, plus automatic restore on sign-in | 4 | Tested on a new phone |
| Price, billing period, renewal and how to cancel are clear before buying, without extra taps ([Google](https://support.google.com/googleplay/android-developer/answer/9900533)) | Plan screen shows all of it, with a visible close button | 4 | Design review |
| Easy online cancelling, reachable from the app (Google) | Settings → Plan → Cancel opens the right store | 4 | Tested for each store |

In the US, both stores now allow links to outside payment. Leave that out of version 1. Google's scheme has its own reporting duties and [fees](https://support.google.com/googleplay/android-developer/answer/16497028).

### Permissions

Ask only at the moment of use, with a plain reason, and keep working if the answer is no.

| Permission | When | If refused |
|---|---|---|
| Notifications | After the first answer that took long enough to leave | Unread dot in the app |
| Camera | Tapping Camera | Photo picker still works |
| Microphone and speech | Tapping the dictation button | Keyboard still works |

**Never requested:** photo library, all files, contacts, location, SMS, call log, accessibility service, drawing over other apps, exact alarms, local network. Use the system photo picker, because Google allows broad photo access [only when pickers aren't enough](https://support.google.com/googleplay/android-developer/answer/14115180). No background service at launch, since each type needs its own declaration and video. Libraries sometimes add permissions, so CI compares the built app with this list.

### Technical

| Rule | What we build | Phase | Proof |
|---|---|---|---|
| Target Android 16, API 36 ([Google](https://support.google.com/googleplay/android-developer/answer/11926878)) | Expo SDK 58 already does | 0 | Build check |
| Support 16 KB memory pages ([Google](https://developer.android.com/guide/practices/page-sizes)) | Check every native library before adopting it | 0 | Alignment check in CI |
| Content runs edge to edge, predictive back works, large screens can't be locked to portrait ([Android 16](https://developer.android.com/about/versions/16/behavior-changes-16)) | In the design from the start. Layouts adapt to tablets and foldables in Phase 1 and are polished in Phase 4 | 1 | Screenshot tests at phone, foldable and tablet sizes |
| Crash rate below 1.09% and freeze rate below 0.47% ([Android vitals](https://developer.android.com/topic/performance/vitals)) | Our own limits are 0.3% and 0.2% | 1 | Dashboard and alert |
| Memory limits affect store visibility from February 2027 (same page) | Memory budget in the architecture | 1 | Nightly trace on a 4 GB phone |
| Downloaded updates must not change features (Apple 2.5.2) | Over-the-air updates for fixes only | 1 | Release checklist |

### Brand and listing

| Rule | What we build | Phase | Proof |
|---|---|---|---|
| Don't suggest a link with another company, or use its logo without permission ([impersonation](https://support.google.com/googleplay/android-developer/answer/9888374), [trademarks](https://support.google.com/googleplay/android-developer/answer/9888072)) | Model names as plain text, with **our own neutral marks, not provider logos**. No model names in the app title or icon | 1 | Design review |
| Reviewers can reach everything behind sign-in ([Google](https://support.google.com/googleplay/android-developer/answer/9859455)) | A review account with credit and sample content, and no one-time code | 1 | Signed in from a clean phone before each submission |
| [Financial](https://support.google.com/googleplay/android-developer/answer/13849271) and [health](https://support.google.com/googleplay/android-developer/answer/14738291) declarations, required from every app even with no such features (Google) | Answered before the first closed test | 1 | Checked each release |
| Content rating, ads, and target audience declared (Google) | Answers kept in the repository | 1 | Checked each release |

### Age

Launch for **18 and over**. Google doesn't require that for AI chat on the pages I read. It is the simpler choice while provider terms and US state laws are checked. Two effects to plan for: Apple [blocks 18+ apps in Australia, Brazil and Singapore](https://developer.apple.com/news/?id=f5zj08ey) until it has confirmed the person is an adult, and the sign-in screen must state the age. Google's [age signals page](https://support.google.com/googleplay/android-developer/answer/16569691) and news reports disagree about which state laws are in force, so get legal advice before launch.

## 4. Draft data safety answers

This is the plan for the finished product. **What to answer for the app as it is now is in [05-google-play.md](05-google-play.md).**

| Data | Collected | Why | Notes |
|---|---|---|---|
| Email, name, account ID | Yes | Account | |
| Messages | Yes | The app's main function | Stored and synced, so it can't be called temporary |
| Photos, files | Yes, only those attached | The app's main function | |
| Purchase history | Yes | Account | |
| Crash and performance data | Yes | Fixing problems | Never contains message text |
| Device ID for notifications | Yes | Notifications | |
| Audio | No | | Only if dictation stays on the device. Otherwise this answer changes |
| Location, contacts | No | | |

- **Encrypted in transit:** yes, for everything.
- **Deletion available:** yes, with the web address.
- **Shared with others:** AI companies needn't be listed if they process data only on our instructions. Check each contract, including companies reached through OpenRouter. If one doesn't qualify, declare it or leave it out.

Apple's privacy labels use the same facts.

## 5. Dates to watch

| Date | What |
|---|---|
| 12 January 2027 | Apple: [new age rating answers](https://developer.apple.com/news/?id=yxkh08us) are due |
| 27 January 2027 | Google: new subscription discount disclosures, and stricter contact permissions. Neither affects version 1 |
| 1 February 2027 | Google: updates must support 16 KB memory pages |
| February 2027 | Google: memory use starts to affect store visibility |
| During 2027 | Google: [developer verification](https://developer.android.com/developer-verification) expands worldwide |
| Around August 2027 | Google usually raises the required Android version. Not announced on the pages I read |

## 6. Before each release

- [ ] Permission list matches section 3
- [ ] Data safety and privacy labels match what the app sends
- [ ] Report, delete account, restore and cancel all work on a clean install
- [ ] The web deletion page works while signed out
- [ ] The review account signs in and has credit
- [ ] Crash, freeze, start time and memory are within budget on both reference phones
- [ ] Listing text and screenshots show the real app and name no partner we don't have

## 7. Still to confirm

- Whether company accounts skip the closed test (only matters if we move to a company account later; the personal account needs it).
- Standard store fees for our account type and countries.
- Each AI provider's rules on minimum age, naming and reselling.
- Which US state age laws apply on launch day.
- Whether Apple's rules for mini apps and chatbots (4.7) cover our HTML previews.
