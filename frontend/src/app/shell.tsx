// What surrounds every page behind the sign-in: the bar, the floating bar on phones, and the line
// that says when everyone is invented.
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import type { GuestEntered, Notice } from "../contracts";
import { useAction } from "../lib/action";
import { get, post } from "../lib/api";
import { useData } from "../lib/data";
import type { SignedIn } from "../types";
import {
  Button,
  Icon,
  IconButton,
  type IconName,
  Logo,
  Menu,
  type MenuItem,
  Popover,
  Portrait,
  Refused,
  say,
  Sheet,
  Skeleton,
  useMedia,
  usePhone,
} from "../ui";
import { linksFor, type ScreenName, useRoute } from "./routes";
import { useMe, useSession } from "./session";
import { useLinks, useSpaces } from "./space";
import "./shell.css";

const Notifications = lazy(() => import("../screens/notifications"));
const Switcher = lazy(() =>
  import("../screens/switcher").then((all) => ({ default: all.SwitcherPanel })),
);

/** Which part of the navigation a screen belongs to. */
const PART: Partial<Record<ScreenName, ScreenName>> = {
  landing: "home",
  person: "discover",
  ask: "discover",
  session: "sessions",
};

type Tab = { screen: ScreenName; name: string; icon: IconName; href: string; number?: number };

export function Shell({ children }: { children: ReactNode }) {
  const { waiting, space } = useSpaces();
  const { screen } = useRoute();
  const links = useLinks();
  const phone = usePhone();
  // On a tablet the last two are in the menu, so that the name of the community can be read.
  const narrow = useMedia("(width < 960px)");
  const part = PART[screen] ?? screen;
  const w = waiting.data;
  const number = w ? w.to_answer + w.to_confirm + w.to_decide : 0;
  const home: Tab = { screen: "home", name: "Home", icon: "home", href: links.home };
  const discover: Tab = {
    screen: "discover",
    name: "Discover",
    icon: "discover",
    href: links.discover(),
  };
  const progress: Tab = {
    screen: "progress",
    name: "Progress",
    icon: "progress",
    href: links.progress,
  };
  const resources: Tab = {
    screen: "resources",
    name: "Resources",
    icon: "resources",
    href: links.resources(),
  };
  // Without a community there are no sessions and no connections yet.
  const sessions: Tab[] = space
    ? [{ screen: "sessions", name: "Sessions", icon: "calendar", href: links.sessions(), number }]
    : [];
  const connections: Tab[] = space
    ? [{ screen: "connections", name: "Connections", icon: "links", href: links.connections }]
    : [];
  return (
    <div className="app">
      {/* Not a link, because the address after "#" chooses the page. */}
      <button
        type="button"
        className="app-skip ui-button is-ink"
        onClick={() => document.querySelector("main")?.focus()}
      >
        Skip to the content
      </button>
      <SampleLine />
      <header className="app-bar">
        <div className="app-bar-start">
          <a className="app-logo" href={links.home} aria-label="Peerloom, home">
            <Logo />
          </a>
          <CommunityButton />
        </div>
        {!phone && (
          <Nav
            tabs={[
              home,
              discover,
              ...sessions,
              resources,
              ...(narrow ? [] : [...connections, progress]),
            ]}
            part={part}
            className="app-tabs"
          />
        )}
        <div className="app-bar-end">
          <Bell />
          {!phone && <MeMenu more={narrow} />}
        </div>
      </header>
      <main className={`app-page page-${screen}`} tabIndex={-1}>
        {children}
      </main>
      {phone && (
        // Five at most, so that the words stay readable at 360 pixels. The others are in "Me".
        <Nav tabs={[home, discover, ...sessions, resources]} part={part} className="app-dock">
          <MeSheet part={part} />
        </Nav>
      )}
    </div>
  );
}

function Nav(props: { tabs: Tab[]; part: string; className: string; children?: ReactNode }) {
  return (
    <nav aria-label="Main" className={props.className}>
      {props.tabs.map((tab) => (
        <a
          key={tab.screen}
          href={tab.href}
          aria-current={props.part === tab.screen ? "page" : undefined}
        >
          <Icon name={tab.icon} />
          <span>{tab.name}</span>{" "}
          {Boolean(tab.number) && (
            <span className="ui-count">
              {tab.number}
              <span className="unseen"> waiting</span>
            </span>
          )}
        </a>
      ))}
      {props.children}
    </nav>
  );
}

/** Where I am, and the way to my other communities and pairs. */
function CommunityButton() {
  const { space } = useSpaces();
  const name = space
    ? space.isPair
      ? (space.partner?.display_name ?? space.name)
      : space.name.replace(/^Sample: /, "") // The line above the bar says so already.
    : "No community";
  return (
    <Popover
      title="Your communities"
      trigger={
        <button type="button" className="app-space">
          <span className="unseen">Change community. Now: </span>
          <b>{name}</b>
          <Icon name="updown" size={18} />
        </button>
      }
    >
      {(close) => (
        <Suspense fallback={<Skeleton shape="row" times={2} />}>
          <Switcher close={close} />
        </Suspense>
      )}
    </Popover>
  );
}

