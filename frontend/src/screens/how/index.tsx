// The rules, in words. Every number here is from the code or from docs/evidence.
import { useState } from "react";
import {
  Icon,
  type IconName,
  Portrait,
  Segmented,
  usePhone,
} from "../../ui";
import { ASHA, BEN, KAI, LUKAS, YARA } from "../landing/people";
import { Begin, PublicBar, PublicFoot } from "../landing/public";
import "./how.css";

/** The shares of engine/suggest.py. */
const ORDER: { what: string; share: number; why: string }[] = [
  { what: "It fits your goal", share: 35, why: "The most, because it is what you work towards." },
  {
    what: "They are a step ahead",
    share: 25,
    why: "One or two levels is best. Three counts a little less.",
  },
  { what: "You share free time", share: 25, why: "Two hours a week give the full amount." },
  { what: "You could swap", share: 15, why: "The least, because a swap is optional." },
];

const TOGETHER = [
  "A language in common",
  "The same level",
  "It fits your goal",
  "Shared free time",
  "The same aim",
  "Fewer sessions already agreed",
  "Shared interests",
];

const LANGUAGE: { says: string; means: string }[] = [
  { says: "You both speak Kannada", means: "Both of you are comfortable in it." },
  {
    says: "You could both manage in Hindi",
    means: "For one of you it is conversational. That is said too.",
  },
  { says: "Language not listed", means: "One of you has entered nothing. Nobody is moved down." },
  {
    says: "No language in common",
    means: "When you look for someone to learn with, these people come after everyone else.",
  },
];

const LIFE: [IconName, string, string][] = [
  ["discover", "Suggested", "You see who fits, and why. Nobody is told that you looked."],
  ["send", "Asked", "You propose a time. They accept, decline, or suggest another one."],
  ["calendar", "Agreed", "You both write the plan. Neither of you can be booked twice."],
  ["check", "Done", "It counts when both sides say that it took place."],
];

type Viewer = "member" | "pair" | "stranger";
const SEEN: { what: string; member: string; pair: string; stranger: string }[] = [
  {
    what: "Your name",
    member: "Yes",
    pair: "Only the public name that you choose",
    stranger: "Only the public name that you choose",
  },
  {
    what: "Skills and levels",
    member: "Yes",
    pair: "What you showed in discovery",
    stranger: "The ones that you choose to show",
  },
  {
    what: "Studies, place and languages",
    member: "Yes, unless you hide them",
    pair: "What you showed in discovery",
    stranger: "Each one only if you switch it on",
  },
  {
    what: "Free time",
    member: "Only hours that you share, if one of you could help the other",
    pair: "Only hours that you share",
    stranger: "Rough times that you choose, such as Tuesday evening",
  },
  { what: "Time zone", member: "", pair: "Yes", stranger: "" },
  { what: "Goals", member: "", pair: "", stranger: "" },
  { what: "Email address", member: "", pair: "", stranger: "" },
  { what: "Notes to yourself after a session", member: "", pair: "", stranger: "" },
  {
    what: "XP and streak",
    member: "Only XP of this week, if you join the leaderboard",
    pair: "",
    stranger: "",
  },
];
const VIEWERS: Record<Viewer, string> = {
  member: "Members of your community",
  pair: "Someone you connected with",
  stranger: "Strangers in discovery",
};

function WhoSees() {
  const [viewer, setViewer] = useState<Viewer>("member");
  const phone = usePhone();
  const short: Record<Viewer, string> = { member: "Members", pair: "Your pair", stranger: "Strangers" };
  return (
    <section className="how-seen">
      <div>
        <h2>What other people see</h2>
        <Segmented<Viewer>
          label="Who is looking"
          value={viewer}
          onChange={setViewer}
          wide={phone}
          options={(Object.keys(VIEWERS) as Viewer[]).map((value) => ({
            value,
            label: phone ? short[value] : VIEWERS[value],
          }))}
        />
      </div>
      <dl aria-live="polite">
        {SEEN.map((one) => (
          <div key={one.what} className={one[viewer] ? undefined : "is-hidden"}>
            <dt>
              <Icon name={one[viewer] ? "eye" : "lock"} />
              {one.what}
            </dt>
            <dd>{one[viewer] || "Not shown"}</dd>
          </div>
        ))}
      </dl>
      <p>
        {viewer === "stranger"
          ? "Discovery is off until you switch it on. Institutions and places are what people say. Nobody checks them."
          : viewer === "pair"
            ? "A pair is private to the two of you. It begins only when you both agree."
            : "Nothing in a community can be seen from outside it. Requests are between two people, and only they can read them."}
      </p>
      <p>
        You can block someone in discovery or in a community. The block works everywhere, and ends a
        private pair. You both stay in communities that you share, and past sessions stay. They are
        not told.
      </p>
    </section>
  );
}

const XP: [string, number, string][] = [
  ["Teach a session", 30, "However many learn in it"],
  ["Learn in a session", 20, "Also when you learn together"],
  ["Finish both halves of a swap", 20, "On top of the two sessions"],
  ["Complete your profile", 20, "Once"],
  ["Reach a goal", 15, "A week or more after you wrote it"],
  ["Write in your learning log", 5, "Once a day, from 15 minutes"],
  ["Finish a resource", 5, "Two a day at most"],
];

