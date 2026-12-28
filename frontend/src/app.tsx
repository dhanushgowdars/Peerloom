import { useEffect, useState } from "react";
import { AccountPage, SignInPage } from "./account";
import { all, get, keepToken, post, whenSignedOut } from "./api";
import { FindPage } from "./find";
import { PeoplePage } from "./people";
import { ProfilePage } from "./profile";
import { RequestsPage } from "./requests";
import { SessionPage, SessionsPage } from "./sessions";
import type { SignedIn, Space, User, Waiting } from "./types";
import { count, Form, HERE, Show, useLoad } from "./ui";

/** The address after "#", in parts. Links are ordinary links, so Back works. */
function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const update = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return route;
}

export function App() {
  const route = useRoute();
  // Undefined while it is not known yet, and null when nobody is signed in.
  const [user, setUser] = useState<User | null>();
  const [failed, setFailed] = useState("");

  function enter(answer: SignedIn) {
    setUser(keepToken(answer).user);
  }
  useEffect(() => {
    whenSignedOut(() => setUser(null));
    get<SignedIn>("/me").then(enter, (error) =>
      error.code === "not_signed_in" ? setUser(null) : setFailed(error.message),
    );
  }, []);

  if (failed) return <p role="alert">{failed} Reload this page.</p>;
  if (user === undefined) return <p role="status">Loading…</p>;
  if (user === null) return <SignInPage enter={enter} />;

  async function signOut() {
    await post("/auth/sign-out");
    location.hash = "#/"; // The next person here starts at the beginning.
    setUser(null);
  }
  return (
    <>
      <header>
        <nav aria-label="Main">
          <a href="#/">Your spaces</a>
          <a href="#/account">Account</a>
          <button type="button" onClick={() => void signOut()}>
            Sign out {user.display_name}
          </button>
        </nav>
      </header>
      <main>
        {route[0] === "account" ? (
          <AccountPage user={user} enter={enter} leave={() => setUser(null)} />
        ) : route[0] === "space" && route[1] ? (
          <SpacePage key={route[1]} id={route[1]} tab={route[2] ?? ""} arg={route[3]} />
        ) : (
          <SpacesPage code={route[0] === "join" ? route[1] : undefined} />
        )}
      </main>
    </>
  );
}

function SpacesPage({ code }: { code?: string }) {
  const spaces = useLoad(() => get<{ items: Space[] }>("/spaces"), []);
  const open = (space: Space) => {
    location.hash = `#/space/${space.id}`;
  };
  return (
    <>
      <h1>Your spaces</h1>
      <p>A space is one class, club or cohort. Only its members can see what is in it.</p>
      <Show of={spaces}>
        {({ items }) =>
          items.length ? (
            <ul>
              {items.map((space) => (
                <li key={space.id}>
                  <a href={`#/space/${space.id}`}>{space.name}</a> ({space.my_role})
                </li>
              ))}
            </ul>
          ) : (
            <p>You are not in a space yet. Join one with an invite code, or create one.</p>
          )
        }
      </Show>
      <h2>Join with an invite</h2>
      <Form
        label="Join"
        submit={async (v) =>
          open(await post<Space>("/invites/accept", { code: v.text("code") }))
        }
      >
        <label>
          Invite code <input name="code" required defaultValue={code} autoComplete="off" />
        </label>
      </Form>
      <h2>Create a space</h2>
      <Form
        label="Create"
        submit={async (v) =>
          open(await post<Space>("/spaces", { name: v.text("name"), time_zone: HERE }))
        }
      >
        <label>
          Name <input name="name" required maxLength={80} />
        </label>
      </Form>
    </>
  );
}

const TABS = [
  ["", "Overview"],
  ["profile", "My skills and time"],
  ["find", "Find people"],
  ["requests", "Requests"],
  ["sessions", "Sessions"],
  ["people", "People"],
] as const;

function SpacePage({ id, tab, arg }: { id: string; tab: string; arg?: string }) {
  const space = useLoad(() => get<Space>(`/spaces/${id}`), [id]);
  return (
    <Show of={space}>
      {(data) => (
        <>
          <h1>{data.name}</h1>
          {data.is_sample && <p>Sample data. None of these people are real.</p>}
          <nav aria-label={data.name}>
            {TABS.map(([path, label]) => (
              <a
                key={path}
                href={`#/space/${id}/${path}`}
                aria-current={tab === path ? "page" : undefined}
              >
                {label}
              </a>
            ))}
          </nav>
          {tab === "" && <Overview space={data} />}
          {tab === "profile" && <ProfilePage space={data} />}
          {tab === "find" && <FindPage space={data} />}
          {tab === "requests" && <RequestsPage space={data} />}
          {tab === "sessions" &&
            (arg ? <SessionPage key={arg} space={data} id={arg} /> : <SessionsPage space={data} />)}
          {tab === "people" && <PeoplePage space={data} reload={space.reload} />}
        </>
      )}
    </Show>
  );
}

function Overview({ space }: { space: Space }) {
  const base = `#/space/${space.id}`;
  const waiting = useLoad(() => get<Waiting>(`/spaces/${space.id}/waiting`), [space.id]);
  const skills = useLoad(() => all<{ id: string }>(`/spaces/${space.id}/me/skills`), [space.id]);
  return (
    <>
      <h2>Waiting for you</h2>
      <Show of={waiting}>
        {(w) =>
          w.to_answer + w.to_confirm + w.to_decide + w.cancelled_on_you === 0 ? (
            <p>Nothing is waiting for you.</p>
          ) : (
            <ul>
              {w.to_answer > 0 && (
                <li>
                  <a href={`${base}/requests`}>{count(w.to_answer, "request")} to answer</a>
                </li>
              )}
              {w.to_confirm > 0 && (
                <li>
                  <a href={`${base}/sessions`}>
                    {count(w.to_confirm, "session")} to confirm: did it take place?
                  </a>
                </li>
              )}
              {w.to_decide > 0 && (
                <li>
                  <a href={`${base}/sessions`}>
                    {count(w.to_decide, "session")} to keep or cancel, because the other half of
                    the swap was cancelled
                  </a>
                </li>
              )}
              {w.cancelled_on_you > 0 && (
                <li>
                  <a href={`${base}/sessions`}>
                    {count(w.cancelled_on_you, "coming session")} cancelled by someone else
                  </a>
                </li>
              )}
            </ul>
          )
        }
      </Show>
      <Show of={skills}>
        {(items) =>
          items.length === 0 && (
            <p>
              Start with <a href={`${base}/profile`}>your skills and free time</a>. Suggestions are
              based on them.
            </p>
          )
        }
      </Show>
    </>
  );
}
