import { type ComponentType, lazy, Suspense, useEffect, useRef, useState } from "react";
import { Button, EmptyState, Skeleton, Toasts } from "../ui";
import { ErrorBoundary } from "./boundary";
import {
  BARE,
  linksFor,
  PUBLIC,
  redirect,
  replace,
  type Route,
  SCREENS,
  type ScreenName,
  useRoute,
} from "./routes";
import { returning, SessionProvider, useSession } from "./session";
import { SpaceProvider, useSpaces, WithSpace } from "./space";
import "./app.css";

// Only for people who are signed in, so that the first page stays light.
const Shell = lazy(() => import("./shell").then((all) => ({ default: all.Shell })));

// Each screen is loaded when it is opened first.
const pages = Object.fromEntries(
  Object.entries(SCREENS).map(([name, { load }]) => [name, lazy(load)]),
) as unknown as Record<ScreenName, ComponentType>;

/** Name the page, begin at its top, and tell screen readers that it changed. */
function useArrival(route: Route, screen: ScreenName) {
  const before = useRef<string>(undefined);
  const creating = route.key.startsWith("register");
  useEffect(() => {
    const title = creating ? "Create an account" : SCREENS[screen].title;
    document.title = title ? `${title} | Peerloom` : "Peerloom";
    if (before.current !== undefined && before.current !== route.key) {
      scrollTo(0, 0);
      document.querySelector("main")?.focus({ preventScroll: true });
    }
    before.current = route.key;
  }, [route.key, screen, creating]);
}

function Page({ screen, id }: { screen: ScreenName; id: string }) {
  const Screen = pages[screen];
  return (
    <ErrorBoundary key={id}>
      <Suspense fallback={BARE.includes(screen) ? null : <Skeleton shape="page" />}>
        <Screen />
      </Suspense>
    </ErrorBoundary>
  );
}

/** "#/" for someone who is signed in: their community, or the way to one. */
function Start() {
  const { space, spaces } = useSpaces();
  // Someone who has just left a community must not be sent back to it.
  const [fresh, setFresh] = useState(spaces.data === undefined);
  useEffect(() => {
    if (!fresh) void spaces.reload().then(() => setFresh(true));
  }, []);
  const id = fresh ? space?.id : undefined;
  const none = fresh && spaces.data?.items.length === 0 && !id;
  useEffect(() => {
    if (id) replace(linksFor(id).home);
    else if (none) replace(linksFor(null).communities);
  }, [id, none]);
  return spaces.error ? <WithSpace>{null}</WithSpace> : <Skeleton shape="page" />;
}

function Routes() {
  const { me, failed } = useSession();
  const route = useRoute();
  const old = redirect(location.hash);
  useEffect(() => {
    if (old) replace(old);
  }, [old]);

  // Any address behind the sign-in is kept, so that signing in leads back to it.
  const asked = route.screen;
  const screen = me === null && !PUBLIC.includes(asked) ? "entry" : asked;
  useArrival(route, screen === "landing" && me ? "home" : screen);

  if (failed)
    return (
      <main className="app-alone">
        <EmptyState
          title="Peerloom cannot start"
          action={<Button onClick={() => location.reload()}>Reload</Button>}
        >
          <p role="alert">{failed}</p>
        </EmptyState>
      </main>
    );
  // Someone new sees the first page at once, without waiting for the server's answer.
  if (me === undefined && (asked !== "landing" || returning()) && asked !== "how")
    return (
      <div className="app-alone">
        <Skeleton shape="page" />
      </div>
    );
  if (old) return null;
  if (!me || (asked !== "landing" && PUBLIC.includes(asked)))
    return <Page screen={screen} id={route.key} />;
  return (
    <SpaceProvider key={me.user.id}>
      {asked === "welcome" ? (
        <Page screen="welcome" id="welcome" />
      ) : (
        <Suspense fallback={null}>
        <Shell>
          {asked === "landing" ? (
            <Start />
          ) : (
            <WithSpace>
              <Page screen={asked} id={route.key} />
            </WithSpace>
          )}
        </Shell>
        </Suspense>
      )}
    </SpaceProvider>
  );
}

export function App() {
  return (
    <SessionProvider>
      <Routes />
      <Toasts />
    </SessionProvider>
  );
}
