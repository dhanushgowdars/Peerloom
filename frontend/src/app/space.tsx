// The community, or the pair, that a page is about.
import { createContext, type ReactNode, useContext, useEffect } from "react";
import type { Pair } from "../contracts";
import { type Loaded, useData } from "../lib/data";
import type { Space, Waiting } from "../types";
import { ErrorState, Skeleton } from "../ui";
import { linksFor, NEEDS_NO_SPACE, useRoute } from "./routes";

export type Place = Space & {
  /** The start of every path that belongs to it: `${space.api}/me/goals` */
  api: string;
  isPair: boolean;
  isOrganiser: boolean;
  /** Read-only from now on. Only pairs end. */
  ended: boolean;
  /** For a pair: the other person. */
  partner: Pair["partner"] | null;
};

type Spaces = {
  space: Place | null;
  spaces: Loaded<{ items: Space[] }>;
  pairs: Loaded<{ items: Pair[] }>;
  waiting: Loaded<Waiting>;
};
const Context = createContext<Spaces | null>(null);

const LAST = "peerloom-space";
const remembered = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};

/**
 * Finds the space of this address. Pages without one, such as the settings, keep the last space,
 * so that the navigation does not change under someone.
 */
export function SpaceProvider({ children }: { children: ReactNode }) {
  const route = useRoute();
  const spaces = useData<{ items: Space[] }>("/spaces");
  const pairs = useData<{ items: Pair[] }>("/pairs");
  const mine = spaces.data?.items;
  const last = remembered();
  const isPair = pairs.data?.items.some((pair) => pair.space_id === last);
  const id =
    route.spaceId ??
    (isPair || mine?.some((one) => one.id === last) ? last : null) ??
    mine?.[0]?.id ??
    null;
  const listed = mine?.find((one) => one.id === id);
  // Pairs are not in the list, and someone may have joined a moment ago.
  const single = useData<Space>(id && mine && !listed ? `/spaces/${id}` : null);
  const found = listed ?? single.data;
  const waiting = useData<Waiting>(found ? `/spaces/${found.id}/waiting` : null);

  const known = found?.id;
  useEffect(() => {
    try {
      if (known) localStorage.setItem(LAST, known);
    } catch {
      // Then the first community is opened next time.
    }
  }, [known]);

  const pair = pairs.data?.items.find((one) => one.space_id === found?.id);
  const space: Place | null = found
    ? {
        ...found,
        api: `/spaces/${found.id}`,
        isPair: found.kind === "pair",
        isOrganiser: found.my_role === "organiser" && found.kind !== "pair",
        ended: pair?.ended ?? false,
        partner: pair?.partner ?? null,
      }
    : null;
  return <Context value={{ space, spaces, pairs, waiting }}>{children}</Context>;
}

export function useSpaces() {
  const found = useContext(Context);
  if (!found) throw new Error("useSpaces needs a SpaceProvider");
  return found;
}

/** The space of this page. Screens that also work without one use `useSpaces().space`. */
export function useSpace(): Place {
  const { space } = useSpaces();
  if (!space) throw new Error("This page needs a space");
  return space;
}

/** Links to every screen of this space. */
export const useLinks = () => linksFor(useContext(Context)?.space?.id ?? null);

/** Draws a page once its space is known, and says so when there is none. */
export function WithSpace({ children }: { children: ReactNode }) {
  const { screen, spaceId } = useRoute();
  const { space, spaces } = useSpaces();
  const single = useData<Space>(spaceId && spaces.data && !space ? `/spaces/${spaceId}` : null);
  if (space || (NEEDS_NO_SPACE.includes(screen) && spaces.data && !spaceId)) return children;
  const error = spaces.error ?? single.error;
  if (error) return <ErrorState error={error} retry={spaces.reload} />;
  return <Skeleton shape="page" />;
}
