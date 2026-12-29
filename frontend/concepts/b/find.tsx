import * as Dialog from "@radix-ui/react-dialog";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useRef, useState } from "react";
import { Icon } from "../../src/ui/icon";
import { count, DAYS, LEVELS } from "../../src/old/ui";
import { type Facts, facts, first, useBoard } from "../data";
import { Portrait } from "../portraits";
import { toMinutes } from "../time";

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"];
const shortDays = (of: Facts) => of.times.map((t) => DAYS[t.weekday]!.slice(0, 3)).join(", ");

/** Seven days, with the hours that both people have free drawn to scale from 08:00 to 22:00. */
function Days({ of, big }: { of: Facts; big?: boolean }) {
  return (
    <span className={big ? "seven big" : "seven"} aria-hidden="true">
      {LETTERS.map((letter, day) => {
        const slots = of.times.filter((t) => t.weekday === day);
        return (
          <span key={day} className={slots.length ? "on" : undefined}>
            <span>
              {slots.map((slot) => {
                const from = (toMinutes(slot.start) - 480) / 8.4;
                return (
                  <i
                    key={slot.start}
                    style={{
                      top: `${from}%`,
                      height: `${(toMinutes(slot.end) - toMinutes(slot.start)) / 8.4}%`,
                    }}
                  />
                );
              })}
            </span>
            {letter}
          </span>
        );
      })}
    </span>
  );
}

/** Where I say I am, and where this person says they are. */
function Ladder({ mine, theirs }: { mine: number; theirs: number }) {
  return (
    <span className="ladder" aria-hidden="true">
      {LEVELS.map((name, level) => (
        <i
          key={name}
          className={
            level === mine
              ? "mine"
              : level === theirs
                ? "theirs"
                : level > mine && level < theirs
                  ? "between"
                  : undefined
          }
        />
      ))}
    </span>
  );
}

