import { useState } from "react";
import { get, patch, post } from "./api";
import type { Deletion, SignedIn, User } from "./types";
import { Act, Confirm, count, Form, HERE } from "./ui";

const NEW_PASSWORD = "At least 10 characters";

export function SignInPage({ enter }: { enter: (answer: SignedIn) => void }) {
  const [creating, setCreating] = useState(false);
  return (
    <main>
      <h1>Peerloom</h1>
      <p>Find someone in your class or club who can teach you a skill, and agree a time.</p>
      {creating ? (
        <>
          <h2>Create an account</h2>
          <Form
            key="create"
            label="Create account"
            keep
            submit={async (v) =>
              enter(
                await post<SignedIn>("/auth/register", {
                  display_name: v.text("name"),
                  email: v.text("email"),
                  password: v.exact("password"),
                  time_zone: HERE,
                }),
              )
            }
          >
            <label>
              Name others will see <input name="name" required maxLength={80} />
            </label>
            <label>
              Email, used only to sign in
              <input name="email" type="email" required autoComplete="username" />
            </label>
            <label>
              Password ({NEW_PASSWORD})
              <input name="password" type="password" required autoComplete="new-password" />
            </label>
          </Form>
        </>
      ) : (
        <>
          <h2>Sign in</h2>
          <Form
            key="sign-in"
            label="Sign in"
            keep
            submit={async (v) =>
              enter(
                await post<SignedIn>("/auth/sign-in", {
                  email: v.text("email"),
                  password: v.exact("password"),
                }),
              )
            }
          >
            <label>
              Email <input name="email" type="email" required autoComplete="username" />
            </label>
            <label>
              Password
              <input name="password" type="password" required autoComplete="current-password" />
            </label>
          </Form>
          <p>Forgotten your password? The person who runs this server can set a new one.</p>
        </>
      )}
      <button type="button" onClick={() => setCreating(!creating)}>
        {creating ? "I already have an account" : "I need an account"}
      </button>
      <h2>Look around first</h2>
      <p>The sample space has invented people. It is cleared when the server restarts.</p>
      <Act act={async () => enter(await post<SignedIn>("/auth/demo", { role: "member" }))}>
        Enter the sample space as a member
      </Act>
      <Act act={async () => enter(await post<SignedIn>("/auth/demo", { role: "organiser" }))}>
        Enter the sample space as an organiser
      </Act>
    </main>
  );
}

function Password({ name = "current", label = "Current password" }) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="password"
        required
        autoComplete={name === "new" ? "new-password" : "current-password"}
      />
    </label>
  );
}

export function AccountPage(props: {
  user: User;
  enter: (answer: SignedIn) => void;
  leave: () => void;
}) {
  const { user, enter } = props;
  if (user.is_sample)
    return (
      <>
        <h1>Account</h1>
        <p>This is a sample account, so it cannot be changed.</p>
      </>
    );
  return (
    <>
      <h1>Account</h1>
      <p>You sign in with {user.email}.</p>
      <h2>Name and time zone</h2>
      <Form
        label="Save"
        keep
        submit={async (v) => {
          await patch("/me", { display_name: v.text("name"), time_zone: v.text("zone") });
          enter(await get<SignedIn>("/me"));
        }}
      >
        <label>
          Name others will see
          <input name="name" required maxLength={80} defaultValue={user.display_name} />
        </label>
        <label>
          Time zone
          <select name="zone" defaultValue={user.time_zone}>
            {[...new Set([user.time_zone, "UTC", ...Intl.supportedValuesOf("timeZone")])].map(
              (zone) => (
                <option key={zone}>{zone}</option>
              ),
            )}
          </select>
        </label>
      </Form>

      <h2>Password</h2>
      <p>Every other browser is signed out.</p>
      <Form
        label="Change password"
        submit={async (v) =>
          enter(
            await post<SignedIn>("/me/password", {
              current_password: v.exact("current"),
              new_password: v.exact("new"),
            }),
          )
        }
      >
        <Password />
        <Password name="new" label={`New password (${NEW_PASSWORD})`} />
      </Form>

      <h2>Email</h2>
      <p>
        No message is sent to check it, so read it twice. A mistake here means that you cannot sign
        in. Every other browser is signed out.
      </p>
      <Form
        label="Change email"
        submit={async (v) =>
          enter(
            await post<SignedIn>("/me/email", {
              current_password: v.exact("current"),
              email: v.text("email"),
            }),
          )
        }
      >
        <label>
          New email <input name="email" type="email" required autoComplete="email" />
        </label>
        <Password />
      </Form>

      <h2>Other browsers</h2>
      <Act act={async () => enter(await post<SignedIn>("/auth/sign-out-others"))}>
        Sign out every other browser
      </Act>

      <h2>Delete this account</h2>
      <Confirm
        open="Delete my account"
        title="Delete your account?"
        confirm="Delete my account for good"
        prepare={() => get<Deletion>("/me/deletion-preview")}
        impossible={(found) => found.needs_organiser.length > 0}
        body={(found) =>
          found.needs_organiser.length > 0 ? (
            <>
              <p>You are the only organiser of these spaces, and other people are in them:</p>
              <ul>
                {found.needs_organiser.map((space) => (
                  <li key={space.id}>
                    <a href={`#/space/${space.id}/people`}>{space.name}</a>
                  </li>
                ))}
              </ul>
              <p>They would be left without anyone to manage it. In each space:</p>
              <ol>
                <li>Open the space, and then People.</li>
                <li>Agree with someone there that they will look after it.</li>
                <li>Press “Make … an organiser” beside their name.</li>
                <li>Come back here and delete your account.</li>
              </ol>
            </>
          ) : (
            <>
              <p>
                Your name, email, skills, goals, free time and private notes will be deleted. This
                cannot be undone.
              </p>
              <ul>
                <li>{count(found.spaces_left.length, "space")} left</li>
                {found.spaces_closed.map((space) => (
                  <li key={space.id}>{space.name} is closed, because nobody else is in it</li>
                ))}
                <li>{count(found.sessions_cancelled, "coming session")} cancelled</li>
                <li>{count(found.seats_given_up, "seat")} given up</li>
                <li>{count(found.requests_closed, "request")} closed</li>
                <li>{count(found.people_affected, "other person", "other people")} affected</li>
              </ul>
              <p>
                Past sessions stay in other people's records, with "Former member" in place of your
                name.
              </p>
              <Password />
            </>
          )
        }
        act={async (_, values) => {
          await post("/me/delete", { current_password: values.get("current") });
          props.leave();
        }}
      />
    </>
  );
}
