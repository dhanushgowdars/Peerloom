import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useState } from "react";
import { Icon } from "../../src/ui/icon";
import { DAYS } from "../../src/old/ui";
import { Portrait } from "../portraits";
import { PEOPLE } from "../sample";
import { clock } from "../time";
import { Logo } from "./concept";

const OPENS = 17 * 60;
const SHUTS = 22 * 60;
const across = (minutes: number) => `${((minutes - OPENS) / (SHUTS - OPENS)) * 100}%`;
const wide = (from: number, to: number) => `${((to - from) / (SHUTS - OPENS)) * 100}%`;
const ASHA = PEOPLE[0]!;
const HELPERS = PEOPLE.filter((one) => ["Ben", "Chen"].includes(one.name));

/** One evening, drawn to scale. The lit part is when both people are free. */
function Evening() {
  const [day, setDay] = useState(1);
  const [with_, setWith] = useState("Ben");
  const mine = ASHA.free.find((slot) => slot.day === day);
  const other = HELPERS.find((one) => one.name === with_)!;
  const theirs = other.free.find((slot) => slot.day === day);
  const both =
    mine && theirs
      ? { from: Math.max(mine.from, theirs.from), to: Math.min(mine.to, theirs.to) }
      : null;
  return (
    <div className="evening">
      <div className="evening-top">
        <ToggleGroup.Root
          type="single"
          className="days"
          value={String(day)}
          onValueChange={(next) => next && setDay(Number(next))}
          aria-label="Evening"
        >
          {[0, 1, 2, 3, 4].map((one) => (
            <ToggleGroup.Item key={one} value={String(one)}>
              <span className="long">{DAYS[one]}</span>
              <span className="short" aria-hidden="true">
                {DAYS[one]!.slice(0, 3)}
              </span>
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <p>Invented people from the sample club</p>
      </div>
      <div className="lanes">
        <div className="hours" aria-hidden="true">
          {[17, 18, 19, 20, 21, 22].map((hour) => (
            <span key={hour} style={{ left: across(hour * 60) }}>
              {hour}:00
            </span>
          ))}
        </div>
        {both && (
          <div className="lit-box">
            <div
              className="both"
              style={{ left: across(both.from), width: wide(both.from, both.to) }}
            >
              <span>
                <em>Both free</em>
                <b>
                  {clock(both.from)} to {clock(both.to)}
                </b>
              </span>
            </div>
          </div>
        )}
        <Lane
          name="Asha"
          says="wants Figma and Python"
          slot={mine}
          tone="mine"
          label={mine ? "Free" : ""}
        />
        {HELPERS.map((one) => {
          const slot = one.free.find((s) => s.day === day);
          return (
            <Lane
              key={one.name}
              name={one.name}
              says={`teaches ${one.teaches}`}
              slot={slot}
              tone={one.name === with_ ? "theirs" : "quiet"}
              label={one.name === with_ ? `Could teach ${one.teaches}` : "Free"}
              pressed={one.name === with_}
              onPick={() => setWith(one.name)}
            />
          );
        })}
      </div>
    </div>
  );
}

function Lane(props: {
  name: string;
  says: string;
  slot?: { from: number; to: number };
  tone: string;
  label: string;
  pressed?: boolean;
  onPick?: () => void;
}) {
  const { name, says, slot } = props;
  const who = (
    <>
      <Portrait name={name} set="line" sample />
      <span>
        <b>{name}</b>
        {says}
      </span>
    </>
  );
  return (
    <div className={`lane ${props.tone}`}>
      {props.onPick ? (
        <button
          type="button"
          className="lane-who"
          aria-pressed={props.pressed}
          onClick={props.onPick}
        >
          {who}
        </button>
      ) : (
        <span className="lane-who">{who}</span>
      )}
      <div className="lane-line">
        {slot ? (
          <span
            className="lane-bar"
            style={{ left: across(slot.from), width: wide(slot.from, slot.to) }}
          >
            {props.label}
          </span>
        ) : (
          <span className="lane-none">Not free this evening</span>
        )}
      </div>
    </div>
  );
}

export function Landing() {
  return (
    <div className="land">
      <header className="land-bar">
        <Logo />
        <nav aria-label="Main">
          <a href="#/b/home">Sign in</a>
          <a className="go" href="#/b/home">
            Try the sample club
          </a>
        </nav>
      </header>
      <section className="hero">
        <h1>
          <span>You are both free on Tuesday.</span> <span>One of you knows Figma.</span>
        </h1>
        <p>
          Peerloom finds the people in your class or club who can teach you something, and the hours
          when you can both meet.
        </p>
      </section>
      <Evening />

      <section className="beside">
        <div className="beside-words">
          <h2>See your options side by side</h2>
          <p>
            Every suggestion answers the same questions: what they teach, how far ahead they say
            they are, whether you share free time, and whether you could teach something back.
          </p>
          <p>Peerloom never turns that into a score.</p>
        </div>
        <table>
          <thead>
            <tr>
              <th scope="col">For Asha</th>
              <th scope="col">Teaches</th>
              <th scope="col">Levels ahead</th>
              <th scope="col">Both free</th>
              <th scope="col">Can swap</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Ben", "Figma", 3, "Tue, Thu", "SQL"],
                ["Chen", "Python", 2, "Tue, Thu", ""],
                ["Maya", "Figma", 2, "", ""],
              ] as const
            ).map(([name, skill, levels, days, swap]) => (
              <tr key={name}>
                <th scope="row">
                  <span>
                    <Portrait name={name} set="line" sample className="face-36" />
                    {name}
                  </span>
                </th>
                <td>{skill}</td>
                <td>{levels}</td>
                <td>{days || <i>Not known</i>}</td>
                <td>{swap || <i>No</i>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="halves">
        <h2>Split the evening. Teach half, learn half.</h2>
        <div className="halves-line">
          <div className="half-theirs">
            <Portrait name="Ben" set="line" sample />
            <p>
              <b>18:30</b>
              Ben teaches Figma
            </p>
          </div>
          <div className="half-mine">
            <Portrait name="Asha" set="line" sample />
            <p>
              <b>19:30</b>
              Asha teaches SQL
            </p>
          </div>
          <span className="halves-end">20:30</span>
        </div>
        <p>A swap is agreed as one thing. If the answer is no, neither hour is booked.</p>
      </section>

      <section className="run">
        <h2>Running a club or a class?</h2>
        <dl>
          <div>
            <dt>
              <Icon name="people" size={24} /> Invite your group with one link
            </dt>
            <dd>Only people in your space can see each other.</dd>
          </div>
          <div>
            <dt>
              <Icon name="warn" size={24} /> See what nobody teaches
            </dt>
            <dd>In the sample club, that is Java and 3D modelling.</dd>
          </div>
          <div>
            <dt>
              <Icon name="links" size={24} /> Get the next best thing
            </dt>
            <dd>Dina teaches Kotlin, which is related to Java. Peerloom says so.</dd>
          </div>
        </dl>
        <a className="go" href="#/b/home">
          Try the sample club
        </a>
      </section>
    </div>
  );
}
