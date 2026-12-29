// The bar and the foot of every page that opens without signing in.
import type { ReactNode } from "react";
import { linksFor } from "../../app/routes";
import { useSession } from "../../app/session";
import { useData } from "../../lib/data";
import { LinkButton, Logo } from "../../ui";
import "./public.css";

const links = linksFor(null);

/** A public demonstration has no accounts, so nothing there may ask for an email or a password. */
export const useGuestsOnly = () =>
  useData<{ guests_only: boolean }>("/demo/scenarios").data?.guests_only ?? false;

/** On a coloured page the bar has no ground of its own. `dark` is for ink and cobalt. */
export function PublicBar(props: { dark?: boolean; children?: ReactNode; here?: "how" | "entry" }) {
  const { me } = useSession();
  const guestsOnly = useGuestsOnly();
  return (
    <header className={props.dark ? "public-bar is-dark" : "public-bar"}>
      <a className="public-logo" href={links.landing} aria-label="Peerloom, first page">
        <Logo />
      </a>
      <nav aria-label="Main">
        {props.children}
        {props.here !== "how" && (
          <a className="public-how" href={links.how}>
            How it works
          </a>
        )}
        {me ? (
          <a className="public-in" href={links.landing}>
            Home
          </a>
        ) : (
          props.here !== "entry" &&
          !guestsOnly && (
            <a className="public-in" href={links.signIn}>
              Sign in
            </a>
          )
        )}
      </nav>
    </header>
  );
}

/** The two ways to begin, or the way back in for someone who is signed in already. */
export function Begin({ dark }: { dark?: boolean }) {
  const { me } = useSession();
  const guestsOnly = useGuestsOnly();
  if (me && !me.guest)
    return (
      <div className="public-begin">
        <LinkButton look={dark ? "butter" : "ink"} href={links.landing}>
          Go to Home
        </LinkButton>
      </div>
    );
  return (
    <div className="public-begin">
      <LinkButton look={dark ? "butter" : "ink"} href={links.guest}>
        Try as guest
      </LinkButton>
      {!guestsOnly && (
        <LinkButton look="clear" href={links.register}>
          Create an account
        </LinkButton>
      )}
    </div>
  );
}

export function PublicFoot() {
  return (
    <footer className="public-foot">
      <Logo />
      <p>Everyone named or drawn on this page is invented.</p>
      <a href={links.privacy}>Privacy</a>
      <a href="https://www.openpeeps.com/" target="_blank" rel="noopener noreferrer">
        Drawings: Open Peeps by Pablo Stanley<span className="unseen"> (opens in a new tab)</span>
      </a>
    </footer>
  );
}
