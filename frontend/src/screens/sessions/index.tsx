import type { ReactNode } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import { useAll } from "../../lib/data";
import { count, firstName, listOf } from "../../lib/names";
import {
  addDays,
  cityOf,
  clock,
  type Day,
  dayKey,
  dayName,
  monday,
  read,
  span,
} from "../../lib/time";
import type { Request, Session } from "../../types";
import {
  Badge,
  type Block,
  Button,
  Crowd,
  DayBlock,
  EmptyState,
  Icon,
  IconButton,
  LinkButton,
  Notice,
  PageHead,
  Panel,
  Portrait,
  Section,
  Segmented,
  Show,
  Skeleton,
  Tabs,
  usePhone,
  WeekGrid,
  When,
} from "../../ui";
import { BothTimes } from "../ask/both";
import { byDay } from "../ask/times";
import { Asked, Settled } from "./request";
import { StateMark } from "./state";
import {
  AGREED,
  AWAITING,
  callAt,
  cancelledOnMe,
  COMPLETED,
  grouped,
  othersIn,
  REQUESTED,
  started,
  type State,
  stateOf,
  titleOf,
  waitsForMe,
} from "./words";
import "./sessions.css";

type Part = "coming" | "requests" | "past";

export default function Sessions() {
  const space = useSpace();
  const { query } = useRoute();
  const me = space.my_membership_id;
  const zone = useMe().user.time_zone;
  const coming = useAll<Session>(`${space.api}/sessions?when=upcoming`);
  const past = useAll<Session>(`${space.api}/sessions?when=past`);
  const requests = useAll<Request>(`${space.api}/requests`);
  const phone = usePhone();
  const show = query.get("show");
  const part: Part = show === "requests" || show === "past" ? show : "coming";
  const week = query.get("view") === "week" && part !== "requests";

  const groups = grouped(requests.data ?? []);
  const open = groups.filter((one) => one[0]?.status === "pending");
  const toAnswer = open.filter((one) => one[0]?.sender.id !== me);
  const sent = open.filter((one) => one[0]?.sender.id === me);
  const earlier = groups.filter((one) => one[0]?.status !== "pending");
  const waiting: Session[] = space.ended
    ? []
    : [
        ...(past.data ?? []).filter((one) => waitsForMe(one)),
        ...(coming.data ?? []).filter((one) => one.other_half?.decision_needed),
        ...(past.data ?? []).filter((one) => cancelledOnMe(one, me)),
      ];
  const has = toAnswer.length + waiting.length > 0;

  const calendar = (
    <Show of={requests} waiting={<Skeleton shape="panel" times={1} />}>
      {(asked) => (
        <Calendar
          zone={zone}
          me={me}
          sessions={[...(coming.data ?? []), ...(past.data ?? [])]}
          asked={asked.filter((one) => one.status === "pending")}
        />
      )}
    </Show>
  );

  return (
    <>
      <PageHead
        title="Sessions"
        aside={
          part !== "requests" && (
            <Segmented
              label="Show sessions as"
              value={week ? "week" : "list"}
              onChange={(view) => setQuery({ view: view === "week" ? view : null, week: null })}
              options={[
                { value: "list", label: "List", icon: phone ? undefined : "list" },
                { value: "week", label: "Week", icon: phone ? undefined : "calendar" },
              ]}
            />
          )
        }
      />
      {space.ended && (
        <div className="sessions-note">
          <Notice title="This pair has ended">
            You can read what you did together. Nothing here can be changed.
          </Notice>
        </div>
      )}
      <Tabs<Part>
        label="Sessions and requests"
        value={part}
        onChange={(next) => setQuery({ show: next === "coming" ? null : next })}
        tabs={[
          {
            value: "coming",
            label: "Coming",
            content: week ? (
              calendar
            ) : (
              <Show of={coming} waiting={<Skeleton shape="panel" times={2} />}>
                {(items) => (
                  <>
                    {has && <Waiting asked={toAnswer} sessions={waiting} />}
                    <Coming items={items} has={has} />
                  </>
                )}
              </Show>
            ),
          },
          {
            value: "requests",
            label: "Requests",
            number: toAnswer.length,
            content: (
              <Show of={requests} waiting={<Skeleton shape="panel" times={2} />}>
                {() => <Requests toAnswer={toAnswer} sent={sent} earlier={earlier} />}
              </Show>
            ),
          },
          {
            value: "past",
            label: "Past",
            content: week ? (
              calendar
            ) : (
              <Show of={past} waiting={<Skeleton shape="row" />}>
                {(items) => <Past items={items} />}
              </Show>
            ),
          },
        ]}
      />
    </>
  );
}

