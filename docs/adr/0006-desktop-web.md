# ADR 0006: The web app on a wide window

Status: accepted, 23 December 2026

## Context

Tray (ADR 0005) was designed at the thumb and carried to wide windows unchanged. Used on a desktop, the owner found: no sign of being signed in, earlier messages gone from view after every send, a sidebar that vanished without a transition, and a sign-in and sign-out that felt unfinished. The owner asked for these to be fixed on the web only, with the design system and the phone app left as they are.

References were opened and measured in a browser on 23 December 2026 (Gemini, Linear, Vercel, Notion, Raycast, Duck.ai, HuggingChat, the shadcn sidebar) and read in source (vercel/ai-chatbot, LibreChat, open-webui, assistant-ui). ChatGPT and Claude refuse automated browsers; only their help pages were read.

## Decisions

1. **The account lives at the foot of the sidebar**: a round mark with the first letter of the address, the address, and the sync line under it. Every reference with a sidebar puts identity there. The row opens a menu that repeats who is signed in and ends with Sign out. Settings moved into that menu. The menu is the browser's own popover, coloured as a small tray: the opposite of the page.
2. **Who is signed in is remembered on the browser** (`prism.who`: provider and email address, for one user id), so the row is right at once and offline. The server is still asked on every start; the remembered copy is removed on sign-out and never shown to another account. The privacy page says so.
3. **Signing out asks only when something would be lost** (changes not yet sent). Otherwise it happens at once, from the menu or from Settings, and the sign-in page says "You're signed out" once.
4. **On a wide window a new message rests about a third of the way down, not at the top** (`--land`, 32% of the window's height, between 80 and 320 px). This changes "your new message moves near the top" (brief A2, ADR 0005) for wide windows only. Gemini keeps 40 px of the previous turn in view and assistant-ui none; the owner's complaint was exactly that nothing earlier could be seen, so Prism keeps the end of the last answer readable. Still one scroll, made by Prism once; the page never follows the answer. A phone-sized window keeps the top, where every line is needed for the answer.
5. **The sidebar slides.** Its grid column closes to nothing in 240 ms on the system's ease-out curve, the sidebar keeps its width and is carried out with the column's edge, and the page takes the room in the same movement. All measured references animate the width (150 to 380 ms, decelerating). This is the one place a layout property is animated. While it leaves it can't be used, and the threads are in the tray from the first frame.
6. **Ctrl/Cmd+B still changes it at once**, unlike the references, which animate the shortcut too. Decision 10 of ADR 0005 stands: what a key does is there at once. Reduced motion is also instant.
7. **Sign-in on a wide window is one column in the middle**, a little above centre, under the mark; 400 px wide because that is the widest Google draws its button. Google's button is asked for as a pill and as the opposite of the page, like everything else you act with. A phone-sized window keeps the page that starts at the top. Help is at the foot for someone who can't get in.
8. **The screen is never empty between pages.** The first frame is the app's own for everyone (`index.html`), and whatever is on screen stays there until what replaces it is ready. (Until decision 10, a script hid that frame from people who weren't signed in, and the frame stood in after the sign-in page.)
9. **Escape that closes the account menu does nothing else.** In a thread, Escape selects the last message; the menu takes the key first, as the tray and dialogs do.
10. **Someone who isn't signed in lands on the interface itself.** The same shell, Home and tray, over a workspace that holds nothing (`data/guest.ts`): no account, no file on the browser, no connection. "Sign in" is a small tray-coloured pill at the top right of every screen, and at the foot of the sidebar with what an account is for. Nothing is answered without an account: the allowance is counted for each account, and the AI company's terms are agreed to by one.
11. **What was typed goes with the person.** Sending while signed out opens the sign-in dialog and leaves the text in the box. Signing in from that dialog sends it; signing in any other way leaves it in the box. The text is carried in the page's memory only (`data/carry.ts`). The interface stays on screen, in the same place, while the account's data is opened behind the dialog, then the account's own is drawn over it in one step.
12. **Sign-in is a dialog, 400 px wide, that says why it opened** ("Sign in to send your message"), with Google's button, the terms and a close button. A dialog rises into place as the page dims; it is never faded, because Google's frame stops drawing inside anything hidden, and what a key opened is there at once. Google's script starts loading when someone reaches for Sign in, not before: nothing of Google's loads for a visitor who never does. The full page is still what the phone app opens (`/app-sign-in`). A link to a thread, opened signed out, asks to sign in and opens there.
13. **Once signed in, the top right is the account**: the same menu as the sidebar's row, so it is there on a phone-sized window and with the sidebar hidden. Signing out ends on the interface, which says so once.
14. **Settings is one column of groups of rows**: what a thing is on the left, the one control for it on the right, no Save button. It gains the theme (device, light or dark; kept on the browser by `public/theme.js` and `data/theme.ts`, applied before the first frame, and it stays through signing out) and the list of keys.
15. **The sidebar's threads are under the day they were last active**, counted on this device's calendar, with pinned threads first. Headings are part of the same virtualised list. The tray's sheet has none: each of its rows says when.
16. **Copy is beside your own message** on a wide window with a mouse, in the room the column leaves before a bubble, so no line of text moves. A phone-sized window is unchanged: the keys and the tray copy there.

## Consequences

- A signed-out visitor's first screen now runs the app's code, not a small sign-in page. It opens no database and no connection, and the first-load budget is unchanged.
- Two things on a wide window open the account menu: the sidebar's row, which says who and how sync is, and the top right.
- An answer on a wide window has less room before it runs under the tray (about half the window, not three quarters). "Jump to latest" covers the rest.
- Nothing around Google's button is faded or moved in, by rule: hiding its frame stops the button for everyone (found in production on 22 December).
- The look of Google's own button can't be seen in local tests, where Google is stood in for. It is checked on staging after each deploy.
