// Two addresses, one screen: #/sign-in and #/register. It is also shown for any page behind the
// sign-in, and that page opens afterwards, so an invite code is not lost.
import { useState } from "react";
import { linksFor, useRoute } from "../../app/routes";
import { useSession } from "../../app/session";
import { asRefusal, post } from "../../lib/api";
import { HERE, zoneName } from "../../lib/time";
import type { SignedIn } from "../../types";
import {
  Form,
  Icon,
  LinkButton,
  PasswordField,
  Portrait,
  Segmented,
  SubmitButton,
  TextField,
} from "../../ui";
import { PublicBar, useGuestsOnly } from "../landing/public";
import "./entry.css";

type Way = "sign-in" | "register";
const links = linksFor(null);
const CROWD = [
  { display_name: "Asha", portrait: "peeps-01" },
  { display_name: "Ben", portrait: "peeps-02" },
  { display_name: "Lina", portrait: "peeps-10" },
];

/** This server has no accounts at all, so there is nothing to fill in. */
function GuestsOnly({ sent }: { sent: boolean }) {
  return (
    <div className="entry-only" role="alert">
      <h1>This is a demonstration</h1>
      <p>
        It has no accounts, so you cannot sign in or create one here.
        {sent && " What you wrote was not kept."} You can enter as a guest, without an email.
      </p>
      <LinkButton href={links.guest}>Try as guest</LinkButton>
    </div>
  );
}

export default function Entry() {
  const { me, enter } = useSession();
  const { key, arg, screen } = useRoute();
  const invited = key.startsWith("join/") ? arg : null;
  const [way, setWay] = useState<Way>(key === "register" || invited ? "register" : "sign-in");
  const [email, setEmail] = useState("");
  const [refused, setRefused] = useState(false);
  const guestsOnly = useGuestsOnly() || refused;
  const creating = way === "register";

  async function send(data: FormData) {
    const values = { email: String(data.get("email")).trim(), password: data.get("password") };
    try {
      const answer = await (creating
        ? post<SignedIn>("/auth/register", {
            ...values,
            display_name: String(data.get("display_name")).trim(),
            time_zone: HERE,
          })
        : post<SignedIn>("/auth/sign-in", values));
      // Someone who came for another page goes there first. The others are shown around.
      enter(answer, creating && screen === "entry" ? links.welcome() : undefined);
    } catch (problem) {
      if (asRefusal(problem).code === "guests_only") setRefused(true);
      else throw problem;
    }
  }

  return (
    <div className="entry">
      <div className="entry-form">
        <PublicBar here="entry" />
        <main tabIndex={-1}>
          {guestsOnly ? (
            <GuestsOnly sent={refused} />
          ) : me ? (
            <div className="entry-only">
              <h1>You are signed in as {me.user.display_name}</h1>
              <p>To use another account, sign out first. The menu behind your portrait does that.</p>
              <LinkButton href={links.landing}>Go to Home</LinkButton>
            </div>
          ) : (
            <>
              <h1>{creating ? "Create an account" : "Sign in"}</h1>
              {invited ? (
                <p className="entry-invited">
                  <Icon name="mail" />
                  <span>
                    You have an invite code. It is kept, and filled in for you after this step.
                  </span>
                </p>
              ) : (
                screen !== "entry" && (
                  <p className="entry-invited">
                    <Icon name="lock" />
                    <span>That page is for people who are signed in. It opens after this step.</span>
                  </p>
                )
              )}
              <Segmented<Way>
                label="Sign in, or create an account"
                wide
                value={way}
                onChange={setWay}
                options={[
                  { value: "sign-in", label: "I have an account" },
                  { value: "register", label: "I am new" },
                ]}
              />
              <Form key={way} action={send} keep>
                {creating && (
                  <TextField
                    name="display_name"
                    label="Name others will see"
                    required
                    maxLength={80}
                    autoComplete="name"
                  />
                )}
                <TextField
                  name="email"
                  type="email"
                  label="Email"
                  hint={
                    creating
                      ? "Only for signing in. Nobody else sees it, and no message is sent."
                      : undefined
                  }
                  required
                  maxLength={254}
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <PasswordField
                  name="password"
                  label="Password"
                  hint={creating ? "At least 10 characters" : undefined}
                  required
                  minLength={creating ? 10 : undefined}
                  maxLength={128}
                  autoComplete={creating ? "new-password" : "current-password"}
                />
                {creating && (
                  <p className="entry-small">
                    By creating an account, you agree to the{" "}
                    <a href={links.privacy}>privacy notice</a>.
                  </p>
                )}
                <SubmitButton wide>{creating ? "Create account" : "Sign in"}</SubmitButton>
              </Form>
              <p className="entry-small">
                {creating
                  ? `Your times are shown for ${zoneName(HERE)}. You can change that later.`
                  : "Forgotten your password? The person who runs this server can set a new one."}
              </p>
            </>
          )}
        </main>
      </div>
      <aside className="entry-aside">
        <div>
          <h2>Only looking?</h2>
          <p>
            Go in as a guest. Your profile is filled in already, and everyone you meet is invented.
          </p>
          <LinkButton look="ink" href={links.guest}>
            Try as guest
          </LinkButton>
        </div>
        <div className="entry-crowd" aria-hidden="true">
          {CROWD.map((one) => (
            <Portrait key={one.display_name} of={one} size="fill" shape="bare" />
          ))}
        </div>
      </aside>
    </div>
  );
}
