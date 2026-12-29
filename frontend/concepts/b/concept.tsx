// Concept B, "Evenings". Time leads: the week is the home page, and people are compared side by side.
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

export const Logo = () => (
  <span className="logo">
    <svg viewBox="0 0 30 24" width="30" height="24" aria-hidden="true">
      <rect className="mine" x="0" y="3" width="20" height="8" rx="4" />
      <rect className="theirs" x="10" y="13" width="20" height="8" rx="4" />
    </svg>
    Peerloom
  </span>
);

const LINKS: [string, string, IconName][] = [
  ["home", "My week", "calendar"],
  ["find", "Find people", "find"],
  ["schedule", "Agree a time", "clock"],
];

function Shell({ page, children }: { page: string; children: ReactNode }) {
  const { board } = useBoard();
  const me = board.space.my_membership_id;
  const waiting = board.requests.filter(
    (one) => one.status === "pending" && one.recipient.id === me,
  ).length;
  return (
    <div className="shell">
      <aside>
        <a className="plain" href="#/b/landing">
          <Logo />
        </a>
        <p className="space-name">
          <Icon name="spaces" />
          {board.space.name}
        </p>
        <nav aria-label="Main">
          {LINKS.map(([key, name, icon]) => (
            <a key={key} href={`#/b/${key}`} aria-current={page === key ? "page" : undefined}>
              <Icon name={icon} />
              {name}
              {key === "home" && waiting > 0 && (
                <span className="count">
                  {waiting}
                  <span className="unseen"> waiting for your answer</span>
                </span>
              )}
            </a>
          ))}
        </nav>
        <div className="mine-skills">
          <h2>You teach</h2>
          <p>
            {board.skills
              .filter((held) => held.direction === "teach")
              .map((held) => held.skill.name)
              .join(", ") || "Nothing yet"}
          </p>
          <h2>You want</h2>
          <p>
            {board.skills
              .filter((held) => held.direction === "learn")
              .map((held) => held.skill.name)
              .join(", ") || "Nothing yet"}
          </p>
        </div>
        <p className="me">
          <Portrait
            name={board.user.display_name}
            set="line"
            sample={board.space.is_sample}
            className="face-36"
          />
          {board.user.display_name}
        </p>
      </aside>
      <main className={`page page-${page}`}>{children}</main>
      <Messages />
    </div>
  );
}

export default function Concept({ page }: { page: string }) {
  useEffect(() => {
    scrollTo(0, 0);
  }, [page]);
  return (
    <div className="b">
      {page === "landing" ? (
        <Landing />
      ) : (
        <WithBoard
          waiting={
            <div className="b-wait" role="status">
              <span className="unseen">Loading…</span>
              <i />
              <i />
            </div>
          }
          failed={(load) => (
            <div className="b-failed" role="alert">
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
