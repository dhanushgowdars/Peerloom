import { useRef, useState } from "react";
import { Icon } from "../../src/ui/icon";
import { Portrait } from "../portraits";
import RotatingText, { type RotatingTextRef } from "../reactbits/RotatingText";
import { PAIRS, PEOPLE } from "../sample";
import { Logo } from "./concept";
import { Exchange } from "./parts";

const SKILLS = PAIRS.map((pair) => pair.skill);
const START = PAIRS.findIndex((pair) => pair.learner.name === "Asha");
const ORDER = [START, ...PAIRS.map((_, i) => i).filter((i) => i !== START)];

/** People in a row. Choose one, and the person who can teach them stands up too. */
function Crowd({ pair, onPick }: { pair: (typeof PAIRS)[number]; onPick: (at: number) => void }) {
  return (
    <div className="crowd">
      {PEOPLE.map((person) => {
        const wants = PAIRS.findIndex((one) => one.learner === person);
        const at = wants >= 0 ? wants : PAIRS.findIndex((one) => one.teacher === person);
        const role = pair.learner === person ? "learner" : pair.teacher === person ? "teacher" : "";
        return (
          <button
            key={person.name}
            type="button"
            className={`person ${role}`}
            aria-pressed={role === "learner"}
            onClick={() => onPick(at)}
          >
            <span className="says" aria-hidden={!role}>
              {role === "learner" && <>I want to learn {pair.skill}</>}
              {role === "teacher" && <>I can teach it</>}
            </span>
            <span className="stand">
              <Portrait name={person.name} set="people" sample />
            </span>
            <span className="person-name">{person.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Landing() {
  const [at, setAt] = useState(START);
  const word = useRef<RotatingTextRef>(null);
  const pair = PAIRS[at]!;
  const pick = (next: number) => {
    setAt(next);
    word.current?.jumpTo(ORDER.indexOf(next));
  };
  return (
    <div className="land">
      <section className="hero">
        <header className="land-bar">
          <Logo />
          <nav aria-label="Main">
            <a href="#/a/landing" onClick={() => document.getElementById("why")?.scrollIntoView()}>
              How it works
            </a>
            <a
              href="#/a/landing"
              onClick={() => document.getElementById("organisers")?.scrollIntoView()}
            >
              For organisers
            </a>
            <a className="land-in" href="#/a/home">
              Sign in
            </a>
          </nav>
        </header>
        <div className="hero-words">
          <h1>
            Someone in your group already knows{" "}
            <RotatingText
              ref={word}
              texts={ORDER.map((i) => SKILLS[i]!)}
              auto={false}
              staggerDuration={0.012}
              highlight
              highlightColor="#2f49f5"
              transition={{ type: "spring", duration: 0.45, bounce: 0.12 }}
            />
          </h1>
          <div className="hero-side">
            <p>
              Peerloom shows who in your class or club can teach you a skill, says why, and helps
              you both agree a time.
            </p>
            <a className="go ink" href="#/a/home">
              Try the sample club
            </a>
          </div>
        </div>
        <Crowd pair={pair} onPick={pick} />
      </section>
      <p className="crowd-note">
        Choose anyone to see who could teach them. These people are invented, and belong to the
        sample club that you can open.
      </p>

      <section className="reason" id="why">
        <h2>It tells you why, in plain words</h2>
        <Exchange one="Asha" other="Ben" learns="Figma" gives="SQL" sample big />
        <div className="reason-facts">
          <p>
            <Icon name="level" size={24} />
            Three levels above Asha in Figma, by Ben’s own account.
          </p>
          <p>
            <Icon name="goal" size={24} />
            It helps with Asha’s goal: “Design my own portfolio site”.
          </p>
          <p>
            <Icon name="clock" size={24} />
            Both are free on Tuesday from 18:30 to 21:00.
          </p>
        </div>
        <p className="reason-end">No score and no stars. You read the reasons, and you decide.</p>
      </section>

      <section className="hour">
        <div className="hour-words">
          <h2>An hour of yours for an hour of theirs</h2>
          <p>
            When you can each teach the other, Peerloom offers a swap. Both hours are agreed
            together, so nobody gives without getting.
          </p>
        </div>
        <ol className="hour-plan">
          <li className="hour-one">
            <span>
              <b>18:30 to 19:30</b> Ben teaches Figma
            </span>
            <Portrait name="Ben" set="people" sample />
          </li>
          <li className="hour-two">
            <Portrait name="Asha" set="people" sample />
            <span>
              <b>19:30 to 20:30</b> Asha teaches SQL
            </span>
          </li>
        </ol>
      </section>

      <section className="gaps" id="organisers">
        <div>
          <h2>Organisers see what nobody teaches yet</h2>
          <p>
            In the sample club, people want to learn Java and 3D modelling, and nobody teaches
            either. Dina teaches Kotlin, which is close to Java, so Peerloom says that too.
          </p>
          <a className="go butter" href="#/a/home">
            Open the sample club
          </a>
        </div>
        <ul>
          <li>
            <b>Java</b>
            <span>
              <Portrait name="Dina" set="people" sample className="face-40" /> Dina teaches Kotlin,
              a related skill
            </span>
          </li>
          <li>
            <b>3D modelling</b>
            <span>Nobody teaches this yet</span>
          </li>
        </ul>
      </section>

      <footer className="land-foot">
        <Logo />
        <p>For classes, clubs and communities where people already know each other.</p>
      </footer>
    </div>
  );
}
