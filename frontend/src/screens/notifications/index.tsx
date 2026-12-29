import { useRef } from "react";
import { useMe } from "../../app/session";
import { linksFor } from "../../app/routes";
import type { Notice } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useData } from "../../lib/data";
import { firstName } from "../../lib/names";
import { clock, dayWord, read, sameDay } from "../../lib/time";
import { Button, EmptyState, Icon, Portrait, Refused, say, Show } from "../../ui";
import { ACHIEVEMENTS } from "../progress/words";
import "./notifications.css";

const ASKS = new Set<Notice["kind"]>(["please_confirm", "request_received", "contact_received"]);

/** What the bell opens. The shell draws the panel around it, with its heading. */
export default function Notifications({ close }: { close: () => void }) {
  const notices = useData<{ items: Notice[]; unread: number }>("/me/notifications");
  const { busy, error, run } = useAction();
  const box = useRef<HTMLDivElement>(null);
  const readAll = async () => {
    if (!(await run(() => post("/me/notifications/read", { ids: null })))) return;
    say("Marked as read.");
    // The button is gone with what it did.
    box.current?.focus();
  };
  return (
    <Show of={notices} small>
      {({ items }) => {
        const fresh = items.filter((one) => !one.read);
        const asked = fresh.filter((one) => ASKS.has(one.kind));
        const told = fresh.filter((one) => !ASKS.has(one.kind));
        const earlier = items.filter((one) => one.read);
        // A session to confirm stays new until it is answered.
        const readable = fresh.some((one) => one.kind !== "please_confirm");
        if (!items.length)
          return (
            <EmptyState small title="Nothing new">
              You see here when someone answers you, or asks you something.
            </EmptyState>
          );
        return (
          <div className="notifications" ref={box} tabIndex={-1}>
            {readable && (
              <Button
                look="text"
                size="s"
                icon="check"
                busy={busy}
                onClick={() => void readAll()}
              >
                Mark all as read
              </Button>
            )}
            <Refused error={error} />
            {asked.length > 0 && <List title="Questions for you" items={asked} close={close} />}
            {told.length > 0 && <List title="New" items={told} close={close} />}
            {fresh.length === 0 && (
              <p className="notifications-none">
                <Icon name="check" size={18} /> You have read everything.
              </p>
            )}
            {earlier.length > 0 && <List title="Earlier" items={earlier} close={close} />}
          </div>
        );
      }}
    </Show>
  );
}

function List(props: { title: string; items: Notice[]; close: () => void }) {
  return (
    <section>
      <h3>{props.title}</h3>
      <ul>
        {props.items.map((one) => (
          <Item key={one.id} of={one} close={props.close} />
        ))}
      </ul>
    </section>
  );
}

function Item({ of, close }: { of: Notice; close: () => void }) {
  const { user } = useMe();
  const { says, act, href } = wordsOf(of);
  const at = read(of.created_at, user.time_zone);
  const today = sameDay(at, read(new Date(), user.time_zone));
  return (
    <li className={of.read ? undefined : `is-new is-${of.kind}`}>
      <a
        href={href}
        onClick={() => {
          // The page behind it matters more: when this fails, the notice only stays new.
          if (!of.read && of.kind !== "please_confirm")
            post("/me/notifications/read", { ids: [of.id] }).catch(() => undefined);
          close();
        }}
      >
        {of.person ? (
          <Portrait of={of.person} size="s" />
        ) : (
          <i className="notifications-mark">
            <Icon
              name={
                of.achievement
                  ? ACHIEVEMENTS[of.achievement].icon
                  : of.kind.startsWith("session")
                    ? "calendar"
                    : "person"
              }
            />
          </i>
        )}
        <span>
          <b>{says}</b>
          <small>{today ? clock(at.minutes) : dayWord(of.created_at, user.time_zone)}</small>
          <u>{act}</u>
        </span>
      </a>
    </li>
  );
}

/** One sentence about what happened, and the one thing to do about it. */
function wordsOf(one: Notice): { says: string; act: string; href: string } {
  const links = linksFor(one.space_id);
  const who = one.person ? firstName(one.person.display_name) : "Someone";
  const skill = one.skill?.name;
  const about = skill ? ` about ${skill}` : "";
  const session = one.subject_id ? links.session(one.subject_id) : links.sessions();
  switch (one.kind) {
    case "request_received":
      return {
        says: `${who} asks for a session${about}`,
        act: "See the request",
        href: links.sessions({ show: "requests" }),
      };
    case "request_accepted":
      return {
        says: `${who} accepted your request${about}`,
        act: "See your sessions",
        href: links.sessions(),
      };
    case "request_declined":
      return {
        says: `${who} declined your request${about}`,
        act: "Find someone else",
        href: links.discover({ skill: one.skill?.id }),
      };
    case "session_cancelled":
      return { says: `${who} cancelled a session${about}`, act: "See the session", href: session };
    case "seat_taken":
      return {
        says: `${who} joined your session${about}`,
        act: "See the session",
        href: session,
      };
    case "please_confirm":
      return {
        says: `Did your session${about} with ${who} take place?`,
        act: "Say what happened",
        href: session,
      };
    case "session_completed":
      return {
        says: `Your session${about} is confirmed`,
        act: "See the session",
        href: session,
      };
    case "contact_received":
      return {
        says: `${who} would like to study with you${skill ? `, for ${skill}` : ""}`,
        act: "See the contact request",
        href: links.connections,
      };
    case "contact_accepted":
      return {
        says: `${who} accepted your contact request`,
        act: "See your connections",
        href: links.connections,
      };
    case "achievement":
      return {
        says: one.achievement
          ? `You reached “${ACHIEVEMENTS[one.achievement].name}”`
          : "You reached something new",
        act: "See your progress",
        href: links.progress,
      };
  }
}
