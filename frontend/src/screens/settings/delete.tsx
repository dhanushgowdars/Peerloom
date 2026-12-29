import { go, linksFor } from "../../app/routes";
import { useSession } from "../../app/session";
import { get, post } from "../../lib/api";
import { count } from "../../lib/names";
import type { Deletion } from "../../types";
import { Button, ConfirmDialog, PasswordField } from "../../ui";

const effects = (found: Deletion) =>
  [
    found.spaces_left.length && `You leave ${count(found.spaces_left.length, "community", "communities")} and private pairs`,
    ...found.spaces_closed.map((one) => `${one.name} is closed, because nobody else is in it`),
    found.sessions_cancelled &&
      `${count(found.sessions_cancelled, "coming session is", "coming sessions are")} cancelled`,
    found.seats_given_up &&
      `${count(found.seats_given_up, "seat in a session is", "seats in sessions are")} given up`,
    found.requests_closed &&
      `${count(found.requests_closed, "request is", "requests are")} closed`,
    found.people_affected &&
      `${count(found.people_affected, "other person is", "other people are")} affected`,
  ].filter((one) => typeof one === "string");

function Stuck({ found }: { found: Deletion }) {
  return (
    <>
      <p>
        You are the only organiser here, and other people would be left without anyone to manage it:
      </p>
      <ul>
        {found.needs_organiser.map((one) => (
          <li key={one.id}>
            <a href={linksFor(one.id).community("people")}>{one.name}</a>
          </li>
        ))}
      </ul>
      <p>Agree with someone there, make them an organiser on the People page, and come back.</p>
    </>
  );
}

export function Delete() {
  const { forget } = useSession();
  return (
    <>
      <section className="settings-gone">
        <div>
          <h2>What is deleted</h2>
          <ul>
            <li>Your name, email and password</li>
            <li>Skills, goals, free time and everything in your profile</li>
            <li>Your page in discovery</li>
            <li>Notes to yourself, learning log, XP and streak</li>
          </ul>
        </div>
        <div>
          <h2>What stays</h2>
          <ul>
            <li>
              Past sessions, in the records of the people you met. They read “Former member” in place
              of your name.
            </li>
            <li>Reports about safety, for a limited time, with what the reporter could see.</li>
          </ul>
        </div>
      </section>
      <section>
        <p>
          The next step counts what would happen to your sessions and to other people. Nothing is
          deleted before you write your password there.
        </p>
        <ConfirmDialog<Deletion>
          open={(start, busy) => (
            <Button look="danger" busy={busy} onClick={start}>
              Delete my account
            </Button>
          )}
          title="Delete your account?"
          prepare={() => get<Deletion>("/me/deletion-preview")}
          impossible={(found) => found.needs_organiser.length > 0}
          confirm="Delete my account for good"
          keep="Keep my account"
          body={(found) =>
            found.needs_organiser.length > 0 ? (
              <Stuck found={found} />
            ) : (
              <>
                <p>This cannot be undone.</p>
                <ul>
                  {effects(found).map((one) => (
                    <li key={one}>{one}</li>
                  ))}
                  {!found.people_affected && <li>No other person is affected</li>}
                </ul>
                <PasswordField
                  name="current_password"
                  label="Current password"
                  required
                  autoComplete="current-password"
                />
              </>
            )
          }
          act={async (_, data) => {
            await post("/me/delete", { current_password: data.get("current_password") });
            go(linksFor(null).landing);
            forget();
          }}
        />
      </section>
    </>
  );
}
