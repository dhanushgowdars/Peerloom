import type { ReactNode } from "react";
import { useEffect } from "react";
import { all, get, post } from "./api";
import { nextShared, sameClock } from "./asking";
import { Icon } from "./icons";
import { answerPath, group } from "./requests";
import { Offer, Want } from "./reasons";
import type {
  Goal,
  MySkill,
  Request,
  Session,
  Slot,
  Space,
  Suggestions,
  Waiting,
  Week,
} from "./types";
import { Act, count, Empty, type Loaded, names, say, Show, useLoad, When } from "./ui";
import { PersonSwatch } from "./weave";

type Known = {
  requests: Request[];
  coming: Session[];
  past: Session[];
  skills: MySkill[];
  goals: Goal[];
  week: Week;
  suggestions: Suggestions;
};

export function HomePage({ space, waiting }: { space: Space; waiting: Loaded<Waiting> }) {
  const path = `/spaces/${space.id}`;
  const known = useLoad(async (): Promise<Known> => {
    const [requests, coming, past, skills, goals, week, suggestions] = await Promise.all([
      all<Request>(`${path}/requests`),
      all<Session>(`${path}/sessions?when=upcoming`),
      all<Session>(`${path}/sessions?when=past`),
      get<{ items: MySkill[] }>(`${path}/me/skills`),
      get<{ items: Goal[] }>(`${path}/me/goals`),
      get<Week>(`${path}/me/availability`),
      get<Suggestions>(`${path}/suggestions?limit=4`),
    ]);
    return { requests, coming, past, skills: skills.items, goals: goals.items, week, suggestions };
  }, [path]);
  const { reload } = waiting;
  useEffect(() => void reload(), [reload]);
  return (
    <Show of={known}>
      {(data) => (
        <>
          <First space={space} known={data} reload={known.reload} />
          <AlsoWaiting space={space} waiting={waiting} />
          <div className="home-cols">
            <div>
              {needsSetUp(data) && <SetUp space={space} known={data} />}
              <WeekAhead space={space} known={data} />
            </div>
            <Teachers space={space} found={data.suggestions} />
          </div>
        </>
      )}
    </Show>
  );
}

const needsSetUp = ({ skills, week }: Known) =>
  !week.slots.length ||
  !skills.some((held) => held.direction === "learn") ||
  !skills.some((held) => held.direction === "teach");

const over = (session: Session) => new Date(session.ends_at).getTime() <= Date.now();
const other = (session: Session) =>
  session.i_teach ? names(session.learners) || "nobody" : session.teacher.display_name;