// --- What waits for me ----------------------------------------------------------------

/** The one coloured field of the page. The first request is large, and the rest are lines. */
function Waiting({ asked, sessions }: { asked: Request[][]; sessions: Session[] }) {
  const space = useSpace();
  const links = useLinks();
  const me = space.my_membership_id;
  const [first, ...more] = asked;
  return (
    <Panel tone="blossom" className="waiting" label="Waiting for you">
      {first && <Asked key={first[0]?.id} halves={first} big />}
      {(more.length > 0 || sessions.length > 0) && (
        <ul className="waiting-more">
          {more.length > 0 && (
            <li>
              <Crowd people={more.map((one) => one[0]!.sender)} />
              <h3>
                {more.length === 1
                  ? `${more[0]![0]!.sender.display_name} is waiting for your answer too`
                  : `${count(more.length, "more request")} to answer`}
              </h3>
              <Button look="clear" onClick={() => setQuery({ show: "requests" })}>
                See {more.length === 1 ? "it" : "them"}
              </Button>
            </li>
          )}
          {sessions.map((one) => (
            <Todo key={one.id} session={one} me={me} href={links.session(one.id)} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Todo({ session, me, href }: { session: Session; me: string; href: string }) {
  const zone = useMe().user.time_zone;
  const others = othersIn(session, me);
  const names = listOf(others.map((one) => firstName(one.display_name)));
  const [title, act] = waitsForMe(session)
    ? [`Did ${session.skill.name} with ${names} take place?`, "Answer"]
    : session.status === "cancelled"
      ? names
        ? [`${session.skill.name} with ${names} was cancelled`, "See what else fits"]
        : [`${session.skill.name} was cancelled`, "See the session"]
      : [`The other half of your swap was cancelled. Will you still teach ${names} ${session.skill.name}?`, "Decide"];
  return (
    <li>
      {others.length ? <Crowd people={others} max={2} /> : <span />}
      <div>
        <h3>{title}</h3>
        <StateMark state={stateOf(session)} />
        <p className="soft">
          <When from={session.starts_at} to={session.ends_at} zone={zone} />
        </p>
        {waitsForMe(session) && (
          <p className="soft">
            You can answer until <When from={session.answer_by} zone={zone} />.
          </p>
        )}
      </div>
      <LinkButton look="clear" href={href}>
        {act}
      </LinkButton>
    </li>
  );
}

// --- Coming ---------------------------------------------------------------------------

function Coming({ items, has }: { items: Session[]; has: boolean }) {
  const space = useSpace();
  const links = useLinks();
  const zone = useMe().user.time_zone;
  if (!items.length)
    return (
      <EmptyState
        small={has}
        title="No session is planned"
        action={
          !space.ended && (
            <LinkButton
              look={has ? "soft" : "main"}
              href={space.partner ? links.ask(space.partner.id) : links.discover()}
            >
              {space.partner
                ? `Agree a time with ${firstName(space.partner.display_name)}`
                : "Find someone to learn with"}
            </LinkButton>
          )
        }
      >
        {has
          ? "What you accept appears here."
          : "When you and someone else agree on a time, the session appears here."}
      </EmptyState>
    );
  // One strong field in a view: what waits for me, or else the next session.
  const [first, ...rest] = items;
  const listed = has ? items : rest;
  const seats = items.filter(
    (one) => one.i_teach && !started(one) && one.seat_count > one.learners.length,
  );
  return (
    <>
      {!has && first && <Next session={first} />}
      {listed.length > 0 && (
        <Section
          title={has ? "Coming sessions" : "After that"}
          aside={<p className="soft">Times in {cityOf(zone)}</p>}
        >
          <ul className="coming">
            {listed.map((one) => (
              <ComingRow key={one.id} session={one} />
            ))}
          </ul>
        </Section>
      )}
      {seats.length > 0 && !space.isPair && (
        <Section title="Free seats that you offer">
          <p className="soft sessions-seats">Anyone in this community can take one.</p>
          <ul className="coming">
            {seats.map((one) => (
              <li key={one.id} className="past-row">
                <span className="seats" aria-hidden="true">
                  {Array.from({ length: one.seat_count }, (_, i) => (
                    <i key={i} className={i < one.learners.length ? "is-taken" : undefined} />
                  ))}
                </span>
                <div>
                  <h3>
                    {count(one.seat_count - one.learners.length, "free seat")} in {one.skill.name}
                  </h3>
                  <p className="soft">
                    <When from={one.starts_at} to={one.ends_at} zone={zone} />
                  </p>
                </div>
                <a className="more" href={links.session(one.id)}>
                  Change the seats
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

function Next({ session }: { session: Session }) {
  const space = useSpace();
  const links = useLinks();
  const zone = useMe().user.time_zone;
  const others = othersIn(session, space.my_membership_id);
  const call = callAt(session.meeting_link, space.isPair);
  // From a quarter of an hour before it begins, joining is the thing to do.
  const soon = new Date(session.starts_at).getTime() - Date.now() < 15 * 60_000;
  return (
    <Panel tone="cobalt" className="next" label="Your next session">
      <div className="next-words">
        <div className="next-when">
          <StateMark state={stateOf(session)} />
          <BothTimes from={session.starts_at} to={session.ends_at} zone={zone} />
        </div>
        <h2>{titleOf(session, space.my_membership_id)}</h2>
        <p>
          {session.agenda ? (
            <>
              <b>{session.agenda.split("\n")[0]}</b>
            </>
          ) : (
            "There is no agenda yet. Write down what you want to work on."
          )}
        </p>
        <div className="ui-buttons">
          {soon && call?.href && (
            <LinkButton look="butter" icon="video" href={call.href} outside>
              Join the call
            </LinkButton>
          )}
          <LinkButton look={soon && call?.href ? "clear" : "butter"} href={links.session(session.id)}>
            Open the session
          </LinkButton>
        </div>
      </div>
      <div className="next-who">
        {others.slice(0, 2).map((one) => (
          <Portrait key={one.id} of={one} size="fill" shape="bare" />
        ))}
      </div>
    </Panel>
  );
}

function ComingRow({ session }: { session: Session }) {
  const space = useSpace();
  const links = useLinks();
  const zone = useMe().user.time_zone;
  const others = othersIn(session, space.my_membership_id);
  return (
    <li>
      <a className="coming-row" href={links.session(session.id)}>
        <DayBlock at={session.starts_at} zone={zone} />
        <span className="coming-words">
          <b>{titleOf(session, space.my_membership_id)}</b>
          <span className="soft">
            <When from={session.starts_at} to={session.ends_at} zone={zone} />
          </span>
          {session.agenda && <span className="coming-plan">{session.agenda.split("\n")[0]}</span>}
        </span>
        <span className="coming-end">
          <StateMark state={stateOf(session)} />
          {session.other_half && <Badge icon="swap">Half of a swap</Badge>}
          {others.length > 0 && <Crowd people={others} />}
        </span>
      </a>
    </li>
  );
}

// --- Requests -------------------------------------------------------------------------

function Requests(props: { toAnswer: Request[][]; sent: Request[][]; earlier: Request[][] }) {
  const { toAnswer, sent, earlier } = props;
  const space = useSpace();
  const links = useLinks();
  if (!toAnswer.length && !sent.length && !earlier.length)
    return (
      <EmptyState
        title="No requests yet"
        action={
          !space.ended && (
            <LinkButton href={space.partner ? links.ask(space.partner.id) : links.discover()}>
              {space.partner ? "Agree a time" : "Find someone to ask"}
            </LinkButton>
          )
        }
      >
        When you ask someone, or someone asks you, it appears here until it is answered.
      </EmptyState>
    );
  return (
    <>
      {toAnswer.length > 0 ? (
        <Panel tone="blossom" className="waiting" label="Waiting for your answer">
          {toAnswer.map((one, i) => (
            <Asked key={one[0]?.id} halves={one} big={i === 0} />
          ))}
        </Panel>
      ) : (
        <p className="nobody">Nobody is waiting for your answer.</p>
      )}
      {sent.length > 0 && (
        <Section title={sent.length === 1 ? "You are waiting for an answer" : `You are waiting for ${sent.length} answers`}>
          <div className="sent">
            {sent.map((one) => (
              <Asked key={one[0]?.id} halves={one} />
            ))}
          </div>
        </Section>
      )}
      {earlier.length > 0 && (
        <Section title="Earlier">
          <ul className="coming">
            {earlier.map((one) => (
              <Settled key={one[0]?.id} halves={one} />
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}

// --- Past -----------------------------------------------------------------------------

function Past({ items }: { items: Session[] }) {
  const space = useSpace();
  const links = useLinks();
  const me = space.my_membership_id;
  const open = space.ended ? [] : items.filter((one) => waitsForMe(one));
  const rest = items.filter((one) => !open.includes(one));
  const zone = useMe().user.time_zone;
  if (!items.length)
    return (
      <EmptyState
        title="Nothing is past yet"
        action={
          <Button look="soft" onClick={() => setQuery({ show: null })}>
            See what is coming
          </Button>
        }
      >
        Sessions that are over or were cancelled stay here, with your notes.
      </EmptyState>
    );
  const months = new Map<string, Session[]>();
  for (const one of rest) {
    const month = dayName(read(one.starts_at, zone), { month: "long", year: "numeric" });
    months.set(month, [...(months.get(month) ?? []), one]);
  }
  return (
    <>
      {open.length > 0 && (
        <Panel tone="blossom" className="waiting" label="Did these take place?">
          <ul className="waiting-more">
            {open.map((one) => (
              <Todo key={one.id} session={one} me={me} href={links.session(one.id)} />
            ))}
          </ul>
        </Panel>
      )}
      {[...months].map(([month, some]) => (
        <Section key={month} title={month}>
          <ul className="coming">
            {some.map((one) => (
              <li key={one.id}>
                <a className="coming-row is-past" href={links.session(one.id)}>
                  <DayBlock at={one.starts_at} zone={zone} />
                  <span className="coming-words">
                    <b>{titleOf(one, me)}</b>
                    <span className="soft">{span(one.starts_at, one.ends_at, zone)}</span>
                  </span>
                  <span className="coming-end">
                    <StateMark state={stateOf(one, space.ended)} />
                    <Crowd people={othersIn(one, me)} />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </>
  );
}

// --- A week ---------------------------------------------------------------------------

const written = (day: Day) =>
  [day.year, day.month, day.date].map((one) => String(one).padStart(2, "0")).join("-");
function readDay(text: string | null): Day | undefined {
  const [year, month, date] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text ?? "")?.slice(1).map(Number) ?? [];
  return year && month && date ? { year, month, date } : undefined;
}

const BLOCKS = {
  ink: "plan",
  butter: "shared",
  blossom: "wait",
  mint: "done",
  open: "ask",
  plain: "none",
  danger: "none",
} as const;

function Calendar(props: { zone: string; me: string; sessions: Session[]; asked: Request[] }) {
  const { zone, me, sessions, asked } = props;
  const { ended } = useSpace();
  const links = useLinks();
  const { query } = useRoute();
  const today = monday(read(new Date(), zone));
  const first = monday(readDay(query.get("week")) ?? today);
  const last = addDays(first, 6);
  const show = (day: Day) =>
    setQuery({ week: dayKey(day) === dayKey(today) ? null : written(day) });
  const inWeek = (day: Day) => dayKey(day) >= dayKey(first) && dayKey(day) <= dayKey(last);
  const pieces = (one: { id: string; starts_at: string; ends_at: string }) =>
    byDay({ from: new Date(one.starts_at), to: new Date(one.ends_at) }, zone)
      .filter((piece) => inWeek(piece.day))
      .map((piece) => ({
        ...piece,
        key: `${one.id}${piece.from}`,
        says: `${dayName(piece.day)}, ${clock(piece.from)} to ${clock(piece.to % 1440)}`,
      }));
  const words = (
    state: State,
    piece: { from: number; to: number },
    skill: string,
    people: { display_name: string }[],
  ): ReactNode => (
    <>
      <span className="weekly-time">
        <Icon name={state.icon} size={16} />
        <span className="weekly-hours">
          {clock(piece.from)} to {clock(piece.to % 1440)}
        </span>
        <span className="weekly-word">{state.word}</span>
      </span>
      <b>{skill}</b>
      <span>{listOf(people.map((one) => firstName(one.display_name)))}</span>
    </>
  );
  const seen = new Map([REQUESTED, AGREED, AWAITING, COMPLETED].map((one) => [one.word, one]));
  const blocks: Block[] = [
    ...asked.flatMap((one) => {
      const other = one.sender.id === me ? one.recipient : one.sender;
      return pieces(one).map(({ says, ...piece }) => ({
        ...piece,
        tone: BLOCKS.open,
        text: words(REQUESTED, piece, one.skill.name, [other]),
        label: `${one.skill.name} with ${other.display_name}, requested, waits for an answer. ${says}`,
        href: links.sessions({ show: "requests" }),
      }));
    }),
    ...sessions
      .filter((one) => one.status !== "cancelled")
      .flatMap((one) => {
        const state = stateOf(one, ended);
        return pieces(one).map(({ says, ...piece }) => {
          seen.set(state.word, state);
          return {
            ...piece,
            tone: BLOCKS[state.tone],
            text: words(state, piece, one.skill.name, othersIn(one, me)),
            label: `${titleOf(one, me)}, ${state.word}. ${says}`,
            href: links.session(one.id),
          };
        });
      }),
  ];
  // At least six hours, so that an empty week still looks like one.
  const from = Math.max(0, Math.min(...blocks.map((one) => one.from), 960) - 60);
  const to = Math.min(1440, Math.max(from + 300, ...blocks.map((one) => one.to)) + 60);
  const short = { day: "numeric", month: "long" } as const;
  return (
    <section className="weekly" aria-label="Week">
      <div className="weekly-head">
        <h2 aria-live="polite">
          {dayName(first, first.month === last.month ? { day: "numeric" } : short)} to{" "}
          {dayName(last, short)}
        </h2>
        {dayKey(first) !== dayKey(today) && (
          <Button look="text" onClick={() => show(today)}>
            This week
          </Button>
        )}
        <IconButton icon="left" look="well" label="Week before" onClick={() => show(addDays(first, -7))} />
        <IconButton icon="right" look="well" label="Next week" onClick={() => show(addDays(first, 7))} />
      </div>
      <p className="pick-key">
        {[...seen.values()].map((one) => (
          <StateMark key={one.word} state={one} />
        ))}
        <span>Times in {cityOf(zone)}</span>
        {blocks.length === 0 && <span>Nothing in this week.</span>}
      </p>
      <WeekGrid
        start={first}
        zone={zone}
        blocks={blocks}
        roomy
        opens={Math.floor(from / 60) * 60}
        shuts={Math.ceil(to / 60) * 60}
      />
    </section>
  );
}
