import { post } from "./api";
import { Icon } from "./icons";
import { Loom } from "./loom";
import { Reasons } from "./reasons";
import type { Reason, SignedIn } from "./types";
import { Act } from "./ui";
import { Mark, Swatch, Thread, type ThreadState } from "./weave";

export function PublicHead({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="public-head">
      <a className="brand" href="#/">
        <Mark /> Peerloom
      </a>
      <nav aria-label="Main">
        <a href="#/how-it-works">How it works</a>
        {signedIn ? (
          <a className="btn main" href="#/">
            Your spaces
          </a>
        ) : (
          <>
            <a href="#/sign-in">Sign in</a>
            <a className="btn main create" href="#/register">
              Create an account
            </a>
          </>
        )}
      </nav>
    </header>
  );
}

export function PublicFoot() {
  return (
    <footer className="public-foot">
      <span className="brand">
        <Mark size={22} /> Peerloom
      </span>
      <p>Everyone named on this page is invented, and is part of the sample space.</p>
    </footer>
  );
}

/** Real sign-in to the sample space, as either kind of person. */
export function SampleButtons({ enter }: { enter: (answer: SignedIn) => void }) {
  const go = (role: string) => async () => {
    enter(await post<SignedIn>("/auth/demo", { role }));
  };
  return (
    <>
      <Act act={go("member")} kind="main">
        Enter the sample space as a member
      </Act>
      <Act act={go("organiser")}>Or as an organiser</Act>
    </>
  );
}

const skill = (name: string) => ({ id: name, name });
const none = { skills: [], levels: null, goals: [], times: [] };
const BEN: Reason[] = [
  { ...none, code: "teaches_skill", skills: [skill("Figma")] },
  { ...none, code: "level_above", levels: 3 },
  { ...none, code: "serves_goal", goals: ["Design my own portfolio site"] },
  {
    ...none,
    code: "shared_time",
    times: [{ weekday: 1, start: "18:30", end: "21:00", minutes: 150 }],
  },
  { ...none, code: "can_swap", skills: [skill("SQL")] },
];

const LIFE: [ThreadState, string, string][] = [
  [
    "suggested",
    "Suggested",
    "Peerloom shows who could teach you, and why. Nobody is told that you looked.",
  ],
  ["requested", "Asked", "You propose a time. They accept, decline, or suggest another one."],
  [
    "confirmed",
    "Agreed",
    "Both of you can write the agenda and notes. Neither can be booked twice.",
  ],
  ["completed", "Done", "It counts when the teacher and a learner both say that it took place."],
];

const SEEN: [string, string][] = [
  ["Your name, and the skills you list", "Members of the same space"],
  ["Your goals", "Only you"],
  [
    "Your free time",
    "Only the hours that you share with someone you could help, or who could help you",
  ],
  ["The message in a request", "Only the two of you"],
  ["Your private note after a session", "Only you"],
  ["Your email address", "Only you"],
];

export function LandingPage({ enter }: { enter: (answer: SignedIn) => void }) {
  return (
    <div className="public">
      <PublicHead />
      <main tabIndex={-1}>
        <section className="hero">
          <div className="hero-words">
            <h1>Learn it from someone in the room</h1>
            <p>
              Peerloom shows who in your class or club can teach you a skill, says why, and helps
              you agree a time.
            </p>
            <div className="actions">
              <SampleButtons enter={enter} />
            </div>
            <p className="soft small-text">
              The sample is a club of 64 invented people. To use Peerloom with your own group,{" "}
              <a href="#/register">create an account</a>.
            </p>
          </div>
          <Loom />
        </section>

        <section className="why">
          <div>
            <h2>Every suggestion says why</h2>
            <p>
              You see facts you can check: what someone teaches, how far ahead they say they are,
              and when you are both free.
            </p>
            <p>
              There is no percentage, because nobody can measure how well two people will get on. If
              there is no shared time, or nobody teaches the skill, Peerloom tells you that too.
            </p>
          </div>
          <div className="specimen">
            <div className="specimen-head">
              <Swatch id="ben" size={56} />
              <div>
                <h3>Ben teaches Figma</h3>
                <p className="soft">What Asha sees in the sample space</p>
              </div>
            </div>
            <Reasons reasons={BEN} />
          </div>
        </section>

        <section className="life">
          <h2>One thread, from idea to done</h2>
          <ol>
            {LIFE.map(([state, title, text]) => (
              <li key={state}>
                <Thread state={state} width={280} />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <div className="life-cut">
            <Thread state="cancelled" width={280} />
            <p>
              <b>If someone cancels,</b> they first see who is affected. The learner then sees other
              people who can teach the same skill, at the same time when that is possible.
            </p>
          </div>
        </section>

        <section className="seen">
          <div>
            <h2>What other people can see</h2>
            <p>
              A space is one class, club or cohort. Nothing in it can be seen from outside. You can
              leave, or delete your account, whenever you like.
            </p>
          </div>
          <dl>
            {SEEN.map(([what, who]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>
                  {who.startsWith("Only you") && <Icon name="lock" size={16} />} {who}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="closing">
          <h2>Start with one skill you want, or one you can share</h2>
          <div className="actions">
            <a className="btn light" href="#/register">
              Create an account
            </a>
            <a className="btn ghost" href="#/how-it-works">
              Read how suggestions work
            </a>
          </div>
        </section>
      </main>
      <PublicFoot />
    </div>
  );
}