/** The page opens with the one thing that matters most now. */
function First(props: { space: Space; known: Known; reload: () => Promise<void> }) {
  const { space, known, reload } = props;
  const base = `#/space/${space.id}`;
  const ask = group(known.requests).find(
    ([one]) => one?.status === "pending" && one.recipient.id === space.my_membership_id,
  );
  const one = ask?.[0];
  if (ask && one) {
    const message = ask.find((half) => half.message)?.message;
    const iTeach = one.teacher_id === space.my_membership_id;
    return (
      <Lead
        title={
          one.swap_id
            ? `${one.sender.display_name} proposes a swap`
            : `${one.sender.display_name} ${iTeach ? "asks you to teach" : "offers to teach you"} ${one.skill.name}`
        }
        actions={
          <>
            <Act
              kind="main"
              act={async () => {
                try {
                  await post(`${answerPath(space, one)}/accept`);
                  say(one.swap_id ? "Swap agreed." : "Session agreed.");
                } finally {
                  await reload();
                }
              }}
            >
              Accept
            </Act>
            <a className="btn quiet" href={`${base}/requests`}>
              See the request
            </a>
          </>
        }
      >
        {ask.map((half) => (
          <p key={half.id}>
            {one.swap_id &&
              (half.teacher_id === space.my_membership_id ? "You teach " : "You learn ")}
            {one.swap_id && `${half.skill.name}, `}
            <When from={half.starts_at} to={half.ends_at} />
          </p>
        ))}
        {message && <p>“{message}”</p>}
      </Lead>
    );
  }
  const unsettled = known.past.find(
    (session) => session.status === "confirmed" && over(session) && !session.my_reflection,
  );
  if (unsettled)
    return (
      <Lead
        title={`Did ${unsettled.skill.name} with ${other(unsettled)} take place?`}
        actions={
          <a className="btn main" href={`${base}/sessions/${unsettled.id}`}>
            Say what happened
          </a>
        }
      >
        <p>
          Planned for <When from={unsettled.starts_at} to={unsettled.ends_at} />. You can answer
          until <When from={unsettled.answer_by} />.
        </p>
      </Lead>
    );
  const undecided = known.coming.find((session) => session.other_half?.decision_needed);
  if (undecided)
    return (
      <Lead
        title={`Will you still teach ${other(undecided)} ${undecided.skill.name}?`}
        actions={
          <a className="btn main" href={`${base}/sessions/${undecided.id}`}>
            Decide
          </a>
        }
      >
        <p>The other half of this swap was cancelled.</p>
      </Lead>
    );
  const next = known.coming.find((session) => session.status === "confirmed");
  if (next)
    return (
      <Lead
        title={`Next: ${next.skill.name} with ${other(next)}`}
        actions={
          <a className="btn main" href={`${base}/sessions/${next.id}`}>
            Open the plan
          </a>
        }
      >
        <p>
          <When from={next.starts_at} to={next.ends_at} />.{" "}
          {next.agenda ? `Agenda: ${next.agenda}` : "There is no agenda yet."}
        </p>
      </Lead>
    );
  if (!known.skills.length)
    return (
      <Lead title={`Welcome to ${space.name}`}>
        <p>Say what you can teach and what you want to learn. Suggestions are based on that.</p>
      </Lead>
    );
  const best = known.suggestions.items[0];
  if (best) {
    const { person, taught, reasons } = best;
    const start = nextShared(reasons, known.suggestions.time_zone);
    const back = reasons.find((reason) => reason.code === "can_swap")?.skills;
    return (
      <Lead
        title={`${person.display_name} could teach you ${taught.name}`}
        actions={
          <a className="btn main" href={`${base}/people/${person.id}`}>
            See why, and ask
          </a>
        }
      >
        {start && (
          <p>
            You are both free on <When from={start.toISOString()} />.
          </p>
        )}
        {back && (
          <p>They want to learn the {back.map((one) => one.name).join(", ")} that you teach.</p>
        )}
        {!start && !back && <p>Nothing is planned, and nobody is waiting for you.</p>}
      </Lead>
    );
  }
  return (
    <Lead
      title="Nothing is waiting for you"
      actions={
        <a className="btn main" href={`${base}/find`}>
          Find someone to learn from
        </a>
      }
    >
      <p>You have no sessions planned in {space.name}.</p>
    </Lead>
  );
}

function Lead(props: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="lead-item">
      <h1>{props.title}</h1>
      <div className="lead-text">{props.children}</div>
      {props.actions && <div className="actions">{props.actions}</div>}
    </section>
  );
}

function AlsoWaiting({ space, waiting }: { space: Space; waiting: Loaded<Waiting> }) {
  const base = `#/space/${space.id}`;
  const w = waiting.data;
  if (waiting.error) return <Show of={waiting}>{() => null}</Show>;
  if (!w || w.to_answer + w.to_confirm + w.to_decide + w.cancelled_on_you === 0) return null;
  return (
    <section className="waiting">
      <h2>Waiting for you</h2>
      <ul>
        {w.to_answer > 0 && (
          <li>
            <a href={`${base}/requests`}>{count(w.to_answer, "request")} to answer</a>
          </li>
        )}
        {w.to_confirm > 0 && (
          <li>
            <a href={`${base}/sessions`}>
              {count(w.to_confirm, "session")} to confirm: did it take place?
            </a>
          </li>
        )}
        {w.to_decide > 0 && (
          <li>
            <a href={`${base}/sessions`}>
              {count(w.to_decide, "session")} to keep or cancel, because the other half of the swap
              was cancelled
            </a>
          </li>
        )}
        {w.cancelled_on_you > 0 && (
          <li>
            <a href={`${base}/sessions`}>
              {count(w.cancelled_on_you, "coming session")} cancelled by someone else
            </a>
          </li>
        )}
      </ul>
    </section>
  );
}

