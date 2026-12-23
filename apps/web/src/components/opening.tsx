/**
 * Signed in a moment ago, and the app is opening this device's data. It shows the app's frame,
 * the same first frame as any other start (index.html), so the screen is never empty between
 * the sign-in page and the app. Words only appear if it takes long enough to wonder.
 */
export function Opening() {
  return (
    <div className="shell">
      <aside className="sidebar" aria-hidden="true" />
      <div className="stage">
        <p className="opening-note" role="status">
          Opening your threads
        </p>
      </div>
    </div>
  );
}
