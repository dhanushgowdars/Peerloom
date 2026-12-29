import { useState } from "react";
import { linksFor } from "../../app/routes";
import { addDays, clock, moment, monday, read } from "../../lib/time";
import { Exchange, Icon, LinkButton, Portrait } from "../../ui";
import { ASHA, BEN, DINA, KAI, LUKAS, NOAH, PAIRS, PEOPLE, type Someone, YARA } from "./people";
import { Begin, PublicBar, PublicFoot } from "./public";
import "./landing.css";

/** People in a row. Choose one, and the person who can teach them stands up too. */
function Crowd({ at, onPick }: { at: number; onPick: (at: number) => void }) {
  const pair = PAIRS[at]!;
  return (
    <div className="landing-crowd">
      {PEOPLE.map((person) => {
        const wants = PAIRS.findIndex((one) => one.learner === person);
        const next = wants >= 0 ? wants : PAIRS.findIndex((one) => one.teacher === person);
        const role = pair.learner === person ? "is-learner" : pair.teacher === person ? "is-teacher" : "";
        return (
          <button
            key={person.display_name}
            type="button"
            className={`landing-person ${role}`}
            aria-pressed={Boolean(role)}
            onClick={() => onPick(next)}
          >
            <span className="landing-says" aria-hidden={!role}>
              {role === "is-learner" && `I want to learn ${pair.skill}`}
              {role === "is-teacher" && "I can teach it"}
            </span>
            <span className="landing-stand">
              <Portrait of={person} size="fill" shape="bare" />
            </span>
            <span className="landing-name">{person.display_name}</span>
          </button>
        );
      })}
    </div>
  );
}

const Fact = ({ icon, children }: { icon: "level" | "goal" | "clock"; children: string }) => (
  <p>
    <Icon name={icon} size={26} />
    {children}
  </p>
);

const DAY = [7 * 60, 23 * 60] as const;
const part = (minutes: number) => ((minutes - DAY[0]) / (DAY[1] - DAY[0])) * 100;

/** One Tuesday on two clocks. The difference is worked out, because it changes twice a year. */
function TwoClocks() {
  const toronto = "America/Toronto";
  const berlin = "Europe/Berlin";
  const day = addDays(monday(read(new Date(), toronto)), 8);
  const there = (minutes: number) => read(moment(day, minutes, toronto), berlin).minutes;
  const ahead = there(12 * 60) - 12 * 60;
  const [from, to] = [Math.max(12 * 60, 17 * 60 - ahead), Math.min(14 * 60, 20 * 60 - ahead)];
  const track = (who: Someone, city: string, start: number, end: number, shift: number) => (
    <li>
      <Portrait of={who} size="l" shape="round" />
      <div>
        <p className="landing-clock">
          <b>{clock(from + shift)}</b> in {city}
        </p>
        <div className="landing-day" aria-hidden="true">
          <i style={{ left: `${part(start)}%`, width: `${part(end) - part(start)}%` }} />
          <i
            className="is-both"
            style={{ left: `${part(from)}%`, width: `${part(to) - part(from)}%` }}
          />
        </div>
        <p>
          {who.display_name} is free on Tuesday from {clock(start + shift)} to {clock(end + shift)}
        </p>
      </div>
    </li>
  );
  return (
    <ul className="landing-clocks">
      {track(NOAH, "Toronto", 12 * 60, 14 * 60, 0)}
      {track(LUKAS, "Berlin", 17 * 60 - ahead, 20 * 60 - ahead, ahead)}
    </ul>
  );
}