function Inspector({ who, level }: { who: Facts; level: number }) {
  const { board } = useBoard();
  const theirs = who.levels === null ? null : level + who.levels;
  const name = first(who.name);
  return (
    <div className="inspect">
      <header>
        <Portrait name={who.name} set="line" sample={board.space.is_sample} />
        <div>
          <h2>{who.name}</h2>
          <p>
            Can teach you {who.who.taught.name}
            {who.who.related && `, which is related to ${who.who.wanted.name}`}
          </p>
        </div>
      </header>
      {theirs !== null && (
        <section>
          <h3>{count(who.levels!, "level")} ahead, by their own account</h3>
          <ol className="steps">
            {LEVELS.map((word, at) => (
              <li key={word} className={at === level ? "mine" : at === theirs ? "theirs" : ""}>
                {word}
                {at === level && <b>You</b>}
                {at === theirs && <b>{name}</b>}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section>
        <h3>{who.times.length ? "You are both free" : "No shared free time is known"}</h3>
        {who.times.length ? (
          <>
            <Days of={who} big />
            <ul className="when">
              {who.times.map((t) => (
                <li key={t.weekday + t.start}>
                  <b>{DAYS[t.weekday]}</b> {t.start} to {t.end}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>You can still suggest a time, and {name} can suggest another.</p>
        )}
      </section>
      {(who.swaps.length > 0 || who.goals.length > 0) && (
        <section className="more">
          {who.swaps.length > 0 && (
            <p>
              <Icon name="swap" /> Wants to learn {who.swaps.map((s) => s.name).join(", ")}, which
              you teach
            </p>
          )}
          {who.goals.length > 0 && (
            <p>
              <Icon name="goal" /> Helps with “{who.goals.join("; ")}”
            </p>
          )}
        </section>
      )}
      <a className="go" href={`#/b/schedule?${who.id}`}>
        Choose a time with {name}
      </a>
    </div>
  );
}

/** Where there is no room for the panel beside the table, it opens over the page. */
const NARROW = "(width < 1180px)";

export function Find() {
  const { board } = useBoard();
  const people = board.suggestions.items.map(facts);
  const [id, setId] = useState(location.hash.split("?")[1] ?? people[0]?.id);
  const [skill, setSkill] = useState("all");
  const [only, setOnly] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wants = board.skills.filter((held) => held.direction === "learn");
  const level = (one: Facts) => wants.find((w) => w.skill.name === one.who.wanted.name)?.level ?? 0;
  const shown = people.filter(
    (one) =>
      (skill === "all" || one.who.wanted.name === skill) &&
      (!only.includes("free") || one.times.length > 0) &&
      (!only.includes("swap") || one.swaps.length > 0),
  );
  const chosen = shown.find((one) => one.id === id) ?? shown[0];
  return (
    <div className="find">
      <div>
        <header className="head">
          <h1>{count(people.length, "person", "people")} can teach you</h1>
        </header>
        <div className="filters">
          <ToggleGroup.Root
            type="single"
            className="days"
            value={skill}
            onValueChange={(next) => next && setSkill(next)}
            aria-label="Skill"
          >
            <ToggleGroup.Item value="all">All skills</ToggleGroup.Item>
            {wants.map((held) => (
              <ToggleGroup.Item key={held.id} value={held.skill.name}>
                {held.skill.name}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
          <ToggleGroup.Root
            type="multiple"
            className="only"
            value={only}
            onValueChange={setOnly}
            aria-label="Show only"
          >
            <ToggleGroup.Item value="free">
              <Icon name="clock" /> Free when I am
            </ToggleGroup.Item>
            <ToggleGroup.Item value="swap">
              <Icon name="swap" /> Can swap
            </ToggleGroup.Item>
          </ToggleGroup.Root>
        </div>
        <table className="people">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Teaches</th>
              <th scope="col">Ahead of you</th>
              <th scope="col">Both free</th>
              <th scope="col">Wants from you</th>
              <th scope="col">Your goal</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((one) => (
              <tr key={one.id} className={one === chosen ? "chosen" : undefined}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={one === chosen}
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                      setId(one.id);
                      setOpen(matchMedia(NARROW).matches);
                    }}
                  >
                    <Portrait
                      name={one.name}
                      set="line"
                      sample={board.space.is_sample}
                      className="face-44"
                    />
                    {one.name}
                  </button>
                </th>
                <td data-name="Teaches">
                  {one.who.taught.name}
                  {one.who.related && <small>related to {one.who.wanted.name}</small>}
                </td>
                <td data-name="Ahead of you">
                  {one.levels === null ? (
                    <span className="none">Not known</span>
                  ) : (
                    <span className="with-picture">
                      <Ladder mine={level(one)} theirs={level(one) + one.levels} />
                      {count(one.levels, "level")}
                    </span>
                  )}
                </td>
                <td data-name="Both free">
                  {one.times.length ? (
                    <span className="with-picture">
                      <Days of={one} />
                      <b className="lit">{shortDays(one)}</b>
                    </span>
                  ) : (
                    <span className="none">Not known</span>
                  )}
                </td>
                <td data-name="Wants from you">
                  {one.swaps.length ? (
                    <b className="give">{one.swaps.map((s) => s.name).join(", ")}</b>
                  ) : (
                    <span className="none">Nothing yet</span>
                  )}
                </td>
                <td data-name="Your goal">
                  {one.goals.length ? (
                    <span className="fits">
                      <Icon name="check" /> Helps
                    </span>
                  ) : (
                    <span className="none">No goal set</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="no-one">
            Nobody fits all of that.{" "}
            <button
              type="button"
              onClick={() => {
                setOnly([]);
                setSkill("all");
              }}
            >
              Show everyone
            </button>
          </p>
        )}
        <p className="legend">
          <span className="is-mine">You</span>
          <span className="is-theirs">Them</span>
          <span className="is-both">Both free</span>
          <span>The first person fits the most reasons. There is no score.</span>
        </p>
      </div>
      {chosen && (
        <aside className="beside-table" aria-live="polite" aria-label={chosen.name}>
          <Inspector who={chosen} level={level(chosen)} />
        </aside>
      )}
      {chosen && (
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Portal container={document.querySelector<HTMLElement>(".b")}>
            <Dialog.Overlay className="sheet-over" />
            <Dialog.Content
              className="sheet"
              aria-describedby={undefined}
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                opener.current?.focus();
              }}
            >
              <Dialog.Title className="unseen">{chosen.name}</Dialog.Title>
              <Inspector who={chosen} level={level(chosen)} />
              <Dialog.Close className="sheet-close" aria-label="Close">
                <Icon name="close" />
              </Dialog.Close>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </div>
  );
}
