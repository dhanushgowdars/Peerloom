import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import type { About } from "../../contracts";
import { useAction } from "../../lib/action";
import { post, withQuery } from "../../lib/api";
import { useAll, useData } from "../../lib/data";
import { firstName, namesOf } from "../../lib/names";
import { addDays, moment, read } from "../../lib/time";
import type {
  HeldSkill,
  MySkill,
  Ref,
  Request,
  Session,
  SkillRef,
  Suggestions,
  Week,
} from "../../types";
import {
  Button,
  EmptyState,
  Icon,
  type IconName,
  LinkButton,
  Notice,
  Panel,
  Portrait,
  RadioCards,
  say,
  Segmented,
  Select,
  Show,
  Skeleton,
  TextArea,
  usePhone,
  When,
} from "../../ui";
import { BothTimes, Moment } from "./both";
import { type Plan, TimePicker, type View } from "./picker";
import { after, type Interval, myFreeTimes, overlaps, sharedTimes, startsIn } from "./times";
import "./ask.css";

type Kind = "teach" | "together" | "swap";
type Person = Ref & { skills: HeldSkill[]; about?: About | null };
type Pick = { at: Date; minutes: number };

const KINDS: Record<string, Kind> = {
  teach: "teach",
  mentor: "teach",
  together: "together",
  swap: "swap",
  exchange: "swap",
};

export default function Ask() {
  const { arg } = useRoute();
  const space = useSpace();
  const links = useLinks();
  const person = useData<Person>(`${space.api}/members/${arg}`);
  const mine = useData<{ items: MySkill[] }>(`${space.api}/me/skills`);
  if (arg === space.my_membership_id)
    return (
      <EmptyState
        title="This is you"
        action={<LinkButton href={links.discover()}>Find someone to ask</LinkButton>}
      >
        Choose someone else to learn with.
      </EmptyState>
    );
  if (space.ended)
    return (
      <EmptyState
        title="You can no longer ask each other here"
        action={<LinkButton href={links.sessions()}>See your past sessions</LinkButton>}
      >
        This pair has ended. What you did together stays, and you can read it.
      </EmptyState>
    );
  return (
    <Show of={person} waiting={<Skeleton shape="page" />}>
      {(who) => (
        <Show of={mine} waiting={<Skeleton shape="page" />}>
          {({ items }) => <Choices key={who.id} who={who} mine={items} />}
        </Show>
      )}
    </Show>
  );
}

/** What these two people can do with each other, by the rules of the server. */
function useKinds(who: Person, mine: MySkill[]) {
  const space = useSpace();
  const learning = mine.filter((one) => one.direction === "learn");
  const theirs = who.skills;
  const iLearn = (id: string) => learning.some((one) => one.skill.id === id);
  const teach = theirs
    .filter((one) => one.direction === "teach" && one.open_to_requests)
    .map((one) => one.skill)
    .sort((a, b) => Number(iLearn(b.id)) - Number(iLearn(a.id)));
  const together = theirs
    .filter(
      (one) =>
        one.direction === "learn" &&
        learning.some(
          (own) =>
            own.skill.id === one.skill.id &&
            (space.isPair || (own.study_together && one.study_together)),
        ),
    )
    .map((one) => one.skill);
  const wanted = theirs.filter((one) => one.direction === "learn").map((one) => one.skill.id);
  const back = mine
    .filter(
      (one) =>
        one.direction === "teach" && one.open_to_requests && wanted.includes(one.skill.id),
    )
    .map((one) => one.skill);
  return { teach, together, back };
}

