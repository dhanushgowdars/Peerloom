import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useState } from "react";
import { post } from "../../src/lib/api";
import { Icon } from "../../src/ui/icon";
import { asRefusal, zoneName } from "../../src/old/ui";
import { facts, first, useBoard } from "../data";
import { Portrait } from "../portraits";
import {
  addDays,
  clock,
  type Day,
  dayName,
  moment,
  read,
  sameDay,
  toMinutes,
  weekdayOf,
} from "../time";
import { type Block, monday, Week } from "./week";

type Choice = { day: Day; from: number };

export function Schedule() {
  const { board, reload } = useBoard();
  const { zone, space } = board;
  const people = board.suggestions.items.map(facts);
  const [id, setId] = useState(location.hash.split("?")[1] ?? people[0]?.id);
  const who = people.find((one) => one.id === id) ?? people[0];
  const today = read(new Date(), zone);
  const soon = (day: Day, from: number) => moment(day, from, zone).getTime() > Date.now();
  const firstShared = (): Choice | undefined => {
    for (let i = 0; i < 14; i++) {
      const day = addDays(today, i);
      const slot = who?.times.find((t) => t.weekday === weekdayOf(day));
      if (slot && i > 0) return { day, from: toMinutes(slot.start) };
    }
  };
  const [choice, setChoice] = useState<Choice | undefined>(firstShared);
  const [start, setStart] = useState(() => monday(choice?.day ?? today));
  const [length, setLength] = useState(60);
  const [swap, setSwap] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  if (!who) return null;

  const name = first(who.name);
  const back = who.swaps[0];
  const both = swap && back;
  const whole = both ? length * 2 : length;
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const blocks: Block[] = [];
  for (const day of days) {
    const weekday = weekdayOf(day);
    for (const slot of board.week.slots.filter((s) => s.weekday === weekday)) {
      const from = toMinutes(slot.start);
      const to = toMinutes(slot.end);
      blocks.push({ key: `free${weekday}${from}`, day, from, to, className: "free" });
      const shared = who.times.filter((t) => t.weekday === weekday);
      for (const t of shared)
        blocks.push({
          key: `both${t.start}`,
          day,
          from: toMinutes(t.start),
          to: toMinutes(t.end),
          className: "shared",
        });
      for (let at = from; at + whole <= to; at += 30) {
        const inShared = shared.some(
          (t) => at >= toMinutes(t.start) && at + whole <= toMinutes(t.end),
        );
        if (!soon(day, at)) continue;
        blocks.push({
          key: `pick${weekday}${at}`,
          day,
          from: at,
          to: at + 30,
          className: inShared ? "pick pick-both" : "pick",
          label: `${dayName(day)}, ${clock(at)}${inShared ? ", both free" : ", only you are known to be free"}`,
          pressed: !!choice && sameDay(choice.day, day) && choice.from === at,
          onPick: () => setChoice({ day, from: at }),
          content: <span>{clock(at)}</span>,
        });
      }
    }
  }
  if (choice) {
    blocks.push({
      key: "learn",
      day: choice.day,
      from: choice.from,
      to: choice.from + length,
      className: "chosen-hour",
      content: (
        <>
          <b>{who.who.taught.name}</b>
          <span>{clock(choice.from)}</span>
        </>
      ),
    });
    if (both)
      blocks.push({
        key: "teach",
        day: choice.day,
        from: choice.from + length,
        to: choice.from + whole,
        className: "chosen-hour teach",
        content: (
          <>
            <b>{back.name}</b>
            <span>{clock(choice.from + length)}</span>
          </>
        ),
      });
  }
  const slots = [...board.week.slots, ...who.times].map((s) => [
    toMinutes(s.start),
    toMinutes(s.end),
  ]);
  const opens = Math.min(16 * 60, ...slots.map((s) => s[0]!)) - 60;
  const shuts = Math.max(21 * 60, ...slots.map((s) => s[1]!)) + 60;

  const send = async () => {
    if (!choice) return;
    setBusy(true);
    setProblem("");
    const at = (minutes: number) => moment(choice.day, minutes, zone).toISOString();
    const learn = { skill_id: who.who.taught.id, starts_at: at(choice.from), minutes: length };
    try {
      if (both)
        await post(`/spaces/${space.id}/swaps`, {
          to: who.id,
          learn,
          teach: { skill_id: back.id, starts_at: at(choice.from + length), minutes: length },
          message: message || null,
        });
      else
        await post(`/spaces/${space.id}/requests`, {
          to: who.id,
          ...learn,
          message: message || null,
        });
      setSent(true);
    } catch (error) {
      setProblem(asRefusal(error).message);
    }
    setBusy(false);
  };

  return (
    <div className="plan">
      <div>
        <header className="head">
          <h1>When can you and {name} meet?</h1>
          <div className="head-side">
            <button
              type="button"
              className="step"
              aria-label="Week before"
              disabled={sameDay(start, monday(today))}
              onClick={() => setStart(addDays(start, -7))}
            >
              <Icon name="back" />
            </button>
            <span className="step-word">
              {dayName(start, { day: "numeric", month: "short" })} to{" "}
              {dayName(days[6]!, { day: "numeric", month: "short" })}
            </span>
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
        <p className="legend">
          <span className="is-free">You are free</span>
          <span className="is-both">Both free</span>
          <span>{zoneName(zone)} time</span>
        </p>
      </div>
      <aside className="form" aria-label="Your request">
        {sent ? (
          <div className="sent" role="status">
            <Portrait name={who.name} set="line" sample={space.is_sample} />
            <h2>
              {name} has your {both ? "swap" : "request"}
            </h2>
            <p>Nothing is booked until {name} says yes. It shows as waiting in your week.</p>
            <a className="go" href="#/b/home" onClick={() => void reload()}>
              Back to my week
            </a>
          </div>
        ) : (
          <>
            <label className="with">
              <Portrait name={who.name} set="line" sample={space.is_sample} className="face-52" />
              <span>
                With
                <select
                  value={who.id}
                  onChange={(event) => {
                    setId(event.target.value);
                    setChoice(undefined);
                    setSwap(false);
                  }}
                >
                  {people.map((one) => (
                    <option key={one.id} value={one.id}>
                      {one.name}, {one.who.taught.name}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            {back && (
              <ToggleGroup.Root
                type="single"
                className="days fill"
                value={swap ? "swap" : "learn"}
                onValueChange={(next) => next && setSwap(next === "swap")}
                aria-label="Kind of session"
              >
                <ToggleGroup.Item value="learn">Learn {who.who.taught.name}</ToggleGroup.Item>
                <ToggleGroup.Item value="swap">Swap for {back.name}</ToggleGroup.Item>
              </ToggleGroup.Root>
            )}
            <ToggleGroup.Root
              type="single"
              className="days fill"
              value={String(length)}
              onValueChange={(next) => next && setLength(Number(next))}
              aria-label={both ? "Length of each half" : "Length"}
            >
              {[30, 45, 60].map((minutes) => (
                <ToggleGroup.Item key={minutes} value={String(minutes)}>
                  {minutes} min
                </ToggleGroup.Item>
              ))}
            </ToggleGroup.Root>
            {choice && (
              <div className="starts" role="group" aria-label="Start">
                {blocks
                  .filter((block) => block.onPick && sameDay(block.day, choice.day))
                  .map((block) => (
                    <button
                      key={block.key}
                      type="button"
                      className={block.className.includes("pick-both") ? "is-both" : undefined}
                      aria-label={block.label}
                      aria-pressed={block.pressed}
                      onClick={block.onPick}
                    >
                      {clock(block.from)}
                    </button>
                  ))}
              </div>
            )}
            <div className="sum">
              {choice ? (
                <>
                  <h2>{dayName(choice.day)}</h2>
                  <p className="sum-learn">
                    <b>
                      {clock(choice.from)} to {clock(choice.from + length)}
                    </b>
                    {name} teaches you {who.who.taught.name}
                  </p>
                  {both && (
                    <p className="sum-teach">
                      <b>
                        {clock(choice.from + length)} to {clock(choice.from + whole)}
                      </b>
                      You teach {name} {back.name}
                    </p>
                  )}
                </>
              ) : (
                <p>
                  Choose a start in the week.{" "}
                  {!who.times.length && `No shared free time is known with ${name}.`}
                </p>
              )}
            </div>
            <label className="say">
              Message to {name}, optional
              <textarea
                rows={2}
                maxLength={280}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
              />
            </label>
            {problem && (
              <p className="problem" role="alert">
                {problem}
              </p>
            )}
            <button
              type="button"
              className="go"
              disabled={busy || !choice}
              onClick={() => void send()}
            >
              {both ? "Propose this swap" : `Ask ${name}`}
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
