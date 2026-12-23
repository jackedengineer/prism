# ADR 0008: Signing in with Google without a pop-up, on iPhone and iPad

Status: accepted, 23 December 2026

## Context

Sign-in on the web is Google's own button, drawn by its script, which signs in through a pop-up window and hands our page an ID token. The phone app signs in through the same web page, opened in the system's sign-in browser (`/app-sign-in`).

On 23 December the owner could not sign in from Expo Go on an iPhone: the sign-in page opened and went no further. Google's documentation for the button says: "Due to ITP redirect mode is required for iOS." Our page uses pop-up mode everywhere, so this is not only the phone app's page: Safari on an iPhone or iPad is covered by the same sentence. Nothing here can run iOS Safari, so the failure itself was not reproduced; the server and the page were checked and are healthy.

## Decisions

1. **On an iPhone or iPad, the page goes to Google's sign-in page and comes back**, instead of opening a pop-up. Everywhere else Google's own button stays: it works there, and it is what the deploy check looks for.
2. **It is OpenID Connect's implicit flow for an ID token** (`response_type=id_token`, scope `openid email`), not the redirect mode of Google's button. Google answers at one fixed address of ours, `/google-return`, with the token after the `#`, where no server sees it. Our page takes it out of the address before anything else runs and sends it to the same endpoint the button's token goes to. The server changes nothing: it checks the same signature, audience and nonce. Google's button in redirect mode would instead post the token to a new server endpoint from Google's site, without our cookies; this needs no new endpoint and no secret.
3. **The same protections as before, plus one for the trip.** The nonce still ties the token to this browser through the server's cookie. A random state, kept in the tab's own storage with where to go on to, ties Google's answer to the tab that asked: an answer with another state, a second use, or one older than ten minutes is ignored. Where to go on to is only ever a path on our own site.
4. **Nothing is lost on the way.** What was typed before signing in, and whether sending is what asked for the sign-in, go in the tab's storage for the trip and are handed to the app on return (the one place carried text is written down; it is removed on return). The phone app's page comes back to its question, "Sign in to Prism on this phone?", without asking to sign in twice.
5. **The button is ours and looks as Google's does here**: the opposite of the page, with Google's mark on white, never the accent colour, which Google's branding does not allow. Google's script is not loaded where its button is not used.
6. **Saying no at Google is not an error.** The person is back where they were, with their words, and nothing is said. A token the server refuses, or an error from Google, is said in the sign-in dialog, where they can try again.

## What has to be set up

The return address must be on the Google sign-in client's list of authorised redirect URIs, once per site: `https://prism-staging.jacked.dev/google-return` and `https://prism.jacked.dev/google-return`. Until it is, Google shows "Error 400: redirect_uri_mismatch" to someone on an iPhone or iPad who presses the button.

## Consequences

- Two ways to sign in with Google now exist on the web, chosen by device. Both end at `/v1/auth/google` with the same kind of token.
- A sign-in on an iPhone reloads the app once, on return. The first frame is the app's own, so the screen is not empty meanwhile.
- The browser tests stand in for Google's page. The real one can only be checked on a deployed site by someone signing in, on an iPhone.
- If Google's pop-up turns out to fail somewhere else (another in-app browser), that place can be added to the one function that decides, `needsGoogleRedirect`.
