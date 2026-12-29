// Every address of Peerloom, in one place. The page is chosen by what stands after "#", so links
// are ordinary links, and Back works.
import { useSyncExternalStore } from "react";
import { withQuery } from "../lib/api";

/** The folders of src/screens. The title is for the browser, and never names a person or a space. */
export const SCREENS = {
  landing: { title: "", load: () => import("../screens/landing") },
  how: { title: "How it works", load: () => import("../screens/how") },
  privacy: { title: "Privacy", load: () => import("../screens/privacy") },
  entry: { title: "Sign in", load: () => import("../screens/entry") },
  guest: { title: "Try as guest", load: () => import("../screens/guest") },
  welcome: { title: "Welcome", load: () => import("../screens/welcome") },
  home: { title: "Home", load: () => import("../screens/home") },
  discover: { title: "Discover", load: () => import("../screens/discover") },
  person: { title: "Person", load: () => import("../screens/person") },
  ask: { title: "Agree a time", load: () => import("../screens/ask") },
  sessions: { title: "Sessions", load: () => import("../screens/sessions") },
  session: { title: "Session", load: () => import("../screens/session") },
  connections: { title: "Connections", load: () => import("../screens/connections") },
  resources: { title: "Resources", load: () => import("../screens/resources") },
  progress: { title: "Progress", load: () => import("../screens/progress") },
  profile: { title: "My profile", load: () => import("../screens/profile") },
  community: { title: "Community", load: () => import("../screens/community") },
  settings: { title: "Settings", load: () => import("../screens/settings") },
  switcher: { title: "Your communities", load: () => import("../screens/switcher") },
  missing: { title: "Not found", load: () => import("../screens/missing") },
} as const;
export type ScreenName = keyof typeof SCREENS;

/** These have their own frame, without the navigation. Everyone may open the first five. */
export const PUBLIC: ScreenName[] = ["landing", "how", "privacy", "entry", "guest"];
export const BARE: ScreenName[] = [...PUBLIC, "welcome"];
/** These are about me and not about a community, so they also work without one. */
export const NEEDS_NO_SPACE: ScreenName[] = [
  "discover",
  "person",
  "resources",
  "progress",
  "settings",
  "switcher",
  "missing",
];

export type Route = {
  screen: ScreenName;
  spaceId: string | null;
  /** What follows the name of the screen: an id, a step, or a part of the page. */
  arg: string | null;
  query: URLSearchParams;
  /** The address of the thing that is shown, without the query. */
  key: string;
};

const TOP: Record<string, ScreenName> = {
  "how-it-works": "how",
  privacy: "privacy",
  "sign-in": "entry",
  register: "entry",
  demo: "guest",
  welcome: "welcome",
  join: "switcher",
  communities: "switcher",
  settings: "settings",
  find: "discover",
  found: "person",
  progress: "progress",
  resources: "resources",
};
const IN_SPACE: Record<string, ScreenName> = {
  "": "home",
  find: "discover",
  people: "person",
  found: "person",
  ask: "ask",
  sessions: "sessions",
  connections: "connections",
  resources: "resources",
  progress: "progress",
  profile: "profile",
  community: "community",
};

/** An address that was typed or cut off may not be well formed. */
function plain(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function readRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#\/?/, "").split("?");
  const parts = path.split("/").filter(Boolean).map(plain);
  const inSpace = parts[0] === "space" && parts[1];
  const [name = "", arg = null] = inSpace ? parts.slice(2) : parts;
  let screen = (inSpace ? IN_SPACE : TOP)[name];
  if (!inSpace && name === "") screen = "landing";
  if (screen === "sessions" && arg) screen = "session";
  if (inSpace && name === "people" && !arg) screen = "community";
  return {
    screen: screen ?? "missing",
    spaceId: inSpace || null,
    arg,
    query: new URLSearchParams(query),
    key: path,
  };
}

/** Addresses of the earlier interface, which people may have kept. */
export function redirect(hash: string): string | null {
  const [path = "", query] = hash.replace(/^#/, "").split("?");
  const space = /^\/space\/[^/]+/.exec(path)?.[0];
  const to = space
    ? {
        "/requests": `${space}/sessions?show=requests`,
        "/people": `${space}/community`,
        "/organise": `${space}/community/organise`,
        "/account": "/settings",
        "/settings": "/settings",
      }[path.slice(space.length)]
    : path === "/account"
      ? "/settings"
      : undefined;
  if (!to) return null;
  return `#${to}${query && !to.includes("?") ? `?${query}` : ""}`;
}

/** Links to every screen. In a component, use `useLinks()`, which knows the space. */
export function linksFor(spaceId: string | null) {
  const own = spaceId ? `#/space/${spaceId}` : "#";
  type Values = Record<string, unknown>;
  return {
    landing: "#/",
    how: "#/how-it-works",
    privacy: "#/privacy",
    signIn: "#/sign-in",
    register: "#/register",
    guest: "#/demo",
    welcome: (step = "") => `#/welcome${step && `/${step}`}`,
    communities: "#/communities",
    home: spaceId ? own : "#/",
    discover: (query: Values = {}) => withQuery(`${own}/find`, query),
    /** `id` is a membership of this space. */
    person: (id: string) => `${own}/people/${id}`,
    /** Someone from outside, by their public id. */
    found: (publicId: string) => `${own}/found/${publicId}`,
    ask: (id: string, query: Values = {}) => withQuery(`${own}/ask/${id}`, query),
    sessions: (query: Values = {}) => withQuery(`${own}/sessions`, query),
    session: (id: string) => `${own}/sessions/${id}`,
    connections: `${own}/connections`,
    resources: (query: Values = {}) => withQuery(`${own}/resources`, query),
    progress: `${own}/progress`,
    profile: `${own}/profile`,
    community: (part = "") => `${own}/community${part && `/${part}`}`,
    settings: (part = "") => `#/settings${part && `/${part}`}`,
  };
}

export const go = (href: string) => {
  location.hash = href;
};
/** Without a step in the history, for example after something was removed. */
export const replace = (href: string) => location.replace(href);

/** Change the query and stay on the page: filters, a view, or who is chosen. */
export function setQuery(values: Record<string, string | null | undefined>) {
  const [path = "", query = ""] = location.hash.split("?");
  const next = new URLSearchParams(query);
  for (const [name, value] of Object.entries(values))
    if (value) next.set(name, value);
    else next.delete(name);
  history.replaceState(null, "", next.size ? `${path}?${next}` : path);
  dispatchEvent(new HashChangeEvent("hashchange"));
}

let last: { hash: string; route: Route } | undefined;
const current = () => {
  if (last?.hash !== location.hash) last = { hash: location.hash, route: readRoute(location.hash) };
  return last.route;
};
const subscribe = (act: () => void) => {
  addEventListener("hashchange", act);
  return () => removeEventListener("hashchange", act);
};
export const useRoute = () => useSyncExternalStore(subscribe, current);