export default function Landing() {
  const [at, setAt] = useState(0);
  const { skill } = PAIRS[at]!;
  const links = linksFor(null);
  return (
    <div className="landing">
      <div className="landing-top">
        <PublicBar>
          <button
            type="button"
            className="landing-to-organisers"
            onClick={() => {
              const part = document.getElementById("organisers");
              part?.scrollIntoView();
              part?.focus({ preventScroll: true });
            }}
          >
            For organisers
          </button>
        </PublicBar>
      </div>
      <main tabIndex={-1}>
        <div className="landing-hero">
          <div className="landing-words">
            <h1>
              Someone in your group already knows{" "}
              <span key={skill} className="landing-skill">
                {skill}
              </span>
            </h1>
            <div className="landing-side">
              <p>
                Peerloom shows who in your class or club can teach you a skill, or
                learn it with you. It says why, and helps you agree a time.
              </p>
              <Begin />
              <p className="landing-small">As a guest you need no email and fill in nothing.</p>
            </div>
          </div>
          <Crowd at={at} onPick={setAt} />
        </div>
        <p className="landing-note">
          Choose anyone to see who could teach them. These people are invented.
        </p>

        <section className="landing-why">
          <h2>It tells you why, in plain words</h2>
          <Exchange other={BEN} me={ASHA} learns="Figma" gives="SQL" big />
          <div className="landing-facts">
            <Fact icon="level">Three levels above Asha in Figma, by Ben’s own account.</Fact>
            <Fact icon="goal">It fits Asha’s goal: “Design my own portfolio site”.</Fact>
            <Fact icon="clock">Both are free on Tuesday from 18:30 to 21:00.</Fact>
          </div>
          <p className="landing-end">No score and no stars. You read the reasons, and you decide.</p>
        </section>

        <section className="landing-together">
          <div>
            <h2>New to it? You can start together</h2>
            <p>
              You do not need anything to teach. Say that you would like to learn a skill with someone,
              and Peerloom shows people at about your level who said the same. Nobody has to be the
              teacher.
            </p>
          </div>
          <div className="landing-two">
            <p className="landing-shared">
              <Icon name="together" /> Machine learning
            </p>
            <figure>
              <figcaption className="landing-bubble">
                Kai <span>I am new to it</span>
              </figcaption>
              <Portrait of={KAI} size="fill" shape="bare" />
            </figure>
            <figure>
              <figcaption className="landing-bubble">
                Yara <span>Me too</span>
              </figcaption>
              <Portrait of={YARA} size="fill" shape="bare" />
            </figure>
          </div>
        </section>

        <section className="landing-hour">
          <div className="landing-hour-words">
            <h2>An hour of yours for an hour of theirs</h2>
            <p>
              When each of you can teach the other, Peerloom offers a swap. Both hours are agreed
              together, and a swap is always optional.
            </p>
          </div>
          <ol>
            <li>
              <span>
                <b>18:30 to 19:30</b> Ben teaches Figma
              </span>
              <Portrait of={BEN} size="fill" shape="bare" />
            </li>
            <li>
              <Portrait of={ASHA} size="fill" shape="bare" />
              <span>
                <b>19:30 to 20:30</b> Asha teaches SQL
              </span>
            </li>
          </ol>
        </section>

        <section className="landing-far">
          <div>
            <h2>Another country, the same hour</h2>
            <p>
              If you both choose to be found outside your own group, you can meet someone far away.
              Each of you sees the time on your own clock and on theirs.
            </p>
            <p>
              You can also say which languages you can learn in. Before you ask, Peerloom says that you
              both speak English, for example, or that you have no language in common.
            </p>
          </div>
          <TwoClocks />
        </section>

        <section className="landing-gaps" id="organisers" tabIndex={-1}>
          <div>
            <h2>Organisers see what nobody teaches yet</h2>
            <p>
              In the sample club, people want to learn Java and 3D modelling, and nobody teaches
              either. Dina teaches Kotlin, which is close to Java, so Peerloom says that too.
            </p>
          </div>
          <ul>
            <li>
              <b>Java</b>
              <span>
                <Portrait of={DINA} size="s" shape="round" /> Dina teaches Kotlin, a related skill
              </span>
            </li>
            <li>
              <b>3D modelling</b>
              <span>Nobody teaches this yet</span>
            </li>
          </ul>
        </section>

        <section className="landing-last">
          <h2>Start with one skill that you want, or one that you can share</h2>
          <div>
            <Begin />
            <LinkButton look="text" href={links.how}>
              Read how it works
            </LinkButton>
          </div>
        </section>
      </main>
      <PublicFoot />
    </div>
  );
}
