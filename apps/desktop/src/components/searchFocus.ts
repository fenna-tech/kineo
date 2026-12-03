const EVENT = "kineo:focus-patient-search";
/** How long a request waits for Home to appear and take it. */
const WAIT_MS = 2000;

let requestedAt = 0;

/** Asks Home's patient search to take focus, now or as soon as Home is on screen. */
export function requestPatientSearchFocus(): void {
  requestedAt = Date.now();
  window.dispatchEvent(new Event(EVENT));
}

/** True once for a recent request that hasn't been taken yet. */
function takeRequest(): boolean {
  const recent = requestedAt !== 0 && Date.now() - requestedAt < WAIT_MS;
  requestedAt = 0;
  return recent;
}

/**
 * Calls `focus` when something asks for the patient search: at once if a request is
 * already waiting (the sidebar's search was used on another screen), and again on each
 * later request. Returns the cleanup.
 */
export function onPatientSearchFocusRequest(focus: () => void): () => void {
  const handler = () => {
    if (takeRequest()) focus();
  };
  handler();
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
