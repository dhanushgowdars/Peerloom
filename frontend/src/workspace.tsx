// Everything behind sign-in: the navigation, and which page to show.
import { useCallback, useEffect, useRef } from "react";
import { AccountPage } from "./account";
import { get, post, whenChanged } from "./api";
import { ConnectionsPage } from "./connections";
import { DiscoverPage } from "./discover";
import { HomePage } from "./home";
import { Icon, type IconName } from "./icons";
import { OrganisePage } from "./organise";
import { PeoplePage } from "./people";
import { PersonPage } from "./person";
import { ProfilePage } from "./profile";
import { RequestsPage } from "./requests";
import { SessionPage, SessionsPage } from "./sessions";
import { SpacesPage } from "./spaces";
import type { SignedIn, Space, User, Waiting } from "./types";
import { type Loaded, Problem, Show, useAction, useLoad } from "./ui";
import { Mark, Swatch } from "./weave";
import "./styles/workspace.css";

type Props = {
  route: string[];
  user: User;
  fresh: boolean;
  enter: (answer: SignedIn) => void;
  leave: () => void;
};

export default function Workspace(props: Props) {
  const { route, user, enter, leave } = props;
  if (route[0] === "space" && route[1])
    return <SpaceShell key={route[1]} {...props} id={route[1]} />;
  return (
    <div className="shell">
      <Skip />
      <Side user={user} leave={leave} active={route[0] ?? ""} />
      <main tabIndex={-1}>
        {route[0] === "account" ? (
          <AccountPage user={user} enter={enter} leave={leave} />
        ) : (
          <SpacesPage
            code={route[0] === "join" ? route[1] : undefined}
            fresh={props.fresh && route[0] === ""}
          />
        )}
      </main>
    </div>
  );
}

/** Not a link, because the address after "#" chooses the page. */
function Skip() {
  return (
    <button
      type="button"
      className="skip btn main"
      onClick={() => document.querySelector("main")?.focus()}
    >
      Skip to the content
    </button>
  );
}

type Item = { path: string; label: string; short?: string; icon: IconName; number?: number };

function items(space: Space, waiting?: Waiting): Item[] {
  const sessions = waiting ? waiting.to_confirm + waiting.to_decide : 0;
  return [
    { path: "", label: "Home", icon: "home" },
    { path: "find", label: "Find people", short: "Find", icon: "find" },
    { path: "requests", label: "Requests", icon: "inbox", number: waiting?.to_answer },
    { path: "sessions", label: "Sessions", icon: "calendar", number: sessions },
    { path: "connections", label: "Connections", icon: "links" },
    { path: "profile", label: "My skills and time", icon: "me" },
    { path: "people", label: "People", icon: "people" },
    ...(space.my_role === "organiser"
      ? [{ path: "organise", label: "Organise", icon: "organise" } as const]
      : []),
  ];
}

function NavLink(props: { space: Space; item: Item; tab: string; short?: boolean }) {
  const { space, item, tab } = props;
  return (
    <a
      href={`#/space/${space.id}${item.path && `/${item.path}`}`}
      aria-current={tab === item.path ? "page" : undefined}
    >
      <Icon name={item.icon} />
      {/* The spaces keep the words apart for a screen reader. */}
      <span>
        {props.short && item.short ? (
          <>
            {item.short} <span className="unseen">{item.label.slice(item.short.length + 1)}</span>
          </>
        ) : (
          item.label
        )}
      </span>{" "}
      {Boolean(item.number) && (
        <b className="number">
          {item.number}
          <span className="unseen"> waiting</span>
        </b>
      )}
    </a>
  );
}

function SignOut({ user, leave }: { user: User; leave: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <button
        type="button"
        className="side-link"
        disabled={busy}
        aria-label={`Sign out ${user.display_name}`}
        onClick={() =>
          void run(async () => {
            await post("/auth/sign-out");
            location.hash = "#/"; // The next person here starts at the beginning.
            leave();
          })
        }
      >
        <Icon name="out" />
        <span>Sign out</span>
      </button>
      <Problem error={error} />
    </>
  );
}

type SideProps = {
  user: User;
  leave: () => void;
  space?: Space;
  waiting?: Waiting;
  active: string;
};

function Side({ user, leave, space, waiting, active }: SideProps) {
  return (
    <header className="side">
      <div className="side-top">
        <a className="brand" href="#/" aria-label="Peerloom, your spaces">
          <Mark size={26} /> <span>Peerloom</span>
        </a>
        {space && (
          <a className="side-space" href="#/">
            <Swatch id={space.id} size={32} />
            <span>
              <b>{space.name}</b> <small>Change space</small>
            </span>
          </a>
        )}
        <Menu user={user} leave={leave} space={space} waiting={waiting} active={active} />
      </div>
      <nav aria-label={space ? "This space" : "Main"} className="side-nav">
        {space ? (
          items(space, waiting).map((item) => (
            <NavLink key={item.path} space={space} item={item} tab={active} />
          ))
        ) : (
          <a href="#/" aria-current={active === "account" ? undefined : "page"}>
            <Icon name="spaces" />
            <span>Your spaces</span>
          </a>
        )}
      </nav>
      <div className="side-foot">
        <p title={user.display_name}>{user.display_name}</p>
        <a
          className="side-link"
          href="#/account"
          aria-current={!space && active === "account" ? "page" : undefined}
        >
          <Icon name="account" />
          <span>Account</span>
        </a>
        <SignOut user={user} leave={leave} />
      </div>
    </header>
  );
}

