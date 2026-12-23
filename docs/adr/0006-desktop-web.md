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
8. **The screen is never empty between pages.** After signing in, the app's frame stays up while this device's data is opened, and says "Opening your threads" only if that takes more than a moment. Someone who is not signed in no longer sees the app's frame flash before the sign-in page: a three-line script (`first-frame.js`) runs before the first paint, because the Content Security Policy allows no inline script.
9. **Escape that closes the account menu does nothing else.** In a thread, Escape selects the last message; the menu takes the key first, as the tray and dialogs do.

## Consequences

- With the sidebar hidden, and on a phone-sized window, nothing on screen says who is signed in; Settings does. The threads sheet could carry the account row later.
- An answer on a wide window has less room before it runs under the tray (about half the window, not three quarters). "Jump to latest" covers the rest.
- Nothing around Google's button is faded or moved in, by rule: hiding its frame stops the button for everyone (found in production on 22 December).
- The look of Google's own button can't be seen in local tests, where Google is stood in for. It is checked on staging after each deploy.
