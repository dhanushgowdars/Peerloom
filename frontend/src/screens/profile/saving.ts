// Everything here is saved as it is chosen. What was chosen is shown at once, saves go one after
// another so that the last choice wins, and a refused choice goes back to what the server has.
import { useRef, useState } from "react";
import { useSession } from "../../app/session";
import type { LearnerProfile } from "../../contracts";
import { useAction } from "../../lib/action";
import { get, put } from "../../lib/api";
import { type Loaded, useData } from "../../lib/data";
import type { Week } from "../../types";

export function useSaving<T extends object>(
  saved: T | undefined,
  save: (part: Partial<T>) => Promise<unknown>,
) {
  const [draft, setDraft] = useState<Partial<T>>({});
  const { busy, error, run } = useAction();
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const last = useRef(0);
  function change(part: Partial<T>): Promise<boolean> {
    const mine = ++last.current;
    setDraft((before) => ({ ...before, ...part }));
    const job = queue.current.then(async () => {
      const fine = await run(() => save(part));
      if (mine === last.current) setDraft({});
      return fine;
    });
    queue.current = job;
    return job;
  }
  return { shown: saved && { ...saved, ...draft }, change, busy, error };
}

const ABOUT = "/me/learner-profile";

/** What someone says about themselves. The server replaces all of it, so all of it is sent. */
export function useAbout() {
  const { refresh } = useSession();
  const about = useData<LearnerProfile>(ABOUT);
  const saving = useSaving<LearnerProfile>(about.data, async (part) => {
    // Another tab, or the settings, may have changed the rest.
    const { institution, ...rest } = { ...(await get<LearnerProfile>(ABOUT)), ...part };
    await put(ABOUT, { ...rest, institution_id: institution?.id ?? null });
    await about.reload();
    if ("portrait" in part) await refresh(); // It is also in the bar.
  });
  return { about, ...saving };
}
export type About = ReturnType<typeof useAbout>;

export function useWeek(api: string | null) {
  const path = api && `${api}/me/availability`;
  const week: Loaded<Week> = useData<Week>(path);
  const saving = useSaving<Week>(week.data, async (part) => {
    await put(path ?? "", { time_zone: week.data?.time_zone, ...part });
    await week.reload();
  });
  return { week, ...saving };
}
