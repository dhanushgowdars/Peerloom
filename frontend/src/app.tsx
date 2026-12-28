import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { get, keepToken, whenSignedOut } from "./api";
import { EntryPage } from "./entry";
import { HowPage } from "./how";
import { LandingPage } from "./landing";
import type { SignedIn, User } from "./types";
import { Messages } from "./ui";

// Loaded only for people who are signed in, so that the first page stays light.
const Workspace = lazy(() => import("./workspace"));

/** An address that was typed or cut off may not be well formed. */
function plain(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Whether someone was signed in here before. Only a hint for what to draw first. */
const HINT = "peerloom-returning";
function returning(is?: boolean) {
  try {
    if (is) localStorage.setItem(HINT, "yes");
    else if (is === false) localStorage.removeItem(HINT);
    return localStorage.getItem(HINT) !== null;
  } catch {
    return true; // The browser keeps nothing, so wait for the answer.
  }
}

/** The address after "#", in parts. Links are ordinary links, so Back works. */
function useRoute(): string[] {
  const read = () => location.hash.replace(/^#\/?/, "").split("/").map(plain);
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

const TITLES: Record<string, string> = {
  "": "Home",
  profile: "My skills and time",
  find: "Find people",
  connections: "Connections",
  requests: "Requests",
  sessions: "Sessions",
  people: "People",
  organise: "Organise",
  account: "Account",
  register: "Create an account",
  "sign-in": "Sign in",
  "how-it-works": "How it works",
};

/** Name the page for browsers and screen readers. Never with a person or space in it. */
function useTitle(route: string[], signedIn: boolean) {
  const first = useRef(true);
  const key = route.join("/");
  useEffect(() => {
    const part = route[0] === "space" ? (route[2] ?? "") : (route[0] ?? "");
    const name = part === "" && !signedIn ? undefined : TITLES[part];
    document.title = name ? `${name} | Peerloom` : "Peerloom";
    if (first.current) first.current = false;
    else document.querySelector("main")?.focus({ preventScroll: true });
  }, [key, signedIn]);
}

export function App() {
  const route = useRoute();
  // Undefined while it is not known yet, and null when nobody is signed in.
  const [user, setUser] = useState<User | null>();
  const [failed, setFailed] = useState("");
  // Just signed in, so someone with one space can go straight to it.
  const [fresh, setFresh] = useState(false);
  useTitle(route, Boolean(user));

  const inSpace = route[0] === "space";
  useEffect(() => {
    if (inSpace) setFresh(false); // From now on, "Change space" shows the list.
  }, [inSpace]);

  function enter(answer: SignedIn) {
    setUser(keepToken(answer).user);
    returning(true);
    if (/^#\/(sign-in|register)/.test(location.hash)) location.hash = "#/";
  }
  function arrive(answer: SignedIn) {
    setFresh(true);
    enter(answer);
  }
  useEffect(() => {
    const nobody = () => {
      returning(false);
      setUser(null);
    };
    whenSignedOut(nobody);
    get<SignedIn>("/me").then(enter, (error) =>
      error.code === "not_signed_in" ? nobody() : setFailed(error.message),
    );
  }, []);

  if (failed)
    return (
      <main className="alone">
        <h1>Peerloom cannot start</h1>
        <p role="alert">{failed}</p>
        <button type="button" className="btn main" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    );
  const waiting = (
    <p className="alone" role="status">
      Loading…
    </p>
  );
  if (route[0] === "how-it-works") return <HowPage signedIn={Boolean(user)} />;
  // Someone new sees the first page at once, without waiting for the server's answer.
  if (user === undefined && (route[0] !== "" || returning())) return waiting;
  if (!user) {
    if (route[0] === "") return <LandingPage enter={arrive} />;
    // Any other address is kept, so that signing in leads back to it.
    const creating = route[0] === "register";
    return <EntryPage key={String(creating)} creating={creating} enter={arrive} />;
  }
  return (
    <Suspense fallback={waiting}>
      <Workspace
        route={route}
        user={user}
        fresh={fresh}
        enter={enter}
        leave={() => {
          setFresh(false);
          returning(false);
          setUser(null);
        }}
      />
      <Messages />
    </Suspense>
  );
}
