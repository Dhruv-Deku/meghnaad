// Any part of the app can raise a friendly error toast, with a retry when one makes sense.
// App listens and shows it; the component keeps its own inline message too.
const subs = new Set();

/** Show `text` as a toast; `retry` (optional) becomes its "Try again" button. */
export function notifyError(text, retry) {
  subs.forEach((fn) => fn({ text, retry }));
}

/** Subscribe to error toasts. Returns an unsubscribe function. */
export function onNotify(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