/** On a phone: everything that does not fit in the bar at the bottom. */
function Menu({ user, leave, space, waiting, active }: SideProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="menu-button"
        aria-label="Menu"
        onClick={() => dialog.current?.showModal()}
      >
        <Icon name="menu" size={24} />
      </button>
      {/* A press on a link, or outside the sheet, closes it. The Escape key does so already. */}
      <dialog
        ref={dialog}
        className="sheet"
        aria-label="Menu"
        onClick={(event) => {
          const on = event.target as Element;
          if (on === dialog.current || on.closest("a")) dialog.current?.close();
        }}
      >
        <div className="sheet-body">
          <div className="sheet-head">
            <b>{user.display_name}</b>
            <button
              type="button"
              className="menu-button"
              aria-label="Close menu"
              onClick={() => dialog.current?.close()}
            >
              <Icon name="close" size={24} />
            </button>
          </div>
          <nav aria-label="More">
            {space &&
              items(space, waiting)
                .slice(4)
                .map((item) => <NavLink key={item.path} space={space} item={item} tab={active} />)}
            <a href="#/">
              <Icon name="spaces" />
              <span>Your spaces</span>
            </a>
            <a href="#/account">
              <Icon name="account" />
              <span>Account</span>
            </a>
          </nav>
          <SignOut user={user} leave={leave} />
        </div>
      </dialog>
    </>
  );
}

const A_MINUTE = 60_000;

/** What is waiting. Read again after each change, and when the window comes back to the front. */
function useWaiting(id: string): Loaded<Waiting> {
  const waiting = useLoad(() => get<Waiting>(`/spaces/${id}/waiting`), [id]);
  const last = useRef(Date.now());
  const { reload } = waiting;
  const again = useCallback(async () => {
    last.current = Date.now();
    await reload();
  }, [reload]);
  useEffect(() => {
    const back = () => {
      if (Math.abs(Date.now() - last.current) > A_MINUTE) void again();
    };
    whenChanged(() => void again());
    addEventListener("focus", back);
    return () => {
      whenChanged(() => {});
      removeEventListener("focus", back);
    };
  }, [again]);
  return { ...waiting, reload: again };
}

function SpaceShell({ id, route, user, leave }: Props & { id: string }) {
  const space = useLoad(() => get<Space>(`/spaces/${id}`), [id]);
  const waiting = useWaiting(id);
  const tab = route[2] ?? "";
  return (
    <div className="shell">
      <Skip />
      <Side user={user} leave={leave} space={space.data} waiting={waiting.data} active={tab} />
      <main tabIndex={-1}>
        <Show of={space}>
          {(data) => (
            <>
              {data.is_sample && (
                <p className="sample-line">Sample data. None of these people are real.</p>
              )}
              <Page space={data} tab={tab} arg={route[3]} waiting={waiting} reload={space.reload} />
            </>
          )}
        </Show>
      </main>
      {space.data && (
        <nav aria-label="Quick" className="bar">
          {items(space.data, waiting.data)
            .slice(0, 4)
            .map((item) => (
              <NavLink key={item.path} space={space.data as Space} item={item} tab={tab} short />
            ))}
        </nav>
      )}
    </div>
  );
}

function Page(props: {
  space: Space;
  tab: string;
  arg?: string;
  waiting: Loaded<Waiting>;
  reload: () => Promise<void>;
}) {
  const { space, tab, arg, waiting, reload } = props;
  switch (tab) {
    case "":
      return <HomePage space={space} waiting={waiting} />;
    case "find":
      return <DiscoverPage space={space} skill={arg ?? ""} />;
    case "connections":
      return <ConnectionsPage space={space} />;
    case "requests":
      return <RequestsPage space={space} />;
    case "sessions":
      return arg ? (
        <SessionPage key={arg} space={space} id={arg} />
      ) : (
        <SessionsPage space={space} />
      );
    case "profile":
      return <ProfilePage space={space} />;
    case "people":
      return arg ? (
        <PersonPage key={arg} space={space} id={arg} />
      ) : (
        <PeoplePage space={space} reload={reload} />
      );
    case "organise":
      if (space.my_role === "organiser") return <OrganisePage space={space} reload={reload} />;
  }
  return (
    <>
      <h1>There is no page here</h1>
      <p>
        <a href={`#/space/${space.id}`}>Go to the start of {space.name}</a>
      </p>
    </>
  );
}
