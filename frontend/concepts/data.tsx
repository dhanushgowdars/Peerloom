// Everything on the signed-in pages is read from the Peerloom API, with the same rules as the app.
import { createContext, type ReactNode, useContext } from "react";
import { all, get, keepToken, post, Refusal } from "../src/lib/api";
import type {
  Goal,
  MySkill,
  OpenSession,
  Reason,
  Request,
  Session,
  SignedIn,
  Space,
  Suggestion,
  Suggestions,
  User,
  Week,
} from "../src/types";
import { type Loaded, useLoad } from "../src/old/ui";

export type Board = {
  user: User;
  space: Space;
  /** The time zone that every page shows. */
  zone: string;
  suggestions: Suggestions;
  skills: MySkill[];
  goals: Goal[];
  week: Week;
  requests: Request[];
  upcoming: Session[];
  past: Session[];
  open: OpenSession[];
};

async function signedIn(): Promise<SignedIn> {
  try {
    return keepToken(await get<SignedIn>("/me"));
  } catch (error) {
    if (!(error instanceof Refusal) || error.code !== "not_signed_in") throw error;
    // The concepts open the invented sample club, exactly as "Try the sample club" does in the app.
    return keepToken(await post<SignedIn>("/auth/demo", { role: "member" }));
  }
}

async function read(): Promise<Board> {
  const { user } = await signedIn();
  const space = (await get<{ items: Space[] }>("/spaces")).items[0];
  if (!space) throw new Refusal(404, "no_space", "This account is in no space yet.");
  const path = `/spaces/${space.id}`;
  const [suggestions, skills, goals, week, requests, upcoming, past, open] = await Promise.all([
    get<Suggestions>(`${path}/suggestions?limit=20`),
    get<{ items: MySkill[] }>(`${path}/me/skills`),
    get<{ items: Goal[] }>(`${path}/me/goals`),
    get<Week>(`${path}/me/availability`),
    all<Request>(`${path}/requests`),
    all<Session>(`${path}/sessions?when=upcoming`),
    all<Session>(`${path}/sessions?when=past`),
    get<{ items: OpenSession[] }>(`${path}/sessions/open`),
  ]);
  return {
    user,
    space,
    zone: suggestions.time_zone,
    suggestions,
    skills: skills.items,
    goals: goals.items.filter((goal) => goal.status === "active"),
    week,
    requests,
    upcoming,
    past,
    open: open.items,
  };
}

const Context = createContext<{ board: Board; reload: () => Promise<void> } | null>(null);

export function useBoard() {
  const found = useContext(Context);
  if (!found) throw new Error("No board");
  return found;
}

export function WithBoard(props: {
  waiting: ReactNode;
  failed: (load: Loaded<Board>) => ReactNode;
  children: ReactNode;
}) {
  const load = useLoad(read, []);
  if (load.error) return props.failed(load);
  if (!load.data) return props.waiting;
  return <Context value={{ board: load.data, reload: load.reload }}>{props.children}</Context>;
}

// --- Reading a suggestion -------------------------------------------------------------

export type Facts = {
  who: Suggestion;
  id: string;
  name: string;
  levels: number | null;
  goals: string[];
  times: Reason["times"];
  /** What this person wants to learn from me. */
  swaps: Reason["skills"];
};

export function facts(who: Suggestion): Facts {
  const reason = (code: Reason["code"]) => who.reasons.find((r) => r.code === code);
  return {
    who,
    id: who.person.id,
    name: who.person.display_name,
    levels: reason("level_above")?.levels ?? null,
    goals: reason("serves_goal")?.goals ?? [],
    times: reason("shared_time")?.times ?? [],
    swaps: reason("can_swap")?.skills ?? [],
  };
}

export const first = (name: string) => name.split(" ")[0]!;

/** The person on the other side of a session with two people. */
export const others = (session: Session, me: string) =>
  [session.teacher, ...session.learners].filter((person) => person.id !== me);
