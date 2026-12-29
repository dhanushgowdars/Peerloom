// The skills of each member. The list of members leaves them out, so each person is read once.
import { useEffect, useRef, useState } from "react";
import { get, whenChanged } from "../../lib/api";
import type { HeldSkill } from "../../types";

export type Known = { id: string; skills: HeldSkill[] };
const AT_ONCE = 6;

export function useKnown(api: string, ids: string[]) {
  const people = useRef(new Map<string, Known>());
  const [, draw] = useState(0);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const key = ids.join();
  useEffect(
    () =>
      whenChanged(() => {
        people.current = new Map();
        setVersion((n) => n + 1);
      }),
    [],
  );
  useEffect(() => {
    const stop = new AbortController();
    const waiting = ids.filter((id) => !people.current.has(id));
    setFailed(false);
    const next = async (): Promise<void> => {
      const id = waiting.shift();
      if (!id || stop.signal.aborted) return;
      try {
        people.current.set(id, await get<Known>(`${api}/members/${id}`, stop.signal));
        draw((n) => n + 1);
      } catch {
        // Someone who left a moment ago is not a failure of the others.
        if (!stop.signal.aborted) setFailed(true);
      }
      return next();
    };
    for (let i = 0; i < AT_ONCE; i++) void next();
    return () => stop.abort();
  }, [api, key, version]);
  return { people: people.current, failed };
}
