# ADR 0007: The phone catches up with the web

Status: accepted, 23 December 2026

## Context

Steps 7 and 8 changed the web only (ADR 0006): a signed-out visitor lands on the chat interface, sign-in is asked for in place, a new message leaves the end of the last answer in view, today's usage is a bar, and the list of models closes where it opened. The phone app still opened on a sign-in screen, showed a blank screen while an account opened, took every new message to the top of the page, said nothing about usage, and printed a dollar amount under every answer. The owner asked for those same changes on the phone, without making the phone match the web in everything.

Tray (ADR 0005) is unchanged: one tray, opposite the page, yellow for one thing, drafts never lose text, a second tap in the same place is a slip.

## Decisions

1. **Signed out, the phone opens on the chat interface.** The same screens run over a workspace that holds nothing and never connects (`openGuestWorkspace`, now in `packages/client` for both apps). Home has a small "Sign in" at the top right, in the tray's colours; signed in, the same place is a button to the account and settings. Nothing can reach the server as nobody: every call that needs a token fails before it is made.
2. **Sign-in is a sheet on the screen you are on**, and it says why it opened: "Sign in to send your message", "to choose a model", "to open this thread". The age and terms line and the links to the Terms and the Privacy policy are in the same sheet as the button, as both stores require. What was typed stays in the box and goes with the person (`carry`, shared with the web): it is sent on arrival if sending is what asked for the sign-in, and otherwise put back in the box. A failed or cancelled sign-in sends nothing. Going from signed out to signed in and back shows no loading screen: the screens that are up stay up until the next are ready.
3. **A new message rests 22% of the way down the page** (never less than 72 points, never more than 168), so the end of the last answer stays in view above it. The first message of a thread still goes to the top. The web's wide window uses the same idea (ADR 0006, decision 5); the numbers are the phone's own.
4. **Today's usage is a bar and a share, never money** (as ADR 0006, decision 19). Settings has a "Usage" section; by the message box a line appears once most of the day is used, and when it is used up says so and when to come back. The box is never locked. The reader (`useAllowanceRead`) and the wording (`allowanceView`) are one piece of code for both apps; the phone reads again when the app comes to the front and when an answer ends.
5. **An answer's receipt names the model and no amount**, on the phone and on the web. What an answer cost is not something a person on a daily allowance can act on; the share used is.
6. **The list of models closes from the model's chip, which does not move.** The list's foot is the message box's own row: what the list is for on the left, the chip where it was pressed. Opened from an answer ("Try another model"), where there is no chip, a close button is in that place instead. The second half of the tap that opened the list does not close it.
7. **Nothing new moves.** The sign-in sheet is the app's existing sheet (it slides; it fades under reduced motion). The usage bar is there when Settings opens and is not animated. The chip turning its arrow is a state, not a transition.

## Not decided here

- The list of models still shows what a typical answer costs. It is a way to choose between models, not a charge; whether it stays is the owner's call.
- A phone-sized web window still takes a new message to the top.
- Theme choice, the keyboard list and the sidebar are the web's and stay there.

## Consequences

- The old sign-in screen is gone. A phone with nobody signed in now runs the whole app, over an empty in-memory workspace; it opens no database and no connection.
- A link to a thread opened by someone who is not signed in lands on Home and asks them to sign in.
- An account's screens and a guest's are separate trees: nothing a guest had on screen is shown to the account, except the carried text.
- Text typed before signing in is held in memory only. If the app is closed during sign-in, it is lost.
- The server's allowance route is now called by the phone as well: on start, on coming to the front, and after each answer.
- None of this has been judged on a device. Feel (the sheet, the chip under the thumb, where a message rests) needs a real phone.