const MEASURED: [number, number][] = [
  [30, 17.5],
  [60, 27],
  [120, 32],
];

export default function How() {
  return (
    <div className="how">
      <PublicBar here="how" />
      <main tabIndex={-1}>
        <section className="how-first">
          <div>
            <h1>Four things decide who comes first</h1>
            <p>
              Peerloom follows written rules. The same facts always give the same order, and every
              reason that you read comes from what people entered.
            </p>
          </div>
          <ol className="how-band">
            {ORDER.map((one) => (
              <li key={one.what} style={{ flexGrow: one.share }}>
                <b>{one.what}</b>
                <span>{one.why}</span>
                <strong>
                  {one.share}
                  <small> of 100</small>
                </strong>
              </li>
            ))}
          </ol>
          <p className="how-under">
            The shares are our judgement, not a measurement. You never see a number beside a person,
            because it would say nothing about them.
          </p>
        </section>

        <section className="how-rules">
          <div>
            <h2>Who can be suggested to teach you</h2>
            <p>
              Someone in the same community who takes requests for the skill, says that they are at
              least one level above you, and has room in their week.
            </p>
          </div>
          <div>
            <h2>If nobody teaches it</h2>
            <p>
              Peerloom says so. You may see someone who teaches a related skill, and that is always
              labelled.
            </p>
          </div>
          <div>
            <h2>If someone is asked a lot</h2>
            <p>
              People who already teach this week move down, so that the same few are not always asked
              first.
            </p>
          </div>
        </section>

        <section className="how-together">
          <div>
            <h2>Learning together has its own order</h2>
            <p>
              Both of you want the skill, both said that you would learn it with someone, and your
              levels are at most one apart. Nobody is called the teacher. Then these are compared, one
              after another:
            </p>
            <ol>
              {TOGETHER.map((one, i) => (
                <li key={one}>
                  <span aria-hidden="true">{i + 1}</span>
                  {one}
                </li>
              ))}
            </ol>
          </div>
          <div className="how-two" aria-hidden="true">
            <Portrait of={KAI} size="fill" shape="bare" />
            <Portrait of={YARA} size="fill" shape="bare" />
          </div>
        </section>

        <section className="how-language">
          <h2>What it says about language</h2>
          <ul>
            {LANGUAGE.map((one) => (
              <li key={one.says}>
                <b>{one.says}</b>
                <span>{one.means}</span>
              </li>
            ))}
          </ul>
          <p>
            Peerloom never guesses a language from a name, a country or a browser. Teaching French is
            not the same as speaking it with someone.
          </p>
        </section>

        <section className="how-life">
          <h2>From an idea to an hour that counts</h2>
          <ol>
            {LIFE.map(([icon, title, text]) => (
              <li key={title}>
                <span>
                  <Icon name={icon} size={26} />
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <p>
            <b>If someone cancels,</b> they first see who is affected. The learner then sees other
            people for the same skill, at the same time when that is possible.
          </p>
        </section>

        <WhoSees />

        <section className="how-xp">
          <div>
            <h2>XP shows effort, not skill</h2>
            <p>
              It never changes who is suggested to you, or to whom you are suggested. It never
              changes a level.
            </p>
            <p>
              A session gives XP only when both sides confirm it. There are at most 100 XP a day, and
              the same two people get XP at most twice in seven days. Peerloom believes what people
              report, and cannot find out everything.
            </p>
          </div>
          <ul>
            {XP.map(([what, points, note]) => (
              <li key={what}>
                <strong>{points}</strong>
                <span>
                  <b>{what}</b>
                  <small>{note}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="how-measured">
          <h2>What we tested, and what we do not know</h2>
          <p className="how-lead">
            We ran the rules on hundreds of clubs that a computer made up, against a simple method
            that puts the most matching skills first. The busiest tenth of helpers came first less
            often:
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">People in the club</th>
                <th scope="col">Fewer first places for the busiest</th>
              </tr>
            </thead>
            <tbody>
              {MEASURED.map(([people, less]) => (
                <tr key={people}>
                  <th scope="row">{people}</th>
                  <td>
                    <i style={{ width: `${less * 2}%` }} />
                    {less}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="how-limits">
            <div>
              <h3>Where it does less well</h3>
              <ul>
                <li>
                  When the most wanted skills are the least taught, the gain is only 8% to 12%.
                </li>
                <li>Always asking the least busy person spreads the work better than our rules.</li>
                <li>
                  It rarely helps more people to find someone. That is also true for learning
                  together.
                </li>
              </ul>
            </div>
            <div>
              <h3>What nobody has shown</h3>
              <ul>
                <li>The clubs were invented, so the results say nothing about real people.</li>
                <li>We do not know whether two people get on, turn up or learn more.</li>
                <li>Levels are what people say about themselves. They are not tested.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="how-last">
          <div className="how-row" aria-hidden="true">
            {[ASHA, LUKAS, BEN].map((one) => (
              <Portrait key={one.display_name} of={one} size="fill" shape="bare" />
            ))}
          </div>
          <div>
            <h2>See the rules at work</h2>
            <Begin />
          </div>
        </section>
      </main>
      <PublicFoot />
    </div>
  );
}
