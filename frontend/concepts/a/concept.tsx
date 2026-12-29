// Concept A, "Portraits". People lead: large portraits, colour, one decision at a time.
import { type ReactNode, useEffect } from "react";
import { Icon, type IconName } from "../../src/ui/icon";
import { Messages } from "../../src/old/ui";
import { useBoard, WithBoard } from "../data";
import { Portrait } from "../portraits";
import "./base.css";
import "./pages.css";
import { Find } from "./find";
import { Home } from "./home";
import { Landing } from "./landing";
import { Schedule } from "./schedule";

export function Logo() {
  return (
    <span className="logo">
      <svg viewBox="0 0 34 26" width="34" height="26" aria-hidden="true">
        <circle cx="12" cy="13" r="10.5" />
        <path d="M20 3.4a10.5 10.5 0 1 1 0 19.2 14.2 14.2 0 0 0 0-19.2Z" />
      </svg>
      Peerloom
    </span>
  );
}

const TABS: [string, string, IconName][] = [
  ["home", "Home", "home"],
  ["find", "Find people", "find"],
  ["schedule", "Agree a time", "calendar"],
];

function Shell({ page, children }: { page: string; children: ReactNode }) {
  const { board } = useBoard();
  return (
    <>
      <header className="bar">
        <a className="plain" href="#/a/landing">
          <Logo />
        </a>
        <nav className="tabs" aria-label="Main">
          {TABS.map(([key, name, icon]) => (
            <a key={key} href={`#/a/${key}`} aria-current={page === key ? "page" : undefined}>
              <Icon name={icon} />
              <span>{name}</span>
            </a>
          ))}
        </nav>
        <span className="who">
          <span className="who-space">{board.space.name}</span>
          <Portrait
            name={board.user.display_name}
            set="people"
            sample={board.space.is_sample}
            className="face-40"
          />
        </span>
      </header>
      <main className={`page page-${page}`}>{children}</main>
      <Messages />
    </>
  );
}

const Waiting = () => (
  <div className="a-wait" role="status">
    <span className="unseen">Loading…</span>
    <i />
    <i />
    <i />
  </div>
);

export default function Concept({ page }: { page: string }) {
  useEffect(() => {
    scrollTo(0, 0);
  }, [page]);
  return (
    <div className="a">
      {page === "landing" ? (
        <Landing />
      ) : (
        <WithBoard
          waiting={<Waiting />}
          failed={(load) => (
            <div className="a-failed" role="alert">
              <h1>This page could not be loaded</h1>
              <p>{load.error?.message}</p>
              <button type="button" className="go" onClick={() => void load.reload()}>
                Try again
              </button>
            </div>
          )}
        >
          <Shell page={page}>
            {page === "find" ? <Find /> : page === "schedule" ? <Schedule /> : <Home />}
          </Shell>
        </WithBoard>
      )}
    </div>
  );
}
