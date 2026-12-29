import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useMemo, useState } from "react";
import { DayPicker } from "react-day-picker";
import { post } from "../../src/lib/api";
import { Icon } from "../../src/ui/icon";
import { asRefusal, zoneName } from "../../src/old/ui";
import { facts, first, useBoard } from "../data";
import { Portrait } from "../portraits";
import {
  addDays,
  clock,
  type Day,
  dayKey,
  dayName,
  moment,
  read,
  toMinutes,
  weekdayOf,
} from "../time";

const ofDate = (date: Date): Day => ({
  year: date.getFullYear(),
  month: date.getMonth() + 1,
  date: date.getDate(),
});
const toDate = (day: Day) => new Date(day.year, day.month - 1, day.date);

export function Schedule() {
  const { board, reload } = useBoard();
  const { zone, space } = board;
  const people = board.suggestions.items.map(facts);
  const asked = location.hash.split("?")[1];
  const who = people.find((one) => one.id === asked) ?? people[0];
  const today = read(new Date(), zone);
  const next = useMemo(() => {
    for (let i = 1; i < 8; i++) {
      const day = addDays(today, i);
      if (who?.times.some((t) => t.weekday === weekdayOf(day))) return day;
    }
    return addDays(today, 1);
  }, [who?.id]);
  const [day, setDay] = useState<Day>(next);
  const [length, setLength] = useState(60);
  const [swap, setSwap] = useState(false);
  const [start, setStart] = useState<number>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  if (!who) return null;

  const name = first(who.name);
  const back = who.swaps[0];
  const shared = who.times.filter((t) => t.weekday === weekdayOf(day));
  const whole = swap ? length * 2 : length;
  const starts: number[] = [];
  for (const range of shared.length ? shared : [{ start: "08:00", end: "22:00" }]) {
    const step = shared.length ? 30 : 60;
    for (let m = toMinutes(range.start); m + whole <= toMinutes(range.end); m += step)
      if (moment(day, m, zone).getTime() > Date.now()) starts.push(m);
  }
  const chosen = start !== undefined && starts.includes(start) ? start : starts[0];

  const send = async () => {
    if (chosen === undefined) return;
    setBusy(true);
    setProblem("");
    const at = (minutes: number) => moment(day, minutes, zone).toISOString();
    try {
      if (swap && back)
        await post(`/spaces/${space.id}/swaps`, {
          to: who.id,
          learn: { skill_id: who.who.taught.id, starts_at: at(chosen), minutes: length },
          teach: { skill_id: back.id, starts_at: at(chosen + length), minutes: length },
          message: message || null,
        });
      else
        await post(`/spaces/${space.id}/requests`, {
          to: who.id,
          skill_id: who.who.taught.id,
          starts_at: at(chosen),
          minutes: length,
          message: message || null,
        });
      setSent(true);
      scrollTo(0, 0);
    } catch (error) {
      setProblem(asRefusal(error).message);
    }
    setBusy(false);
  };

  const when =
    chosen !== undefined && `${dayName(day)}, ${clock(chosen)} to ${clock(chosen + whole)}`;
  if (sent)
    return (
      <section className={`sent ground-tint-${people.indexOf(who) % 4}`} role="status">
        <Portrait name={who.name} set="people" sample={space.is_sample} />
        <div>
          <h1>
            {name} has your {swap ? "swap" : "request"}
          </h1>
          <p>
            {when}. Nothing is booked until {name} says yes.
          </p>
          <div className="buttons">
            <a className="go ink" href="#/a/home" onClick={() => void reload()}>
              Back to home
            </a>
            <a className="go clear" href="#/a/find" onClick={() => void reload()}>
              Find someone else
            </a>
          </div>
        </div>
      </section>
    );

  return (
    <div className="book">
      <section className="book-who">
        <Portrait name={who.name} set="people" sample={space.is_sample} />
        <div>
          <h1>
            Learn {who.who.taught.name} with {name}
          </h1>
          <p>
            {who.times.length
              ? `The marked days are when you and ${name} are both free.`
              : `No shared free time is known, so suggest a time that suits you. ${name} can suggest another.`}
          </p>
        </div>
        {back && (
          <ToggleGroup.Root
            className="kinds"
            type="single"
            value={swap ? "swap" : "learn"}
            onValueChange={(next) => next && setSwap(next === "swap")}
            aria-label="Kind of session"
          >
            <ToggleGroup.Item value="learn">
              <b>Learn only</b>
              {name} teaches you {who.who.taught.name}
            </ToggleGroup.Item>
            <ToggleGroup.Item value="swap">
              <b>Swap</b>
              Then you teach {name} {back.name}
            </ToggleGroup.Item>
          </ToggleGroup.Root>
        )}
      </section>

      <section className="book-day" aria-label="Choose a day">
        <DayPicker
          mode="single"
          required
          weekStartsOn={1}
          showOutsideDays
          startMonth={toDate(today)}
          today={toDate(today)}
          selected={toDate(day)}
          // Near the end of a month, the next one shows this week and more days that can be chosen.
          defaultMonth={toDate(today.date > 21 ? addDays(today, 14) : day)}
          onSelect={(date) => {
            setDay(ofDate(date));
            setStart(undefined);
          }}
          disabled={{ before: toDate(today) }}
          labels={{
            labelDayButton: (date, modifiers) =>
              [
                dayName(ofDate(date), { day: "numeric", month: "long", weekday: "long" })
                  .split(" ")
                  .slice(1)
                  .concat(dayName(ofDate(date), { weekday: "long" }))
                  .join(" "),
                modifiers.shared && "both free",
                modifiers.today && "today",
                modifiers.selected && "chosen",
              ]
                .filter(Boolean)
                .join(", "),
          }}
          modifiers={{
            shared: (date) =>
              dayKey(ofDate(date)) >= dayKey(today) &&
              who.times.some((t) => t.weekday === weekdayOf(ofDate(date))),
          }}
          modifiersClassNames={{ shared: "is-shared" }}
        />
        <p className="book-zone">Times in {zoneName(zone)}</p>
      </section>

      <section className="book-time" aria-label="Choose a time">
        <h2>{dayName(day, { weekday: "long", day: "numeric", month: "short" })}</h2>
        <p>
          {shared.length
            ? `Both free ${shared.map((t) => `${t.start} to ${t.end}`).join(", ")}`
            : "Not known to be free"}
        </p>
        <ToggleGroup.Root
          className="switch"
          type="single"
          value={String(length)}
          onValueChange={(next) => next && setLength(Number(next))}
          aria-label="Length"
        >
          {[30, 45, 60].map((minutes) => (
            <ToggleGroup.Item key={minutes} value={String(minutes)}>
              {minutes} min{swap && " each"}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <div className="starts">
          {starts.map((minutes) => (
            <button
              key={minutes}
              type="button"
              aria-pressed={minutes === chosen}
              onClick={() => setStart(minutes)}
            >
              {clock(minutes)}
            </button>
          ))}
          {starts.length === 0 && (
            <p>That is too long for this evening. Choose a shorter length.</p>
          )}
        </div>
      </section>

      <section className="book-send">
        <label>
          Message to {name} <small>optional</small>
          <textarea
            rows={2}
            maxLength={280}
            value={message}
            placeholder="What would you like to work on?"
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <div className="book-sum">
          <p>
            {when ? (
              <>
                <b>{when}</b>
                {swap && back
                  ? `${who.who.taught.name} first, then ${back.name}`
                  : `${who.who.taught.name} with ${name}`}
              </>
            ) : (
              "Choose a time to continue"
            )}
          </p>
          <button
            type="button"
            className="go"
            disabled={busy || chosen === undefined}
            onClick={() => void send()}
          >
            <Icon name={swap ? "swap" : "calendar"} />
            {swap ? "Propose this swap" : `Ask ${name}`}
          </button>
        </div>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
      </section>
    </div>
  );
}
