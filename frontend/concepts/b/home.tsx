import { useState } from "react";
import { post } from "../../src/lib/api";
import { Icon } from "../../src/ui/icon";
import { asRefusal, say, zoneName } from "../../src/old/ui";
import type { Request } from "../../src/types";
import { facts, first, others, useBoard } from "../data";
import { Portrait } from "../portraits";
import {
  addDays,
  clock,
  type Day,
  dayKey,
  dayName,
  read,
  sameDay,
  toMinutes,
  weekdayOf,
} from "../time";
import { type Block, monday, Week } from "./week";

function Ask({ request }: { request: Request }) {
  const { board, reload } = useBoard();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const at = read(request.starts_at, board.zone);
  const name = first(request.sender.display_name);
  const teach = request.teacher_id === board.space.my_membership_id;
  const answer = async (what: "accept" | "decline") => {
    setBusy(true);
    setProblem("");
    try {
      await post(`/spaces/${board.space.id}/requests/${request.id}/${what}`);
      say(what === "accept" ? "Agreed. It is in your week." : `You said no to ${name}.`);
      await reload();
    } catch (error) {
      setProblem(asRefusal(error).message);
    }
    setBusy(false);
  };
  return (
    <li className="ask">
      <Portrait
        name={request.sender.display_name}
        set="line"
        sample={board.space.is_sample}
        className="face-44"
      />
      <div>
        <h3>
          {name} asks you to {teach ? "teach" : "learn"} {request.skill.name}
        </h3>
        <p className="ask-when">
          {dayName(at, { weekday: "long", day: "numeric", month: "short" })}, {clock(at.minutes)} to{" "}
          {clock(read(request.ends_at, board.zone).minutes)}
        </p>
        {request.message && <p className="ask-says">{request.message}</p>}
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="buttons">
          <button
            type="button"
            className="go"
            disabled={busy}
            onClick={() => void answer("accept")}
          >
            Accept
          </button>
          <button
            type="button"
            className="go quiet"
            disabled={busy}
            onClick={() => void answer("decline")}
          >
            Decline
          </button>
        </div>
      </div>
    </li>
  );
}