function Choices({ who, mine }: { who: Person; mine: MySkill[] }) {
  const { query } = useRoute();
  const space = useSpace();
  const links = useLinks();
  const name = firstName(who.display_name);
  const { teach, together, back } = useKinds(who, mine);
  const kinds: Kind[] = [
    ...(teach.length ? (["teach"] as const) : []),
    ...(together.length ? (["together"] as const) : []),
    ...(teach.length && back.length ? (["swap"] as const) : []),
  ];
  const wish = query.get("skill");
  const has = (some: SkillRef[]) => some.some((one) => one.id === wish);
  const asked = KINDS[query.get("kind") ?? ""];
  const kind =
    asked && kinds.includes(asked)
      ? asked
      : !asked && !has(teach) && has(together)
        ? "together"
        : kinds[0];
  if (!kind) {
    const closed = who.skills.filter((one) => one.direction === "teach").map((one) => one.skill);
    return (
      <div className="ask-none">
        <Portrait of={who} size="fill" />
        <div>
          <h1>There is nothing to ask {name} for yet</h1>
          <p>
            {back.length
              ? `${name} wants to learn ${back[0]?.name}, and you teach it. The person who learns sends the request, so ${name} can ask you.`
              : closed.length
                ? `${name} teaches ${namesOf(closed.map((one) => ({ display_name: one.name })))}, but does not take requests for it at the moment.`
                : `${name} does not teach anything here, and you are not learning the same skill together.`}
          </p>
          <LinkButton href={links.discover()}>Find someone else</LinkButton>
        </div>
      </div>
    );
  }
  const skills = kind === "together" ? together : teach;
  const skill = skills.find((one) => one.id === wish) ?? skills[0]!;
  // What was asked for is not possible. Say so, and do not quietly show something else.
  const wishName = who.skills.find((one) => one.skill.id === wish)?.skill.name;
  const changed =
    wish && skill.id !== wish
      ? wishName
        ? `${name} does not take requests for ${wishName} at the moment.`
        : `${name} does not offer the skill that you came for.`
      : asked && asked !== kind
        ? asked === "together"
          ? "You are not both learning this skill together, so choose another way."
          : asked === "swap"
            ? "You have nothing to swap for this yet."
            : `${name} does not teach this skill.`
        : undefined;
  return (
    <Agree
      // Another person, skill or kind has other shared times, so the choice starts again.
      key={`${kind}${skill.id}`}
      {...{ who, name, kind, kinds, skill, skills, back, changed }}
      start={query.get("start")}
      partner={space.isPair}
    />
  );
}

