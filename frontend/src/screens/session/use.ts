import { useEffect, useState } from "react";
import { asRefusal, patch } from "../../lib/api";
import type { Session } from "../../types";

/** Everything that a part of this page needs. */
export type Part = {
  session: Session;
  /** Its path below /api/v1. */
  path: string;
  /** My membership. */
  me: string;
  zone: string;
  reload: () => Promise<void>;
};

/** The person who was asked: the teacher, or the host of learning together. They have the link. */
export const isHost = ({ session, me }: Part) => session.teacher.id === me;

/**
 * Change the session. When someone else was faster, the new state is read before the refusal is
 * shown, so that a second try is about what is there now.
 */
export async function change({ path, reload }: Part, version: number, changes: object) {
  try {
    return await patch<Session>(path, { version, ...changes });
  } catch (error) {
    if (asRefusal(error).code === "out_of_date") await reload();
    throw error;
  }
}

/** The time now, so that a page that stays open knows when its session begins and ends. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
