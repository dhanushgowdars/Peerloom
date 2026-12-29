// How a session is called and what its state means, for the list and for its own page.
import { listOf, namesOf } from "../../lib/names";
import type { Request, Session } from "../../types";

export const over = (one: { ends_at: string }) => new Date(one.ends_at).getTime() <= Date.now();
export const started = (one: { starts_at: string }) =>
  new Date(one.starts_at).getTime() <= Date.now();

export const othersIn = (session: Session, me: string) =>
  [session.teacher, ...session.learners].filter((one) => one.id !== me);

/** Whether I lead it. In a session of learning together nobody does. */
export const iTeach = (session: Session, me: string) =>
  session.kind !== "together" && session.teacher.id === me;

export function titleOf(session: Session, me: string): string {
  const { skill } = session;
  const names = namesOf(othersIn(session, me));
  if (session.kind === "together") return `Learn ${skill.name} together${names && ` with ${names}`}`;
  if (session.teacher.id === me) return names ? `Teach ${names} ${skill.name}` : `Teach ${skill.name}`;
  return `Learn ${skill.name} with ${session.teacher.display_name}`;
}

/** Finished, and nobody settled yet whether it took place. */
export const unsettled = (session: Session) => session.status === "confirmed" && over(session);
export const waitsForMe = (session: Session) => unsettled(session) && !session.my_reflection;

/** Cancelled by someone else, before it would have begun. */
export const cancelledOnMe = (session: Session, me: string) =>
  session.status === "cancelled" &&
  !started(session) &&
  // Whoever gives up a seat no longer sees the session. A teacher who cancels still sees learners.
  (session.teacher.id !== me || session.learners.length === 0);

export function stateOf(session: Session): {
  word: string;
  tone: "ink" | "butter" | "blossom" | "mint" | "plain" | "danger";
} {
  switch (session.status) {
    case "confirmed":
      if (over(session))
        return session.my_reflection
          ? { word: "Waiting for the others", tone: "plain" }
          : { word: "Did it take place?", tone: "blossom" };
      return started(session) ? { word: "Now", tone: "butter" } : { word: "Agreed", tone: "ink" };
    case "completed":
      return { word: "Took place", tone: "mint" };
    case "cancelled":
      return { word: "Cancelled", tone: "danger" };
    case "not_held":
      return { word: "Did not take place", tone: "plain" };
    case "unconfirmed":
      return { word: "Never confirmed", tone: "plain" };
  }
}

// --- Links to a call ------------------------------------------------------------------

/** A private pair is between strangers, so the server allows only these places there. */
const CALLS =
  /^https:\/\/(meet\.jit\.si|meet\.google\.com|([a-z0-9-]+\.)+zoom\.us|teams\.microsoft\.com|teams\.live\.com)\/[^\\]*$/i;
export const CALL_PLACES = "Jitsi, Google Meet, Zoom or Microsoft Teams";
/** Where a link leads. In a community any https address opens, and the page names its host. */
export function callAt(link: string | null, isPair: boolean): { href?: string; host: string } | null {
  if (!link) return null;
  try {
    const { host, protocol } = new URL(link);
    return protocol === "https:" && (!isPair || CALLS.test(link)) ? { href: link, host } : { host };
  } catch {
    return { host: "an address that cannot be read" };
  }
}

// --- Requests -------------------------------------------------------------------------

/** A request alone, or both halves of a swap, which have one answer. */
export function grouped(requests: Request[]): Request[][] {
  const groups = new Map<string, Request[]>();
  for (const one of requests) {
    const key = one.swap_id ?? one.id;
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return [...groups.values()];
}

/** What is asked, as a sentence about the other person. */
export function sentenceOf(halves: Request[], me: string): string {
  const [one] = halves;
  const past = one?.status !== "pending";
  if (!one) return "";
  const mine = one.sender.id === me;
  const other = (mine ? one.recipient : one.sender).display_name;
  const skill = one.skill.name;
  if (one.swap_id) {
    const skills = listOf(halves.map((half) => half.skill.name));
    return mine ? `You proposed to swap ${skills} with ${other}` : `${other} ${past ? "proposed" : "would like"} to swap ${skills}`;
  }
  const again = Boolean(one.previous_id);
  const suggests = past ? "suggested" : "suggests";
  if (one.kind === "together")
    return mine
      ? again
        ? `You suggested another time to learn ${skill} together with ${other}`
        : `You asked ${other} to learn ${skill} together`
      : again
        ? `${other} ${suggests} another time to learn ${skill} together`
        : `${other} ${past ? "asked" : "would like"} to learn ${skill} together with you`;
  const teaches = one.teacher_id === me;
  if (mine)
    return teaches
      ? `You suggested another time to teach ${other} ${skill}`
      : again
        ? `You suggested another time to learn ${skill} with ${other}`
        : `You asked ${other} to teach you ${skill}`;
  return teaches
    ? again
      ? `${other} ${suggests} another time to learn ${skill} from you`
      : `${other} ${past ? "asked" : "would like"} you to teach ${skill}`
    : `${other} ${suggests} another time to teach you ${skill}`;
}
