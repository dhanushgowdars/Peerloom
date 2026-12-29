import { useEffect, useRef } from "react";
import { useMe } from "../../app/session";
import { type Place, useLinks, useSpace, useSpaces } from "../../app/space";
import type { Contact, Progress } from "../../contracts";
import { useAll, useData } from "../../lib/data";
import { count, firstName } from "../../lib/names";
import { addDays, dayKey, dayName, read } from "../../lib/time";
import type { Goal, MySkill, Request, Session, Suggestions, Waiting, Week } from "../../types";
import {
  EmptyState,
  ErrorState,
  Icon,
  LevelPath,
  LinkButton,
  Section,
  Show,
  Skeleton,
  StreakDots,
  usePhone,
} from "../../ui";
import { isOver } from "./facts";
import { Guide } from "./guide";
import { Ended, FirstStep, Meet, NextSession, NobodyYet } from "./lead";
import { People } from "./people";
import { type Question, QuestionField } from "./question";
import { Later, usePlanned, WeekAhead } from "./week";
import "./home.css";

export default function Home() {
  const space = useSpace();
  const requests = useAll<Request>(`${space.api}/requests`);
  const coming = useAll<Session>(`${space.api}/sessions?when=upcoming`);
  const past = useAll<Session>(`${space.api}/sessions?when=past`);
  const skills = useData<{ items: MySkill[] }>(`${space.api}/me/skills`);
  const suggestions = useData<Suggestions>(
    space.ended ? null : `${space.api}/suggestions?relationship=any&limit=6`,
  );
  const needed = [requests, coming, past, skills];
  const failed = needed.find((one) => one.error && !one.data);
  const { data: asked } = requests;
  if (failed)
    return (
      <>
        <Hello space={space} fresh={false} />
        <ErrorState
          error={failed.error}
          retry={() => Promise.all(needed.map((one) => one.error && one.reload()))}
        />
      </>
    );
  // The suggestions decide what stands at the top, so the page waits for them once.
  if (!asked || !coming.data || !past.data || !skills.data || suggestions.loading)
    return (
      <>
        <Hello space={space} fresh={false} />
        <Skeleton shape="panel" times={1} />
      </>
    );
  return (
    <Loaded
      space={space}
      requests={asked}
      coming={coming.data}
      past={past.data}
      skills={skills.data.items}
      found={suggestions}
    />
  );
}

type Known = {
  space: Place;
  requests: Request[];
  coming: Session[];
  past: Session[];
  skills: MySkill[];
  found: ReturnType<typeof useData<Suggestions>>;
};