export function Home() {
  const { board } = useBoard();
  const { zone, space } = board;
  const me = space.my_membership_id;
  const today = read(new Date(), zone);
  const [start, setStart] = useState<Day>(monday(today));
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const pending = board.requests.filter((one) => one.status === "pending");
  const asks = pending.filter((one) => one.recipient.id === me);

  const blocks: Block[] = [];
  for (const day of days)
    for (const slot of board.week.slots.filter((s) => s.weekday === weekdayOf(day)))
      blocks.push({
        key: `free${day.date}${slot.start}`,
        day,
        from: toMinutes(slot.start),
        to: toMinutes(slot.end),
        className: "free",
      });
  const planned = [
    ...board.past.filter((one) => one.status === "completed" || one.status === "confirmed"),
    ...board.upcoming.filter((one) => one.status === "confirmed"),
  ];
  for (const session of planned) {
    const from = read(session.starts_at, zone);
    const [other] = others(session, me);
    blocks.push({
      key: session.id,
      day: from,
      from: from.minutes,
      to: from.minutes + (Date.parse(session.ends_at) - Date.parse(session.starts_at)) / 60_000,
      className: session.i_teach ? "session teach" : "session",
      content: (
        <>
          {other && <Portrait name={other.display_name} set="line" sample={space.is_sample} />}
          <b>{session.skill.name}</b>
          <span>
            {clock(from.minutes)}
            {other && `, ${first(other.display_name)}`}
          </span>
        </>
      ),
    });
  }
  for (const one of pending) {
    const from = read(one.starts_at, zone);
    const other = one.sender.id === me ? one.recipient : one.sender;
    blocks.push({
      key: one.id,
      day: from,
      from: from.minutes,
      to: from.minutes + (Date.parse(one.ends_at) - Date.parse(one.starts_at)) / 60_000,
      className: "maybe",
      content: (
        <>
          <b>{one.skill.name}?</b>
          <span>
            {clock(from.minutes)}, {first(other.display_name)}
          </span>
        </>
      ),
    });
  }
  const used = blocks.filter((block) => days.some((day) => sameDay(day, block.day)));
  const opens = Math.floor(Math.min(9 * 60, ...used.map((b) => b.from)) / 60) * 60;
  const shuts = Math.ceil(Math.max(21 * 60, ...used.map((b) => b.to)) / 60) * 60;
  const agenda = used
    .filter((block) => block.className !== "free")
    .sort((a, b) => dayKey(a.day) - dayKey(b.day) || a.from - b.from);
  const end = days[6]!;
  const helpers = board.suggestions.items.map(facts).filter((one) => one.times.length > 0);
  const next = board.upcoming[0];
  const nextAt = next && read(next.starts_at, zone);
  const nextOther = next && others(next, me)[0];

  return (
    <div className="home">
      <div className="home-week">
        <header className="head">
          <h1>
            {start.date} {start.month !== end.month && dayName(start, { month: "long" })} to{" "}
            {dayName(end, { day: "numeric", month: "long" })}
          </h1>
          <div className="head-side">
            <button
              type="button"
              className="step"
              aria-label="Week before"
              onClick={() => setStart(addDays(start, -7))}
            >
              <Icon name="back" />
            </button>
            <button type="button" className="step wide" onClick={() => setStart(monday(today))}>
              This week
            </button>
            <button
              type="button"
              className="step turn"
              aria-label="Week after"
              onClick={() => setStart(addDays(start, 7))}
            >
              <Icon name="back" />
            </button>
          </div>
        </header>
        <Week start={start} zone={zone} opens={opens} shuts={shuts} blocks={blocks} />
        <ol className="agenda">
          {agenda.map((block) => (
            <li key={block.key}>
              <time>{dayName(block.day, { weekday: "short", day: "numeric" })}</time>
              <div className={`block ${block.className}`}>{block.content}</div>
            </li>
          ))}
          {agenda.length === 0 && <li>Nothing is planned this week.</li>}
        </ol>
        <p className="legend">
          <span className="is-free">Your free time</span>
          <span className="is-session">You learn</span>
          <span className="is-mine">You teach</span>
          <span className="is-maybe">Waiting for an answer</span>
          <span>{zoneName(zone)} time</span>
        </p>
      </div>
      <aside className="side" aria-label="What needs you">
        {next && nextAt && nextOther && (
          <section className="up-next">
            <h2>Next</h2>
            <div>
              <Portrait name={nextOther.display_name} set="line" sample={space.is_sample} />
              <p>
                <b>
                  {next.skill.name} with {first(nextOther.display_name)}
                </b>
                {dayName(nextAt, { weekday: "long" })}, {clock(nextAt.minutes)}
              </p>
            </div>
            {next.agenda && <p>{next.agenda}</p>}
            {next.notes && <p className="soft">{next.notes}</p>}
          </section>
        )}
        <section>
          <h2>Needs your answer</h2>
          {asks.length ? (
            <ul>
              {asks.map((request) => (
                <Ask key={request.id} request={request} />
              ))}
            </ul>
          ) : (
            <p className="soft">Nobody is waiting for you.</p>
          )}
        </section>
        {helpers.length > 0 && (
          <section>
            <h2>Free when you are</h2>
            <ul className="free-with">
              {helpers.map((one) => (
                <li key={one.id}>
                  <a href={`#/b/schedule?${one.id}`}>
                    <Portrait
                      name={one.name}
                      set="line"
                      sample={space.is_sample}
                      className="face-44"
                    />
                    <span>
                      <b>{first(one.name)}</b>
                      Teaches {one.who.taught.name}
                    </span>
                    <span className="free-days">
                      {one.times
                        .map((t) =>
                          dayName(addDays({ year: 2024, month: 1, date: 1 }, t.weekday), {
                            weekday: "short",
                          }),
                        )
                        .join(", ")}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  );
}
