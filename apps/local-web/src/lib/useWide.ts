import { useSyncExternalStore } from 'react';

/** Tailwind's `lg` breakpoint: the desktop layout of the account pages. */
const QUERY = '(min-width: 1024px)';

const subscribe = (onChange: () => void) => {
  const m = matchMedia(QUERY);
  m.addEventListener('change', onChange);
  return () => m.removeEventListener('change', onChange);
};

/**
 * True on a desktop-width window, and it follows a resize. For parts that should not even load on a phone (the
 * account overview fetches older orders for its numbers); plain layout changes use `lg:` classes instead.
 */
export function useWide() {
  return useSyncExternalStore(subscribe, () => matchMedia(QUERY).matches, () => false);
}
