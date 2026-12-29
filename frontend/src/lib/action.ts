import { useState } from "react";
import { asRefusal, type Refusal } from "./api";

/**
 * One change at a time, with its progress and its refusal.
 *
 *   const { busy, error, run } = useAction();
 *   await run(() => post(`${space.api}/requests/${id}/accept`)) && say("Agreed.");
 */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Refusal>();
  async function run(act: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    try {
      await act();
      return true;
    } catch (problem) {
      setError(asRefusal(problem));
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, clear: () => setError(undefined) };
}

/** Someone changed the same thing first. Read it again, show the new state, and let them decide. */
export const changedMeanwhile = (error?: Refusal) => error?.code === "out_of_date";
