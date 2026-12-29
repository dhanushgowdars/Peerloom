import { useState } from "react";
import { asRefusal, LEVELS, say } from "../../src/old/ui";
import { Icon } from "../../src/ui/icon";
import { post } from "../../src/lib/api";
import type { Request } from "../../src/types";
import { facts, first, others, useBoard } from "../data";
import { Portrait } from "../portraits";
import { addDays, clock, dayName, read, sameDay } from "../time";
import { Exchange, sharedText } from "./parts";

const span = (from: string, to: string, zone: string) =>
  `${clock(read(from, zone).minutes)} to ${clock(read(to, zone).minutes)}`;

function dayWord(at: string, zone: string) {
  const day = read(at, zone);
  const today = read(new Date(), zone);
  if (sameDay(day, today)) return "Today";
  if (sameDay(day, addDays(today, 1))) return "Tomorrow";
  return dayName(day);
}

function Answer({ request }: { request: Request }) {
  const { board, reload } = useBoard();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const name = first(request.sender.display_name);
  const answer = async (what: "accept" | "decline") => {
    setBusy(true);
    setProblem("");
    try {
      await post(`/spaces/${board.space.id}/requests/${request.id}/${what}`);
      say(what === "accept" ? "Agreed. The session is booked." : `You said no to ${name}.`);
      await reload();
    } catch (error) {
      setProblem(asRefusal(error).message);
    }
    setBusy(false);
  };
  return (
    <section className="ask" aria-label={`Request from ${request.sender.display_name}`}>
      <Portrait
        name={request.sender.display_name}
        set="people"
        sample={board.space.is_sample}
        className="ask-face"
      />
      <h2>
        {name} would like you to teach {request.skill.name}
      </h2>
      {request.message && <blockquote>{request.message}</blockquote>}
      <p className="ask-when">
        {dayWord(request.starts_at, board.zone)},{" "}
        {span(request.starts_at, request.ends_at, board.zone)}
      </p>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="buttons">
        <button type="button" className="go" disabled={busy} onClick={() => void answer("accept")}>
          Accept
        </button>
        <button
          type="button"
          className="go soft"
          disabled={busy}
          onClick={() => void answer("decline")}
        >
          Decline
        </button>
      </div>
    </section>
  );
}

export function Home() {
  const { board } = useBoard();
  const { zone, user, space } = board;
  const me = space.my_membership_id;
  const sample = space.is_sample;
  const next = board.upcoming[0];
  const asks = board.requests.filter((r) => r.status === "pending" && r.recipient.id === me);
  const found = board.suggestions.items.map(facts);
  const [lead, ...rest] = found;
  const today = read(new Date(), zone);
  const part = today.minutes < 720 ? "morning" : today.minutes < 1080 ? "afternoon" : "evening";
  const [nextOther] = next ? others(next, me) : [];

  return (
    <>
      <header className="hello">
        <h1>
          Good {part}, {user.display_name}
        </h1>
        <p>{dayName(today)}</p>
      </header>

      <div className="today">
        {next && nextOther ? (
          <section className="next" aria-label="Your next session">
            <div>
              <p className="next-when">
                {dayWord(next.starts_at, zone)}
                <b>{span(next.starts_at, next.ends_at, zone)}</b>
              </p>
              <h2>
                {next.i_teach ? "Teach" : "Learn"} {next.skill.name} {next.i_teach ? "to" : "with"}{" "}
                {first(nextOther.display_name)}
              </h2>
              {next.agenda && <p className="next-agenda">{next.agenda}</p>}
              {next.notes && <p className="next-note">{next.notes}</p>}
            </div>
            <div className="next-faces">
              <Portrait name={nextOther.display_name} set="people" sample={sample} />
              <Portrait name={user.display_name} set="people" sample={sample} />
            </div>
          </section>
        ) : (
          <section className="next empty">
            <div>
              <h2>Nothing is planned yet</h2>
              <p className="next-agenda">Choose someone who can help, and suggest a time.</p>
              <a className="go butter" href="#/a/find">
                Find people
              </a>
            </div>
          </section>
        )}
        {asks[0] && <Answer key={asks[0].id} request={asks[0]} />}
      </div>

      {board.upcoming.length > 1 && (
        <ul className="after" aria-label="Later sessions">
          {board.upcoming.slice(1, 4).map((session) => {
            const [other] = others(session, me);
            return (
              <li key={session.id}>
                {other && (
                  <Portrait
                    name={other.display_name}
                    set="people"
                    sample={sample}
                    className="face-48"
                  />
                )}
                <span>
                  <b>
                    {session.skill.name}
                    {other && ` with ${first(other.display_name)}`}
                  </b>
                  {session.i_teach ? "You teach" : "You learn"}
                </span>
                <time dateTime={session.starts_at}>
                  {dayWord(session.starts_at, zone)},{" "}
                  {span(session.starts_at, session.ends_at, zone)}
                </time>
              </li>
            );
          })}
        </ul>
      )}

      {lead && (
        <section className="helpers" aria-labelledby="helpers">
          <header>
            <h2 id="helpers">People who can help you</h2>
            <a href="#/a/find">See everyone and why</a>
          </header>
          <div className="helpers-row">
            <a className="lead" href={`#/a/find?${lead.id}`}>
              <Exchange
                one={user.display_name}
                other={lead.name}
                learns={lead.who.taught.name}
                gives={lead.swaps[0]?.name}
                sample={sample}
              />
              <span className="lead-words">
                <b>
                  {first(lead.name)} can teach you {lead.who.taught.name}
                </b>
                {lead.times.length > 0 && <>You are both free {sharedText(lead.times)}</>}
              </span>
            </a>
            {rest.slice(0, 4).map((one) => (
              <a key={one.id} className="helper" href={`#/a/find?${one.id}`}>
                <Portrait name={one.name} set="people" sample={sample} />
                <b>{first(one.name)}</b>
                <span>Teaches {one.who.taught.name}</span>
                <span className="helper-more">
                  {one.times.length > 0
                    ? "Free when you are"
                    : one.swaps.length > 0
                      ? `Wants ${one.swaps[0]!.name}`
                      : one.goals.length > 0
                        ? "Fits your goal"
                        : ""}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="path" aria-labelledby="path">
        <h2 id="path">{board.goals[0]?.text ?? "What you are learning"}</h2>
        <ul>
          {board.skills
            .filter((held) => held.direction === "learn")
            .map((held) => (
              <li key={held.id}>
                <b>{held.skill.name}</b>
                <ol>
                  {LEVELS.map((name, level) => (
                    <li
                      key={name}
                      className={
                        level === held.level
                          ? "now"
                          : level === held.target_level
                            ? "aim"
                            : level < held.level
                              ? "done"
                              : level < (held.target_level ?? 0)
                                ? "way"
                                : ""
                      }
                    >
                      {name}
                      {level === held.level && <small>You are here</small>}
                      {level === held.target_level && (
                        <small>
                          <Icon name="goal" size={16} /> Your aim
                        </small>
                      )}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
        </ul>
      </section>
    </>
  );
}