/** Requests come first, the soonest before the others: requests, sessions that are over, swaps, and contacts. */
function questions(known: Known, contacts: Contact[]): Question[] {
  const { space, requests, coming, past } = known;
  const mine = requests
    .filter((one) => one.status === "pending" && one.recipient.id === space.my_membership_id)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const groups = new Map<string, Request[]>();
  for (const one of mine) {
    const key = one.swap_id ?? one.id;
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return [
    ...[...groups].map(([key, halves]) => ({
      is: "request" as const,
      key,
      halves,
    })),
    ...past
      .filter((one) => one.status === "confirmed" && isOver(one) && !one.my_reflection)
      .map((session) => ({ is: "confirm" as const, key: session.id, session })),
    ...coming
      .filter((one) => one.other_half?.decision_needed)
      .map((session) => ({ is: "keep" as const, key: session.id, session })),
    ...contacts
      .filter((one) => one.status === "pending" && !one.i_sent)
      .map((contact) => ({ is: "contact" as const, key: contact.id, contact })),
  ];
}

function Loaded(known: Known) {
  const { space, requests, coming, past, skills, found } = known;
  const { user } = useMe();
  const links = useLinks();
  const phone = usePhone();
  const today = useRef<HTMLDivElement>(null);
  const contacts = useData<{ items: Contact[] }>("/contacts");
  const week = useData<Week>(`${space.api}/me/availability`);
  const [ask] = space.ended ? [] : questions(known, contacts.data?.items ?? []);
  const next = coming.find((one) => one.status === "confirmed");
  const items = found.data?.items ?? [];
  const zone = found.data?.time_zone ?? user.time_zone;
  const [best] = items;
  const fresh = skills.length === 0 && !next && !ask && !space.ended;
  const lead = space.ended ? (
    <Ended />
  ) : next ? (
    <NextSession session={next} />
  ) : ask ? null : fresh ? (
    <FirstStep />
  ) : best ? (
    <Meet one={best} zone={zone} />
  ) : found.error && !found.data ? (
    <ErrorState error={found.error} retry={found.reload} />
  ) : found.data ? (
    <NobodyYet gaps={found.data.gaps} />
  ) : (
    <Skeleton shape="panel" times={1} />
  );
  // Whoever stands at the top already is not shown again below.
  const others = !next && !ask ? items.slice(1) : items;

  const planned = usePlanned(coming, requests);
  const end = dayKey(addDays(read(new Date(), user.time_zone), 7));
  const soon = planned.filter((one) => dayKey(read(one.from, user.time_zone)) < end);
  const people = !space.ended && !fresh && (
    <Who key="people" space={space} found={found} others={others} zone={zone} top={!next && !ask} />
  );
  const ahead = (
    <Section
      key="week"
      title="The next seven days"
      aside={
        !space.ended &&
        Boolean(week.data?.slots.length) && <a href={links.profile}>Change my free time</a>
      }
    >
      {soon.length || week.data?.slots.length || space.ended || !week.data ? (
        <WeekAhead planned={soon} week={space.ended ? undefined : week.data} />
      ) : (
        <EmptyState
          small
          title="Nothing is planned, and no free time is marked"
          action={
            <LinkButton look="soft" href={links.profile}>
              Mark my free time
            </LinkButton>
          }
        >
          With your free time, you see here when you and others could meet.
        </EmptyState>
      )}
      {week.error && <ErrorState error={week.error} retry={week.reload} small />}
      <Later planned={planned.filter((one) => !soon.includes(one))} />
    </Section>
  );
  const busy = soon.length > 3;
  return (
    <>
      <Hello space={space} fresh={fresh} />
      {!space.ended && (
        <Guide
          requests={requests}
          coming={coming}
          past={past}
          best={next || ask ? best : undefined}
        />
      )}
      <div
        ref={today}
        tabIndex={-1}
        className={`home-today${lead && ask ? " is-two" : ""}${lead ? "" : " is-ask"}`}
      >
        {lead}
        {ask && <QuestionField key={ask.key} ask={ask} answered={() => today.current?.focus()} />}
      </div>
      <AlsoWaiting shown={ask?.is} />
      {phone && <Streak />}
      {busy ? [ahead, people] : [people, !fresh && (!space.ended || planned.length > 0) && ahead]}
      {!fresh && !space.ended && (
        // An empty week asks for free time already.
        <Learning space={space} skills={skills} week={soon.length ? week.data : undefined} />
      )}
    </>
  );
}

function Hello({ space, fresh }: { space: Place; fresh: boolean }) {
  const { user } = useMe();
  const phone = usePhone();
  const now = read(new Date(), user.time_zone);
  const part = now.minutes < 720 ? "morning" : now.minutes < 1080 ? "afternoon" : "evening";
  return (
    <header className="home-hello">
      <div>
        <h1>
          {fresh
            ? `Welcome to ${space.name.replace(/^Sample: /, "")}`
            : `Good ${part}, ${firstName(user.display_name)}`}
        </h1>
        <p>{dayName(now)}</p>
      </div>
      {!phone && !fresh && <Streak />}
    </header>
  );
}

/** Small on purpose. A streak is private, and a day without learning is a rest. */
function Streak() {
  const links = useLinks();
  const { data } = useData<Progress>("/me/progress");
  if (!data || data.days.length === 0) return null;
  const [year = 0, month = 1, date = 1] = data.today.split("-").map(Number);
  const active = new Set(data.days.map((one) => one.day));
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays({ year, month, date }, i - 6);
    const key = [day.year, day.month, day.date].map((n) => String(n).padStart(2, "0")).join("-");
    return { day: key, active: active.has(key) };
  });
  return (
    <div className="home-streak">
      <a href={links.progress}>
        {data.streak.current > 1
          ? `${data.streak.current} days in a row`
          : count(days.filter((one) => one.active).length, "day of learning", "days of learning")}
      </a>
      <StreakDots days={days} label="The last seven days" />
    </div>
  );
}

