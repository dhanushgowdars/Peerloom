// Everything that is known about when I could meet one person.
import { useMemo } from "react";
import { useMe } from "../../app/session";
import { useSpace } from "../../app/space";
import { withQuery } from "../../lib/api";
import { useAll, useData } from "../../lib/data";
import { namesOf } from "../../lib/names";
import type { Session, Suggestions, Week } from "../../types";
import type { Plan } from "./picker";
import { myFreeTimes, sharedTimes } from "./times";

export function useTimes(person: { id: string }, skillId: string, theirZone?: string) {
  const space = useSpace();
  const zone = useMe().user.time_zone;
  const week = useData<Week>(`${space.api}/me/availability`);
  const path = (values: object) =>
    withQuery(`${space.api}/suggestions`, { relationship: "any", limit: 100, ...values });
  const forSkill = useData<Suggestions>(path({ skill_id: skillId }));
  const found = forSkill.data?.items.find((one) => one.person.id === person.id);
  // Someone who does not fit this skill can still fit another one, and be free at the same times.
  const forAny = useData<Suggestions>(forSkill.data && !found ? path({}) : null);
  const coming = useAll<Session>(`${space.api}/sessions?when=upcoming`);
  const facts = found ?? forAny.data?.items.find((one) => one.person.id === person.id);
  const times = facts?.reasons.find((one) => one.code === "shared_time")?.times;
  const mine = useMemo(() => myFreeTimes(week.data), [week.data]);
  const shared = useMemo(
    () => sharedTimes(times ?? [], zone, theirZone, mine),
    [times, zone, theirZone, mine],
  );
  const me = space.my_membership_id;
  const plans: Plan[] = (coming.data ?? []).map((one) => {
    const others = [one.teacher, ...one.learners].filter((other) => other.id !== me);
    return {
      key: one.id,
      from: new Date(one.starts_at),
      to: new Date(one.ends_at),
      text: others.length ? `${one.skill.name} with ${namesOf(others)}` : one.skill.name,
    };
  });
  return {
    zone,
    shared,
    mine,
    plans,
    noFreeTime: week.data?.slots.length === 0,
    waiting: forSkill.loading || week.loading || coming.loading || forAny.loading,
  };
}