function Agree(props: {
  who: Person;
  name: string;
  kind: Kind;
  kinds: Kind[];
  skill: SkillRef;
  skills: SkillRef[];
  back: SkillRef[];
  changed?: string;
  start: string | null;
  partner: boolean;
}) {
  const { who, name, kind, skill, back } = props;
  const { query } = useRoute();
  const space = useSpace();
  const links = useLinks();
  const phone = usePhone();
  const zone = useMe().user.time_zone;
  const theirZone = who.about?.time_zone;
  const week = useData<Week>(`${space.api}/me/availability`);
  const path = (values: object) =>
    withQuery(`${space.api}/suggestions`, { relationship: "any", limit: 100, ...values });
  const forSkill = useData<Suggestions>(path({ skill_id: skill.id }));
  const found = forSkill.data?.items.find((one) => one.person.id === who.id);
  // Someone who does not fit this skill can still fit another one, and be free at the same times.
  const forAny = useData<Suggestions>(forSkill.data && !found ? path({}) : null);
  const coming = useAll<Session>(`${space.api}/sessions?when=upcoming`);
  const requests = useAll<Request>(`${space.api}/requests?box=sent`);

  const facts = found ?? forAny.data?.items.find((one) => one.person.id === who.id);
  const times = facts?.reasons.find((one) => one.code === "shared_time")?.times;
  const waiting = forSkill.loading || week.loading || coming.loading || forAny.loading;
  const mine = useMemo(() => myFreeTimes(week.data), [week.data]);
  const shared = useMemo(
    () => sharedTimes(times ?? [], zone, theirZone, mine),
    [times, zone, theirZone, mine],
  );
  const me = space.my_membership_id;
  const plans: Plan[] = (coming.data ?? []).map((one) => ({
    key: one.id,
    from: new Date(one.starts_at),
    to: new Date(one.ends_at),
    text: `${one.skill.name} with ${namesOf([one.teacher, ...one.learners].filter((p) => p.id !== me)) || "nobody yet"}`,
  }));

  const [chosen, setChosen] = useState<Partial<Pick>>({});
  const [second, setSecond] = useState<Partial<Pick>>();
  const [half, setHalf] = useState<"learn" | "teach">("learn");
  const [backId, setBackId] = useState(back[0]?.id);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState<Request>();
  const { busy, error, run } = useAction();
  const view: View = query.get("view") === "week" ? "week" : "month";

  // The first shared time is chosen from the start, so that asking takes one press.
  const swap = kind === "swap";
  const given = props.start && !Number.isNaN(Date.parse(props.start)) ? new Date(props.start) : undefined;
  const first = firstPick(shared, mine, plans, zone, swap ? 2 : 1, given);
  const learn: Pick = { at: chosen.at ?? first.at, minutes: chosen.minutes ?? first.minutes };
  const teach: Pick = {
    at: second?.at ?? after(learn.at, learn.minutes),
    minutes: second?.minutes ?? learn.minutes,
  };
  const editing = swap && half === "teach";
  const now = editing ? teach : learn;
  const change = (next: Partial<Pick>) =>
    editing
      ? setSecond({ at: teach.at, minutes: teach.minutes, ...second, ...next })
      : setChosen({ at: learn.at, minutes: learn.minutes, ...next });
  const span = (one: Pick): Interval => ({ from: one.at, to: after(one.at, one.minutes) });
  const crossing = swap && overlaps(span(learn), span(teach));
  const backSkill = back.find((one) => one.id === backId) ?? back[0];
  const earlier = requests.data?.find(
    (one) =>
      one.status === "pending" &&
      one.recipient.id === who.id &&
      one.skill.id === skill.id &&
      one.teacher_id === who.id &&
      (one.kind === "together") === (kind === "together"),
  );

  async function send() {
    const body = (one: Pick, id: string) => ({
      skill_id: id,
      starts_at: one.at.toISOString(),
      minutes: one.minutes,
    });
    const words = message.trim() || null;
    let answer: Request | undefined;
    const done = await run(async () => {
      if (swap && backSkill)
        answer = (
          await post<{ learn: Request }>(`${space.api}/swaps`, {
            to: who.id,
            learn: body(learn, skill.id),
            teach: body(teach, backSkill.id),
            message: words,
          })
        ).learn;
      else
        answer = await post<Request>(`${space.api}/requests`, {
          to: who.id,
          kind,
          message: words,
          ...body(learn, skill.id),
        });
    });
    if (done && answer) setSent(answer);
  }

  if (sent)
    return (
      <Sent
        who={who}
        name={name}
        request={sent}
        zone={zone}
        theirZone={theirZone}
        teach={swap && backSkill ? { skill: backSkill, ...span(teach) } : undefined}
      />
    );

  const title =
    kind === "teach"
      ? `Learn ${skill.name} with ${name}`
      : kind === "together"
        ? `Learn ${skill.name} together with ${name}`
        : `Swap ${backSkill?.name} for ${skill.name} with ${name}`;
  const verb = swap ? "Propose this swap" : `Ask ${name}`;
  const ask = (again = false) => (
    <Button look="butter" icon={swap ? "swap" : "send"} wide busy={busy} disabled={crossing} onClick={() => void send()}>
      {again ? `${verb} for this time` : verb}
    </Button>
  );
  const other = { name, zone: theirZone };

  const words = (
    <div key="words" className="ask-words">
      <TextArea
        label={`Message to ${name}`}
        hint={`Only ${name} can read it.`}
        optional
        rows={phone ? 1 : 2}
        maxLength={280}
        placeholder="What would you like to work on?"
        value={message}
        onChange={(event) => setMessage(event.target.value)}
      />
    </div>
  );
  const go = (
    <div key="go" className="ask-go">
      {earlier && !swap ? (
        <>
          <p>
            You are already waiting for an answer from {name}, for{" "}
            <When from={earlier.starts_at} to={earlier.ends_at} zone={zone} short />.
          </p>
          <LinkButton look="butter" wide href={links.sessions({ show: "requests" })}>
            See your request
          </LinkButton>
        </>
      ) : (
        <>
          {ask()}
          <p>
            {crossing
              ? "The two halves overlap. Choose another time for one of them."
              : `Nothing is booked until ${name} says yes.`}
          </p>
        </>
      )}
    </div>
  );
  const sending = (
    <Panel tone="cobalt" className={swap ? "ask-send is-swap" : "ask-send"} label="Your request">
      {swap && backSkill ? (
        <div className="ask-halves">
          <Half icon="learn" words={`${name} teaches you ${skill.name}`}>
            <BothTimes {...span(learn)} zone={zone} other={other} />
          </Half>
          <Half icon="teach" words={`You teach ${name} ${backSkill.name}`}>
            <BothTimes {...span(teach)} zone={zone} other={other} />
          </Half>
        </div>
      ) : (
        <BothTimes {...span(learn)} zone={zone} other={other} />
      )}
      {phone ? [go, words] : [words, go]}
    </Panel>
  );

  const picker = (
    <div className="ask-pick">
      {waiting ? (
        <Skeleton shape="panel" times={1} />
      ) : (
        <TimePicker
          // A week opens where the time of this half is.
          key={half}
          name={name}
          zone={zone}
          shared={shared}
          mine={mine}
          plans={plans}
          value={now.at}
          minutes={now.minutes}
          whole={swap && !second ? now.minutes * 2 : now.minutes}
          onChange={(at) => change({ at })}
          onMinutes={(minutes) => change({ minutes })}
          view={view}
          onView={(next) => setQuery({ view: next === "week" ? next : null })}
          before={
            swap && (
              <div className="ask-half">
                <Segmented
                  label="Which half to choose a time for"
                  wide
                  value={half}
                  onChange={setHalf}
                  options={[
                    { value: "learn", label: `${name} teaches` },
                    { value: "teach", label: "You teach" },
                  ]}
                />
                {editing &&
                  (second ? (
                    <Button look="text" onClick={() => setSecond(undefined)}>
                      Put it right after the first half
                    </Button>
                  ) : (
                    <p className="soft">It follows the first half, unless you move it.</p>
                  ))}
              </div>
            )
          }
          lengthLabel={swap ? "Length of this half" : "Length"}
        />
      )}
      {phone && !waiting && !(earlier && !swap) && (
        <Panel tone="cobalt" className="ask-again">
          <BothTimes {...span(now)} zone={zone} other={other} />
          {ask(true)}
        </Panel>
      )}
    </div>
  );

  return (
    <div className="ask">
      <section className="ask-who">
        <Portrait of={who} size="fill" />
        <div>
          <h1>{title}</h1>
          <p className="soft">
            {waiting
              ? "Looking for a time when you are both free."
              : shared.length
                ? kind === "together"
                  ? "Nobody has to teach. The marked days are when you are both free."
                  : `The marked days are when you and ${name} are both free.`
                : `No shared free time is known. Suggest any time, and ${name} can answer with another.`}
            {!waiting && week.data?.slots.length === 0 && (
              <>
                {" "}
                <a href={links.profile}>Add your free time</a> to see when it fits.
              </>
            )}
          </p>
        </div>
      </section>
      <div className="ask-kinds">
        {props.changed && <Notice tone="warn">{props.changed}</Notice>}
        {props.kinds.length > 1 && (
          <RadioCards
            legend="What would you like to do?"
            hideLegend
            value={kind}
            onChange={(next) => setQuery({ kind: next })}
            options={props.kinds.map((one) => ({
              value: one,
              ...{
                teach: { title: "Learn", text: `${name} teaches you` },
                together: { title: "Learn it together", text: "You are both learning it" },
                swap: { title: "Swap", text: `Then you teach ${name} ${backSkill?.name}` },
              }[one],
            }))}
          />
        )}
        {props.skills.length > 1 && (
          <Select
            label={kind === "together" ? "What you both learn" : `What ${name} teaches you`}
            value={skill.id}
            onChange={(event) => setQuery({ skill: event.target.value, kind })}
            options={props.skills.map((one) => ({ value: one.id, label: one.name }))}
          />
        )}
        {swap && back.length > 1 && (
          <Select
            label="What you teach"
            value={backSkill?.id}
            onChange={(event) => setBackId(event.target.value)}
            options={back.map((one) => ({ value: one.id, label: one.name }))}
          />
        )}
      </div>
      <div className="ask-main">
        {phone ? (
          <>
            {sending}
            {error && <Refusal error={error} name={name} />}
            <h2 className="ask-or">Or choose another time</h2>
            {picker}
          </>
        ) : (
          <>
            {picker}
            {sending}
            {error && <Refusal error={error} name={name} />}
          </>
        )}
      </div>
    </div>
  );
}

