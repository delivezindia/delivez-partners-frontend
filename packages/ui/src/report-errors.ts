// Sends errors that crash a screen or go unhandled to the API's error log (Admin → System → App errors), so problems
// real people hit are seen without them having to report them. Shared by the partner app, admin console, customer
// app and rider app; each calls startErrorReporting() once in main.tsx.
//
// Sent: the error's name, message and stack, the page path (no query string) and the app. Nothing else — no form
// contents, no tokens. The API scrubs numbers, emails and tokens again before storing anything.

type App = 'PARTNERS' | 'ADMIN' | 'LOCAL' | 'RIDER';

/** Per page load: the same error is sent once, and at most this many in all. */
const MAX_PER_PAGE = 10;

let config: { app: App; endpoint: string; release?: string } | null = null;
const sent = new Set<string>();

/** Noise that isn't ours to fix: browser extensions, the user's network, and cross-site scripts the browser hides. */
function ignored(message: string, stack: string): boolean {
  if (/chrome-extension:|moz-extension:|safari-web-extension:/.test(stack)) return true;
  if (/^(\w+: )?Script error\.?$/.test(message) || /ResizeObserver loop/.test(message)) return true;
  // A lost connection, but not a missing code file after a deploy (that one we want to see).
  if (/Failed to fetch|NetworkError|Load failed|AbortError|The user aborted|network error/i.test(message) && !/dynamically imported module|Importing a module script failed/i.test(message)) return true;
  return false;
}

function send(error: unknown, extraStack = '') {
  if (!config) return;
  const e = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error) ?? 'Unknown error');
  const message = `${e.name || 'Error'}: ${e.message}`.slice(0, 1000);
  const stack = `${e.stack ?? ''}${extraStack ? `\nComponent stack:${extraStack}` : ''}`.slice(0, 8000);
  if (ignored(message, stack)) return;
  const key = `${message}|${stack.split('\n')[1] ?? ''}`;
  if (sent.has(key) || sent.size >= MAX_PER_PAGE) return;
  sent.add(key);
  try {
    void fetch(config.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app: config.app, message, stack, where: location.pathname, release: config.release }),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    // Reporting must never cause an error of its own.
  }
}

/** Call once at start-up. `endpoint` is the API's /v1/client-errors address. */
export function startErrorReporting(options: { app: App; endpoint: string; release?: string }) {
  if (config) return;
  config = options;
  window.addEventListener('error', (ev) => send(ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => send(ev.reason));
}

/** For an error boundary: a screen crashed while drawing. */
export function reportScreenCrash(error: unknown, componentStack?: string | null) {
  send(error, componentStack ?? '');
}