/** Everything else that waits. One question at a time has the field above. */
function AlsoWaiting({ shown }: { shown?: Question["is"] }) {
  const links = useLinks();
  const { space, waiting } = useSpaces();
  const { reload } = waiting;
  // The bar above keeps these numbers for as long as the app is open. What someone else did in the
  // meantime is only known after reading them again.
  useEffect(() => void reload(), [reload]);
  const w: Waiting | undefined = waiting.data;
  if (waiting.error && !w) return <ErrorState error={waiting.error} retry={waiting.reload} small />;
  if (!w || space?.ended) return null;
  const minus = (number: number, is: Question["is"]) => number - (shown === is ? 1 : 0);
  const more = [
    [
      minus(w.to_answer, "request"),
      "request to answer",
      "requests to answer",
      { show: "requests" },
    ],
    [minus(w.to_confirm, "confirm"), "session to confirm", "sessions to confirm", {}],
    [minus(w.to_decide, "keep"), "session to keep or cancel", "sessions to keep or cancel", {}],
    [
      w.cancelled_on_you,
      "coming session cancelled by someone else",
      "coming sessions cancelled by others",
      {},
    ],
  ] as const;
  const open = more.filter(([number]) => number > 0);
  if (!open.length) return null;
  return (
    <ul className="home-also" aria-label="Also waiting for you">
      {open.map(([number, one, many, query]) => (
        <li key={one}>
          <a href={links.sessions(query)}>
            <Icon name="inbox" size={18} /> {count(number, one, many)}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Who(props: {
  space: Place;
  found: Known["found"];
  others: Suggestions["items"];
  zone: string;
  top: boolean;
}) {
  const { space, found, others, zone, top } = props;
  const links = useLinks();
  const [first] = others;
  if (space.isPair)
    return first ? (
      <Section title="What you could do next">
        <People items={[first]} zone={zone} />
      </Section>
    ) : null;
  const gaps = found.data?.gaps ?? [];
  const hidden = found.data?.hidden_by_language ?? 0;
  if (top && !first) return null;
  return (
    <Section
      title={top ? "Others who fit" : "People who fit you"}
      aside={first && <a href={links.discover()}>See everyone and why</a>}
    >
      <Show of={found} small waiting={<Skeleton shape="people" times={5} />}>
        {() =>
          first ? (
            <People items={others} zone={zone} />
          ) : (
            <EmptyState
              small
              title={
                gaps.length
                  ? `Nobody can be suggested for ${gaps.map((gap) => gap.skill.name).join(", ")} yet`
                  : "Nobody can be suggested yet"
              }
              action={
                <LinkButton look="soft" href={gaps.length ? links.discover() : links.profile}>
                  {gaps.length ? "See why" : "Add a skill you want to learn"}
                </LinkButton>
              }
            >
              Suggestions follow from what you want to learn.
            </EmptyState>
          )
        }
      </Show>
      {hidden > 0 && (
        <p className="home-hidden soft">
          {count(hidden, "person is", "people are")} not shown, because you asked for a language in
          common.
        </p>
      )}
    </Section>
  );
}

/** Where I am with what I learn, and what would still make suggestions better. */
function Learning({ space, skills, week }: { space: Place; skills: MySkill[]; week?: Week }) {
  const links = useLinks();
  const goals = useData<{ items: Goal[] }>(`${space.api}/me/goals`);
  const learn = skills.filter((held) => held.direction === "learn");
  const active = goals.data?.items.filter((one) => one.status === "active") ?? [];
  const missing = [
    !learn.length && ["Add a skill you want to learn", "Then people can be suggested to you."],
    !skills.some((held) => held.direction === "teach") && [
      "Add a skill you can teach",
      "Then others can find you, and a swap is possible.",
    ],
    week && !week.slots.length && ["Mark your free time", "Then you see when you could both meet."],
    goals.data && !active.length && ["Write down a goal", "Only you can read it."],
  ].filter((one) => one !== false && one !== undefined) as [string, string][];
  return (
    <Section title="What you are learning" aside={<a href={links.profile}>Change it</a>}>
      {learn.length > 0 && (
        <ul className="home-learning">
          {learn.map((held) => {
            const goal = active.find((one) => one.skill.id === held.skill.id);
            return (
              <li key={held.id}>
                <div>
                  <h3>{held.skill.name}</h3>
                  {goal && <p className="soft">{goal.text}</p>}
                  <a href={links.resources({ skill: held.skill.id })}>
                    See lessons
                    <span className="unseen"> for {held.skill.name}</span>
                  </a>
                </div>
                <LevelPath
                  label={`Your level in ${held.skill.name}`}
                  level={held.level}
                  target={held.target_level}
                />
              </li>
            );
          })}
        </ul>
      )}
      {missing.length > 0 && (
        <ul className="home-missing" aria-label="What would help">
          {missing.map(([title, why]) => (
            <li key={title}>
              <a href={links.profile}>
                <Icon name="plus" />
                <span>
                  <b>{title}</b>
                  {why}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