const Half = (props: { icon: IconName; words: string; children: ReactNode }) => (
  <div>
    <p>
      <Icon name={props.icon} size={18} /> {props.words}
    </p>
    {props.children}
  </div>
);

/** A shared time in at least an hour. Without one: a time when I am free, or tomorrow evening. */
function firstPick(
  shared: Interval[],
  mine: Interval[],
  plans: Interval[],
  zone: string,
  halves: number,
  given?: Date,
): Pick {
  const soon = after(new Date(), 60);
  if (given && given > new Date()) {
    const fits = [60, 45, 30].find((minutes) =>
      shared.some((one) => one.from <= given && after(given, minutes * halves) <= one.to),
    );
    return { at: given, minutes: fits ?? 60 };
  }
  for (const known of [shared, mine])
    for (const minutes of [60, 45, 30]) {
      const at = startsIn(known, minutes * halves, plans, soon)[0];
      if (at) return { at, minutes };
    }
  return { at: moment(addDays(read(new Date(), zone), 1), 18 * 60, zone), minutes: 60 };
}

/** Why it was refused, and what to do about it. The time and the message stay. */
function Refusal(props: { error: { code: string; message: string; fields: { message: string }[] }; name: string }) {
  const { error, name } = props;
  const links = useLinks();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), [error]);
  const next: Record<string, string> = {
    already_booked: "Choose a time when you have no session.",
    not_available: "Choose another time.",
    week_full: "Choose a time in another week.",
    invalid_time: "Choose another day.",
    not_together: `Both of you need to say that you want to learn it with someone. You can still look for a person who does.`,
    not_offered: `${name} may have stopped taking requests for it. You can choose another skill or person.`,
    already_asked: "You can withdraw that request, and then ask again.",
    too_many_requests: "",
  };
  const link: Record<string, [string, string]> = {
    already_asked: ["See your request", links.sessions({ show: "requests" })],
    too_many_requests: ["See your requests", links.sessions({ show: "requests" })],
    already_booked: ["See your sessions", links.sessions()],
    not_together: ["Find someone else", links.discover()],
    not_offered: ["Find someone else", links.discover()],
  };
  const [label, href] = link[error.code] ?? [];
  return (
    <div ref={box} tabIndex={-1} className="ask-refused">
      <Notice
        tone="danger"
        title={error.message}
        action={
          href && (
            <LinkButton look="soft" size="s" href={href}>
              {label}
            </LinkButton>
          )
        }
      >
        {next[error.code]} {error.fields.map((one) => one.message).join(". ")}
      </Notice>
    </div>
  );
}

