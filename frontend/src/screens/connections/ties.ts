// What joins me with each person: read from the graph, from who learns the same, and from what
// was asked and agreed. Nothing here is guessed.
import { firstName } from "../../lib/names";
import type { Graph, Ref, Request, Session, SkillRef, Suggestion } from "../../types";
import type { IconName } from "../../ui";

export type LensName = "help_me" | "together" | "help_others" | "completed";
export type State = "can" | "asked" | "agreed" | "done";
export type Way = "learn" | "teach" | "both";
export type Tie = { skill: SkillRef; way: Way; state: State };
export type Friend = { person: Ref; ties: Tie[]; swap: boolean };

export const RANK: State[] = ["can", "asked", "agreed", "done"];
const FROM_SERVER: Record<string, State> = {
  requested: "asked",
  confirmed: "agreed",
  completed: "done",
};
export const STATE: Record<State, { word: string; line: string; icon?: IconName }> = {
  can: { word: "Possible", line: "Possible" },
  asked: { word: "Asked", line: "Asked, no answer yet", icon: "send" },
  agreed: { word: "Agreed", line: "A session is agreed", icon: "calendar" },
  done: { word: "Learned together", line: "You learned together", icon: "check" },
};

/** One tie as a sentence, from my side. */
export function sentence({ skill, way, state }: Tie, person: Ref): string {
  const name = firstName(person.display_name);
  const what = skill.name;
  if (way === "both")
    return {
      can: `You both want to learn ${what}`,
      asked: `Asked to learn ${what} together`,
      agreed: `Agreed to learn ${what} together`,
      done: `You learned ${what} together`,
    }[state];
  if (way === "learn")
    return {
      can: `${name} can teach you ${what}`,
      asked: `Asked: ${name} teaches you ${what}`,
      agreed: `Agreed: ${name} teaches you ${what}`,
      done: `${name} taught you ${what}`,
    }[state];
  return {
    can: `You can teach ${name} ${what}`,
    asked: `Asked: you teach ${name} ${what}`,
    agreed: `Agreed: you teach ${name} ${what}`,
    done: `You taught ${name} ${what}`,
  }[state];
}

function add(ties: Tie[], next: Tie) {
  const same = ties.find((one) => one.skill.id === next.skill.id && one.way === next.way);
  if (!same) ties.push(next);
  else if (RANK.indexOf(next.state) > RANK.indexOf(same.state)) same.state = next.state;
}

type Known = { people: Friend[]; total: number };

/** The people of one view of the graph, in the order of the server. */
export function fromGraph(graph: Graph, lens: LensName, skills: SkillRef[], swaps: Set<string>): Known {
  // A session may have been about a skill that is not part of this view.
  const names = new Map([...skills, ...graph.skills].map((one) => [one.id, one]));
  const people = graph.people.map((person) => {
    const ties: Tie[] = [];
    if (lens !== "completed")
      for (const link of graph.links) {
        const skill = names.get(link.target);
        if (link.source !== person.id || !skill) continue;
        if (lens === "help_me" && link.kind === "teaches") add(ties, { skill, way: "learn", state: "can" });
        if (lens === "help_others" && link.kind === "wants") add(ties, { skill, way: "teach", state: "can" });
      }
    for (const one of graph.connections) {
      const skill = names.get(one.skill_id);
      const state = FROM_SERVER[one.state];
      if (one.person_id !== person.id || !skill || !state) continue;
      const kind = (one as { kind?: string }).kind;
      add(ties, { skill, state, way: kind === "together" ? "both" : one.i_teach ? "teach" : "learn" });
    }
    return { person, ties, swap: swaps.has(person.id) };
  });
  return { people, total: graph.people_total };
}

export function fromTogether(items: Suggestion[], requests: Request[], sessions: Session[]): Known {
  const people = new Map<string, Friend>();
  const friend = (person: Ref) => {
    const found = people.get(person.id) ?? { person, ties: [], swap: false };
    people.set(person.id, found);
    return found;
  };
  for (const one of items) add(friend(one.person).ties, { skill: one.wanted, way: "both", state: "can" });
  for (const one of requests) {
    if (one.kind !== "together" || one.status !== "pending") continue;
    const other = people.get(one.sender.id) ?? people.get(one.recipient.id);
    if (other) add(other.ties, { skill: one.skill, way: "both", state: "asked" });
  }
  for (const one of sessions) {
    if (one.kind !== "together" || !["confirmed", "completed"].includes(one.status)) continue;
    for (const who of [one.teacher, ...one.learners]) {
      const other = people.get(who.id);
      if (other)
        add(other.ties, {
          skill: one.skill,
          way: "both",
          state: one.status === "completed" ? "done" : "agreed",
        });
    }
  }
  return { people: [...people.values()], total: people.size };
}

/** The furthest that anything has come with this person, in the skills of this view first. */
export const mainTie = (friend: Friend, way?: Way): Tie | undefined =>
  [...friend.ties].sort(
    (a, b) =>
      Number(b.way === way) - Number(a.way === way) || RANK.indexOf(b.state) - RANK.indexOf(a.state),
  )[0];