function Bell() {
  const notices = useData<{ items: Notice[]; unread: number }>("/me/notifications");
  const unread = notices.data?.unread ?? 0;
  // Others act too, so what waits is counted again whenever another page opens.
  const { waiting } = useSpaces();
  const page = useRoute().key;
  const counted = useRef(page);
  useEffect(() => {
    if (counted.current === page) return;
    counted.current = page;
    void notices.reload();
    void waiting.reload();
  }, [page]);
  return (
    <Popover
      title="Notifications"
      align="end"
      trigger={
        <IconButton
          icon="bell"
          mark={unread}
          label={unread ? `Notifications, ${unread} new` : "Notifications"}
        />
      }
    >
      {(close) => (
        <Suspense fallback={<Skeleton shape="row" times={2} />}>
          <Notifications close={close} />
        </Suspense>
      )}
    </Popover>
  );
}

type Place = { label: string; icon: IconName; href: string; screen: ScreenName };
/** The pages behind my portrait. With `more`, also those that have no room in the bar. */
function usePlaces(more = false): Place[] {
  const { space } = useSpaces();
  const links = useLinks();
  const inSpace: Place[] = space
    ? [{ label: "Profile", icon: "person", href: links.profile, screen: "profile" }]
    : [];
  const outside: Place[] = [
    { label: "Progress", icon: "progress", href: links.progress, screen: "progress" },
  ];
  if (space)
    outside.push({
      label: "Connections",
      icon: "links",
      href: links.connections,
      screen: "connections",
    });
  return [
    ...(more ? outside : []),
    ...inSpace,
    space && !space.isPair
      ? { label: "Community", icon: "people", href: links.community(), screen: "community" }
      : { label: "Communities", icon: "people", href: links.communities, screen: "switcher" },
    { label: "Settings", icon: "settings", href: links.settings(), screen: "settings" },
  ];
}

function MeMenu({ more }: { more: boolean }) {
  const { user } = useMe();
  const { signOut } = useSession();
  const { busy, error, run } = useAction();
  const items: MenuItem[] = [
    ...usePlaces(more).map(({ label, icon, href }) => ({ label, icon, href })),
    "line",
    { label: "Sign out", icon: "out", act: () => void run(signOut), disabled: busy },
  ];
  return (
    <>
      <Menu
        head={<b>{user.display_name}</b>}
        items={items}
        trigger={
          <button type="button" className="app-me">
            <Portrait of={user} size="s" />
            <span className="unseen">{user.display_name}, menu</span>
          </button>
        }
      />
      {error && (
        <div className="app-refused">
          <Refused error={error} />
        </div>
      )}
    </>
  );
}

/** On a phone: everything that does not fit in the bar. */
function MeSheet({ part }: { part: string }) {
  const { user } = useMe();
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction();
  const places = usePlaces(true);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-current={places.some((place) => place.screen === part) ? "page" : undefined}
        onClick={() => setOpen(true)}
      >
        <Portrait of={user} size="s" />
        <span>Me</span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={user.display_name}>
        <nav className="app-more" aria-label="More">
          {places.map((place) => (
            <a key={place.label} href={place.href} onClick={() => setOpen(false)}>
              <Icon name={place.icon} /> {place.label}
            </a>
          ))}
          <button type="button" aria-busy={busy} onClick={() => void run(signOut)}>
            <Icon name="out" /> Sign out
          </button>
        </nav>
        <Refused error={error} />
      </Sheet>
    </>
  );
}

/** Nobody may take an invented person for a real one. */
function SampleLine() {
  const { guest } = useMe();
  const { space } = useSpaces();
  const { enter, signOut } = useSession();
  const { busy, error, run } = useAction();
  if (!guest && !space?.is_sample) return null;
  return (
    <aside className="app-sample" aria-label="This is a sample">
      <p>Sample. Everyone here is invented.</p>
      <span>
        {guest && (
          <Button
            look="text"
            icon="reset"
            busy={busy}
            onClick={() =>
              void run(async () => {
                const answer = await post<GuestEntered>("/demo/reset");
                // Read again, because the answer does not say that this is a guest.
                enter(await get<SignedIn>("/me"), linksFor(answer.space_id).home);
                say("The demo is as it was at the start.");
              })
            }
          >
            Reset demo
          </Button>
        )}
        <Button
          look="text"
          onClick={() =>
            void run(async () => {
              await signOut();
              location.hash = linksFor(null).register;
            })
          }
        >
          Create a real account
        </Button>
      </span>
      <Refused error={error} />
    </aside>
  );
}
