import { useMemo, useSyncExternalStore } from 'react';

export const VIEWS = [
  'now',
  'what-if',
  'weak-points',
  'log',
  'method',
] as const;
export type ViewName = (typeof VIEWS)[number];

export interface Route {
  view: ViewName;
  /** A record inside the view, as in `#/log/<id>`. */
  id: string | null;
  params: URLSearchParams;
}

type Params = Record<string, string | null | undefined>;

/**
 * The address lives in the hash, so links work inside the Fabric portal's frame
 * and on plain static hosting, where no server can answer other paths.
 */
export function parseHash(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name, id = ''] = path.split('/');
  const view = VIEWS.find((v) => v === name) ?? 'now';
  return { view, id: decode(id) || null, params: new URLSearchParams(query) };
}

/** Half an escape code, as in `%E0`, is not worth a crash. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return '';
  }
}

export function hrefTo(view: ViewName, id?: string | null, params: Params = {}) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value) query.set(name, value);
  }
  const path = id ? `${view}/${encodeURIComponent(id)}` : view;
  const text = query.toString();
  return `#/${path}${text ? `?${text}` : ''}`;
}

/** Where we are. The address bar may be a moment behind. */
let current = window.location.hash;
let writing = 0;
const listeners = new Set<() => void>();

function arrive(hash: string) {
  current = hash;
  listeners.forEach((tell) => tell());
}

function writeAddress() {
  window.clearTimeout(writing);
  writing = 0;
  window.history.replaceState(null, '', current);
}

window.addEventListener('hashchange', () => {
  window.clearTimeout(writing);
  writing = 0;
  arrive(window.location.hash);
});

/**
 * Goes somewhere. `replace` leaves no step behind for the back button, and
 * writes the address a little later: browsers stop listening to a page that
 * rewrites it on every move of a slider.
 */
export function go(href: string, { replace = false } = {}) {
  if (href === current) return;
  if (replace) {
    window.clearTimeout(writing);
    writing = window.setTimeout(writeAddress, 250);
    arrive(href);
  } else {
    // The step we leave behind must hold what was last on screen.
    if (writing) writeAddress();
    window.location.hash = href;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => current);
  return useMemo(() => parseHash(hash), [hash]);
}
