import { get, patch, post } from "./api";
import { NEW_PASSWORD } from "./entry";
import { leavingEffects } from "./person";
import type { Deletion, SignedIn, User } from "./types";
import { Act, Confirm, count, Form, HERE, PageHead, say, zoneName } from "./ui";

function Password({ name = "current", label = "Current password", hint = "" }) {
  return (
    <label>
      {label}
      {hint && <small>{hint}</small>}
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
        <PageHead title="Account" />
        <p className="lead">This is a sample account, so it cannot be changed.</p>
        <p>
          Sign out, and create your own account to change your name, password or email, or to delete
          it.
        </p>
      </>
    );
  return (
    <>
      <PageHead title="Account">
        <p className="soft">You sign in with {user.email}.</p>
      </PageHead>
      <section className="setting">
        <div>
          <h2>Name and time zone</h2>
          <p className="soft">Every space shows this name. Your browser uses {zoneName(HERE)}.</p>
        </div>
        <Form
          label="Save"
          kind="quiet"
          done="Saved."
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
      </section>
      <section className="setting">
        <div>
          <h2>Password</h2>
          <p className="soft">Every other browser is signed out.</p>
        </div>
        <Form
          label="Change password"
          kind="quiet"
          done="Password changed."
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
          <Password name="new" label="New password" hint={NEW_PASSWORD} />
        </Form>
      </section>
      <section className="setting">
        <div>
          <h2>Email</h2>
          <p className="soft">
            No message is sent to check it, so read it twice. A mistake here means that you cannot
            sign in. Every other browser is signed out.
          </p>
        </div>
        <Form
          label="Change email"
          kind="quiet"
          done="Email changed."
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
      </section>
      <section className="setting">
        <div>
          <h2>Other browsers</h2>
          <p className="soft">For example, after using a shared computer.</p>
        </div>
        <div>
          <Act
            act={async () => {
              enter(await post<SignedIn>("/auth/sign-out-others"));
              say("Every other browser is signed out.");
            }}
          >
            Sign out every other browser
          </Act>
        </div>
      </section>

      <section className="setting">
        <div>
          <h2>Delete this account</h2>
          <p className="soft">You first see exactly what would happen.</p>
        </div>
        <div>
          <Confirm
            kind="danger"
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
                    <li>Open their page, and press “Make … an organiser”.</li>
                    <li>Come back here and delete your account.</li>
                  </ol>
                </>
              ) : (
                <>
                  <p>
                    Your name, email, skills, goals, free time and private notes will be deleted.
                    This cannot be undone.
                  </p>
                  <ul>
                    <li>{count(found.spaces_left.length, "space")} left</li>
                    {found.spaces_closed.map((space) => (
                      <li key={space.id}>{space.name} is closed, because nobody else is in it</li>
                    ))}
                    {leavingEffects(found).map((effect) => (
                      <li key={effect}>{effect}</li>
                    ))}
                  </ul>
                  <p>
                    Past sessions stay in other people's records, with "Former member" in place of
                    your name.
                  </p>
                  <Password />
                </>
              )
            }
            act={async (_, values) => {
              await post("/me/delete", { current_password: values.get("current") });
              location.hash = "#/";
              props.leave();
            }}
          />
        </div>
      </section>
    </>
  );
}
