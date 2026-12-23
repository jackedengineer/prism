// Runs before the first paint. The first frame is the app's own (index.html), which is wrong
// for someone who isn't signed in: they are about to see the sign-in page, not the app.
try {
  if (!localStorage.getItem("prism.account")) document.documentElement.dataset.signedOut = "";
} catch {
  // Storage is blocked: the app's frame shows for a moment, as it always did.
}