/** After sending: what was asked, what happens next, and for a guest the answer. */
function Sent(props: {
  who: Person;
  name: string;
  request: Request;
  zone: string;
  theirZone?: string;
  teach?: { skill: SkillRef } & Interval;
}) {
  const { who, name, request, zone, theirZone, teach } = props;
  const space = useSpace();
  const links = useLinks();
  const { guest } = useMe();
  const { busy, error, run } = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const all = useAll<Request>(`${space.api}/requests?box=sent`);
  const status = all.data?.find((one) => one.id === request.id)?.status ?? request.status;
  const agreed = status === "accepted";
  const coming = useAll<Session>(agreed ? `${space.api}/sessions?when=upcoming` : null);
  const session = coming.data?.find(
    (one) =>
      one.starts_at === request.starts_at &&
      one.skill.id === request.skill.id &&
      one.teacher.id === request.teacher_id,
  );
  const what = teach ? "swap" : "request";
  useEffect(() => {
    scrollTo(0, 0);
    heading.current?.focus();
  }, [agreed]);
  const answer = async () => {
    const id = teach ? request.swap_id : request.id;
    if (await run(() => post("/demo/answer", { what, id }))) say(`${name} said yes.`);
  };
  return (
    <section className="ask-sent">
      <div className="ask-sent-words">
        <h1 ref={heading} tabIndex={-1}>
          {agreed
            ? teach
              ? "Both sessions are booked"
              : "Your session is booked"
            : teach
              ? `Your swap is with ${name}`
              : `${name} has your request`}
        </h1>
        <div className="ask-halves">
          <div>
            <p>
              {teach
                ? `${name} teaches you ${request.skill.name}`
                : request.kind === "together"
                  ? `${request.skill.name}, learned together`
                  : request.skill.name}
            </p>
            <BothTimes
              from={request.starts_at}
              to={request.ends_at}
              zone={zone}
              other={{ name, zone: theirZone }}
            />
          </div>
          {teach && (
            <div>
              <p>
                You teach {name} {teach.skill.name}
              </p>
              <BothTimes from={teach.from} to={teach.to} zone={zone} other={{ name, zone: theirZone }} />
            </div>
          )}
        </div>
        <p className="ask-sent-next">
          {agreed ? (
            "Write down what you want to work on, so that you can start at once."
          ) : (
            <>
              Nothing is booked yet. {name} can say yes, say no, or suggest another time until{" "}
              <Moment at={request.expires_at} zone={zone} />. The answer appears under Sessions.
            </>
          )}
        </p>
        <div className="ui-buttons">
          {agreed ? (
            <LinkButton look="butter" href={session ? links.session(session.id) : links.sessions()}>
              {session ? "Open the session" : "See your sessions"}
            </LinkButton>
          ) : (
            guest && (
              <Button look="butter" busy={busy} onClick={() => void answer()}>
                Demo: let {name} answer
              </Button>
            )
          )}
          {!agreed && (
            <LinkButton
              look={guest ? "clear" : "butter"}
              href={links.sessions({ show: "requests" })}
            >
              See your requests
            </LinkButton>
          )}
          <LinkButton look="clear" href={links.discover()}>
            Find someone else
          </LinkButton>
        </div>
        {!agreed && guest && (
          <p className="ask-sent-demo">
            {name} is invented, so nobody is really there. In the demo they always say yes when they
            can.
          </p>
        )}
        {error && <Notice tone="danger">{error.message}</Notice>}
      </div>
      <Portrait of={who} size="fill" shape="bare" />
    </section>
  );
}
