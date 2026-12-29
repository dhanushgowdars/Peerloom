// What Peerloom keeps, for how long, and who else is involved. Google asks for such a page from
// everyone who uses YouTube's API. If the code changes what is kept, this page must change too.
import type { ReactNode } from "react";
import { PublicBar, PublicFoot, useGuestsOnly } from "../landing/public";
import "./privacy.css";

const ISSUES =
  "https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/issues";

const Away = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
    <span className="unseen"> (opens in a new tab)</span>
  </a>
);

function Kept({ guestsOnly }: { guestsOnly: boolean }) {
  if (guestsOnly)
    return (
      <section>
        <h2>What is kept about you</h2>
        <p>
          This is a demonstration. It has no accounts, and never asks for your email or a password.
          The profile that you enter with is invented. Please do not write real names or anything
          private.
        </p>
        <p>
          What you change is kept in a copy that only your browser can open. It closes after two
          hours without use, and after eight hours at the latest. It is deleted when someone else
          enters after that, or when the server next starts.
        </p>
      </section>
    );
  return (
    <section>
      <h2>What is kept about you</h2>
      <p>
        With an account: your name, your email address, a protected form of your password, and what
        you enter about skills, goals, free time, languages, studies and sessions. Your email is
        only for signing in. Other people never see it.
      </p>
      <p>
        You can delete your account in the settings. Your details are then erased. Past sessions
        stay for the other people, with “Former member” instead of your name.
      </p>
      <p>
        As a guest: nothing about who you are. Your copy closes after two hours without use, and
        after eight hours at the latest. It is deleted when someone else enters after that, or when
        the server next starts.
      </p>
    </section>
  );
}

export default function Privacy() {
  const guestsOnly = useGuestsOnly();
  return (
    <div className="privacy">
      <PublicBar />
      <main tabIndex={-1}>
        <h1>Privacy</h1>
        <p className="privacy-first">
          Peerloom has no advertising, no analytics and no tracking. Nothing is sold or used to
          train anything.
        </p>
        <Kept guestsOnly={guestsOnly} />
        <section>
          <h2>What your browser keeps</h2>
          <p>
            One cookie keeps you signed in, for 14 days at most.{" "}
            {!guestsOnly &&
              "A second one tells Peerloom that this browser has signed in before, so that others cannot lock you out. "}
            Peerloom also remembers in your browser which community and which step you opened
            last. All of this is needed for Peerloom to work.
          </p>
        </section>
        <section>
          <h2>Your internet address</h2>
          <p>
            To stop abuse, Peerloom counts attempts from each internet address. It keeps a scrambled
            form of the address for a day or a little longer, and does not connect it with what you
            do.
          </p>
          {guestsOnly && (
            <p>
              The server runs at <Away href="https://render.com/privacy">Render</Away>, and its
              database at <Away href="https://neon.com/privacy-policy">Neon</Away>. They see the
              connections to their own computers, under their own rules.
            </p>
          )}
        </section>
        <section>
          <h2>YouTube</h2>
          <p>
            Peerloom uses YouTube API Services to search for videos. When you search, Google receives
            your words, the level and the language, from our server. It does not receive your name,
            your address or anything from your profile. Peerloom does not keep a list of what you
            searched for.
          </p>
          <p>
            The pictures of videos load from Google, so Google sees your internet address then, and
            also when you open a video. That is covered by the{" "}
            <Away href="https://policies.google.com/privacy">Google Privacy Policy</Away>. By using
            the search, you agree to the{" "}
            <Away href="https://www.youtube.com/t/terms">YouTube Terms of Service</Away>.
          </p>
          <p>
            Titles and other details of videos are kept for 28 days at most, unless they were read
            again. Peerloom never asks for access to your Google account, so there is none to take
            back. You can see what else has access in your{" "}
            <Away href="https://myaccount.google.com/permissions">Google security settings</Away>.
          </p>
        </section>
        <section>
          <h2>Questions, or something to delete</h2>
          <p>
            Write to the person who runs Peerloom, on the{" "}
            <Away href={ISSUES}>project page at GitHub</Away>. Everyone can read what you write
            there, so leave out private details.
          </p>
        </section>
      </main>
      <PublicFoot />
    </div>
  );
}