function SetUp({ space, known }: { space: Space; known: Known }) {
  const has = (direction: string) => known.skills.some((held) => held.direction === direction);
  const steps = [
    [has("learn"), "Add a skill you want to learn", "So that people can be suggested to you."],
    [
      has("teach"),
      "Add a skill you can teach",
      "So that others can find you. It also makes swaps possible.",
    ],
    [
      known.week.slots.length > 0,
      "Mark your free time",
      "Optional. Suggestions then show when you could both meet.",
    ],
    [
      known.goals.length > 0,
      "Write down a goal",
      "Optional. Only you can read it. It counts most when people are put in order.",
    ],
  ] as const;
  return (
    <section className="set-up">
      <h2>Get useful suggestions</h2>
      <ol>
        {steps.map(([done, title, why]) => (
          <li key={title} className={done ? "done" : undefined}>
            <span className="tick">{done && <Icon name="check" size={16} />}</span>
            <span>
              {done ? (
                <>
                  {title} <span className="soft">(done)</span>
                </>
              ) : (
                <>
                  <a href={`#/space/${space.id}/profile`}>{title}</a>
                  <span className="soft">{why}</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// --- The next seven days --------------------------------------------------------------

type Block = {
  key: string;
  from: Date;
  to: Date;
  label: string;
  who: string;
  teach: boolean;
  asked: boolean;
  href: string;
};

function blocks(space: Space, { coming, requests }: Known): Block[] {
  const base = `#/space/${space.id}`;
  return [
    ...coming
      .filter((session) => session.status === "confirmed")
      .map((session) => ({
        key: session.id,
        from: new Date(session.starts_at),
        to: new Date(session.ends_at),
        label: session.skill.name,
        who: other(session),
        teach: session.i_teach,
        asked: false,
        href: `${base}/sessions/${session.id}`,
      })),
    ...requests
      .filter((request) => request.status === "pending")
      .map((request) => ({
        key: request.id,
        from: new Date(request.starts_at),
        to: new Date(request.ends_at),
        label: request.skill.name,
        who:
          request.sender.id === space.my_membership_id
            ? request.recipient.display_name
            : request.sender.display_name,
        teach: request.teacher_id === space.my_membership_id,
        asked: true,
        href: `${base}/requests`,
      })),
  ].sort((a, b) => a.from.getTime() - b.from.getTime());
}

const hourOf = (moment: Date) => moment.getHours() + moment.getMinutes() / 60;
const clockHour = (clock: string) => {
  const [hour = 0, minute = 0] = clock.split(":").map(Number);
  return hour + minute / 60;
};

function WeekAhead({ space, known }: { space: Space; known: Known }) {
  const days = Array.from({ length: 7 }, (_, n) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + n);
    return day;
  });
  const end = new Date(days[6] as Date);
  end.setDate(end.getDate() + 1);
  const planned = blocks(space, known).filter((block) => block.from < end);
  // Free time is drawn only when this browser uses the same clock as the saved week.
  const free: Slot[] = sameClock(known.week.time_zone) ? known.week.slots : [];
  if (!planned.length && !free.length)
    return (
      <section>
        <h2>The next seven days</h2>
        <Empty title="Nothing is planned, and no free time is marked.">
          <a href={`#/space/${space.id}/profile`}>Mark your free time</a>
        </Empty>
      </section>
    );
  const first = Math.floor(
    Math.min(18, ...planned.map((b) => hourOf(b.from)), ...free.map((s) => clockHour(s.start))),
  );
  const last = Math.ceil(
    Math.max(
      first + 6,
      ...planned.map((b) => (b.to.getDate() === b.from.getDate() ? hourOf(b.to) : 24)),
      ...free.map((s) => clockHour(s.end)),
    ),
  );
  const top = (hour: number) => `${((hour - first) / (last - first)) * 100}%`;
  const tall = (from: number, to: number) => `${((to - from) / (last - first)) * 100}%`;
  const same = (block: Block, day: Date) => block.from.toDateString() === day.toDateString();
  const step = last - first > 12 ? 4 : 2;
  const marks = [];
  for (let hour = first; hour < last; hour += step) marks.push(hour);
  return (
    <section>
      <h2>The next seven days</h2>
      <p className="key">
        <span className="key-free" /> Free <span className="key-teach" /> You teach{" "}
        <span className="key-learn" /> You learn <span className="key-asked" /> Not agreed yet
      </p>
      <div className="week-ahead">
        <div className="hours" aria-hidden="true">
          {marks.map((hour) => (
            <span key={hour} style={{ top: top(hour) }}>
              {String(hour).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {days.map((day) => (
          <div key={day.getTime()} className="day">
            <h3>{day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}</h3>
            <div className="day-column">
              {free
                .filter((slot) => slot.weekday === (day.getDay() + 6) % 7)
                .map((slot) => (
                  <i
                    key={slot.start}
                    className="free"
                    style={{
                      top: top(clockHour(slot.start)),
                      height: tall(clockHour(slot.start), clockHour(slot.end)),
                    }}
                  />
                ))}
              {planned
                .filter((block) => same(block, day))
                .map((block) => (
                  <a
                    key={block.key}
                    href={block.href}
                    className={`block ${block.teach ? "teach" : "learn"}${block.asked ? " asked" : ""}`}
                    style={{
                      top: top(hourOf(block.from)),
                      minHeight: tall(
                        hourOf(block.from),
                        block.to.getDate() === block.from.getDate() ? hourOf(block.to) : 24,
                      ),
                    }}
                  >
                    <b>{block.label}</b>
                    <span>{block.who}</span>
                    <span className="unseen">
                      , you {block.teach ? "teach" : "learn"}
                      {block.asked && ", not agreed yet"}
                    </span>
                  </a>
                ))}
            </div>
          </div>
        ))}
      </div>
      <ul className="week-list">
        {planned.length ? (
          planned.map((block) => (
            <li key={block.key}>
              <a
                href={block.href}
                className={`block ${block.teach ? "teach" : "learn"}${block.asked ? " asked" : ""}`}
              >
                <b>
                  {block.teach ? "Teach" : "Learn"} {block.label}
                </b>
                <span>
                  {block.who}, <When from={block.from.toISOString()} to={block.to.toISOString()} />
                  {block.asked && ". Not agreed yet"}
                </span>
              </a>
            </li>
          ))
        ) : (
          <li className="soft">No sessions in the next seven days.</li>
        )}
      </ul>
    </section>
  );
}

// --- Who could teach you --------------------------------------------------------------

function Teachers({ space, found }: { space: Space; found: Suggestions }) {
  const base = `#/space/${space.id}`;
  const { items, gaps, time_zone } = found;
  return (
    <aside className="teachers">
      <h2>Who could teach you</h2>
      {items.length ? (
        <>
          <ul>
            {items.map((item) => {
              const start = nextShared(item.reasons, time_zone);
              const back = item.reasons.find((reason) => reason.code === "can_swap");
              return (
                <li key={item.person.id}>
                  <PersonSwatch person={item.person} size={44} />
                  <div>
                    <a href={`${base}/people/${item.person.id}`}>{item.person.display_name}</a>
                    <p>
                      <Offer>{item.taught.name}</Offer>
                      {back && (
                        <>
                          {" "}
                          for <Want>{back.skills.map((skill) => skill.name).join(", ")}</Want>
                        </>
                      )}
                    </p>
                    <p className="soft small-text">
                      {start ? (
                        <>
                          Both free <When from={start.toISOString()} />
                        </>
                      ) : (
                        "No shared free time is known"
                      )}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          <a className="btn quiet" href={`${base}/find`}>
            See everyone, and why
          </a>
        </>
      ) : (
        <Empty
          title={
            gaps.length
              ? `Nobody can be suggested for ${gaps.map((gap) => gap.skill.name).join(", ")} yet.`
              : "Suggestions appear when you add a skill you want to learn."
          }
        >
          <a href={gaps.length ? `${base}/find` : `${base}/profile`}>
            {gaps.length ? "See why" : "Add a skill"}
          </a>
        </Empty>
      )}
    </aside>
  );
}
