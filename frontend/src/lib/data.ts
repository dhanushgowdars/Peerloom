// Reading from the API. Everything that is read is kept by its path, so that a page that was open
// before is shown at once and brought up to date in the background.
import { useCallback, useSyncExternalStore } from "react";
import type { Lists } from "../contracts";
import { all, asRefusal, get, type Refusal, whenChanged } from "./api";

export type Loaded<T> = {
  data?: T;
  error?: Refusal;
  /** Reading for the first time, with nothing to show yet. */
  loading: boolean;
  /** Read again now. Settles when the answer has arrived. */
  reload: () => Promise<void>;
};

type Shown = { data?: unknown; error?: Refusal; loading: boolean };
type Entry = {
  shown: Shown;
  read: (signal: AbortSignal) => Promise<unknown>;
  readers: Set<() => void>;
  at: number;
  running?: { stop: AbortController; done: Promise<void> };
};

// Several parts of a page often read the same. After that it is read again whenever a page opens,
// because other people act too. What is known is shown meanwhile.
const FRESH = 500;
const AWAY = 60_000;
// Ages come from performance.now(), which goes on when the clock of the computer is changed.
const NEVER = -Infinity;
const WAITING: Shown = { loading: true };
const IDLE: Shown = { loading: false };
const entries = new Map<string, Entry>();

function show(entry: Entry, shown: Shown) {
  entry.shown = shown;
  for (const reader of entry.readers) reader();
}

function refresh(entry: Entry): Promise<void> {
  entry.running?.stop.abort();
  const stop = new AbortController();
  const done = entry.read(stop.signal).then(
    (data) => {
      if (stop.signal.aborted) return;
      entry.running = undefined;
      entry.at = performance.now();
      show(entry, { data, loading: false });
    },
    (error) => {
      if (stop.signal.aborted) return;
      entry.running = undefined;
      const refusal = asRefusal(error);
      // What was read before stays when only the connection failed.
      const keep = refusal.status === 0 || refusal.status >= 500;
      show(entry, { data: keep ? entry.shown.data : undefined, error: refusal, loading: false });
    },
  );
  entry.running = { stop, done };
  if (entry.shown.error && entry.shown.data === undefined) show(entry, WAITING);
  return done;
}

/** After a change, anything may be different: what is on the page is read again. */
function changed() {
  for (const [key, entry] of entries) {
    if (key === "/lists") continue; // The same for everyone, always.
    if (entry.readers.size) void refresh(entry);
    else entries.delete(key);
  }
}
whenChanged(changed);
addEventListener("focus", () => {
  for (const entry of entries.values())
    if (entry.readers.size && performance.now() - entry.at > AWAY) void refresh(entry);
});

/** Forget everything, because someone else may use this browser now. */
export function forgetAll(readAgain: boolean) {
  for (const [key, entry] of entries) {
    if (key === "/lists") continue;
    entry.running?.stop.abort();
    entry.running = undefined;
    entry.at = NEVER;
    if (entry.readers.size === 0) entries.delete(key);
    else {
      show(entry, WAITING);
      if (readAgain) void refresh(entry);
    }
  }
}

/**
 * Read a path below /api/v1. With null, nothing is read.
 *
 *   const goals = useData<{ items: Goal[] }>(`${space.api}/me/goals`);
 *
 * It is read again after every successful post, put, patch or remove.
 */
export function useData<T>(path: string | null): Loaded<T> {
  return useEntry<T>(path, path === null ? null : (signal) => get<T>(path, signal));
}

/** The same, for a list with `next_cursor`: every page of it. */
export function useAll<T>(path: string | null): Loaded<T[]> {
  return useEntry<T[]>(
    path === null ? null : `all ${path}`,
    path === null ? null : (signal) => all<T>(path, signal),
  );
}

function useEntry<T>(key: string | null, read: Entry["read"] | null): Loaded<T> {
  const subscribe = useCallback(
    (reader: () => void) => {
      if (key === null || !read) return () => {};
      let entry = entries.get(key);
      if (!entry) {
        entry = { shown: WAITING, read, readers: new Set(), at: NEVER };
        entries.set(key, entry);
      }
      const mine = entry;
      mine.readers.add(reader);
      if (!mine.running && performance.now() - mine.at > FRESH) void refresh(mine);
      return () => {
        mine.readers.delete(reader);
        if (mine.readers.size === 0 && mine.running) {
          mine.running.stop.abort();
          mine.running = undefined;
          // It was being read because it may have changed, so what is here cannot be trusted.
          mine.shown = WAITING;
          mine.at = NEVER;
        }
      };
    },
    [key], // `read` only depends on the key.
  );
  const shown = useSyncExternalStore(subscribe, () =>
    key === null ? IDLE : (entries.get(key)?.shown ?? WAITING),
  );
  const reload = useCallback(async () => {
    const entry = key === null ? undefined : entries.get(key);
    if (entry) await refresh(entry);
  }, [key]);
  return { ...(shown as { data?: T; error?: Refusal; loading: boolean }), reload };
}

/** Departments, languages, countries, interests and so on. */
export const useLists = () => useData<Lists>("/lists");
