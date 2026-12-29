// Who is signed in.
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import type { Guest } from "../contracts";
import { asRefusal, get, keepToken, post, whenSignedOut } from "../lib/api";
import { forgetAll } from "../lib/data";
import type { SignedIn, User } from "../types";
import { go, readRoute } from "./routes";

type State = { user: User; guest: Guest | null } | null;
type Session = {
  /** Undefined while it is not known yet, and null when nobody is signed in. */
  me: State | undefined;
  /** Why Peerloom could not start. */
  failed: string;
  /** Take the answer of registering, signing in or entering as a guest, and go on. */
  enter: (answer: SignedIn, to?: string) => void;
  /** After the name, the zone or the portrait changed. */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  /** The account is gone already, so there is nothing to sign out of. */
  forget: () => void;
};
const Context = createContext<Session | null>(null);

/** Whether someone was signed in here before. Only a hint for what to draw first. */
const HINT = "peerloom-returning";
export function returning(is?: boolean) {
  try {
    if (is) localStorage.setItem(HINT, "yes");
    else if (is === false) localStorage.removeItem(HINT);
    return localStorage.getItem(HINT) !== null;
  } catch {
    return true; // The browser keeps nothing, so wait for the answer.
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<State>();
  const [failed, setFailed] = useState("");
  const actions = useMemo(() => {
    const take = (answer: SignedIn) => {
      const { user, guest = null } = keepToken(answer);
      returning(true);
      setMe({ user, guest });
    };
    const forget = () => {
      returning(false);
      setMe(null);
      forgetAll(false);
    };
    return {
      take,
      forget,
      enter(answer: SignedIn, to?: string) {
        take(answer);
        forgetAll(true);
        // Any other address was asked for before signing in, so it is opened now.
        const { screen } = readRoute(location.hash);
        if (to) go(to);
        else if (screen === "entry" || screen === "guest") go("#/");
      },
      refresh: async () => take(await get<SignedIn>("/me")),
      async signOut() {
        await post("/auth/sign-out");
        go("#/"); // The next person here starts at the beginning.
        forget();
      },
    };
  }, []);
  useEffect(() => {
    whenSignedOut(actions.forget);
    get<SignedIn>("/me").then(actions.take, (error) => {
      const refusal = asRefusal(error);
      if (refusal.code === "not_signed_in") actions.forget();
      else setFailed(refusal.message);
    });
  }, [actions]);
  const { take, ...rest } = actions;
  return <Context value={{ me, failed, ...rest }}>{children}</Context>;
}

export function useSession() {
  const found = useContext(Context);
  if (!found) throw new Error("useSession needs a SessionProvider");
  return found;
}

/** The person who is signed in. For every screen behind the sign-in. */
export function useMe() {
  const { me } = useSession();
  if (!me) throw new Error("Nobody is signed in");
  return me;
}
