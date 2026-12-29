import { type ReactNode, useEffect, useState } from "react";
import { useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks, useSpace } from "../../app/space";
import type { About } from "../../contracts";
import { useAction } from "../../lib/action";
import { post } from "../../lib/api";
import { useData } from "../../lib/data";
import { count, firstName, listOf } from "../../lib/names";
import type { Ref, Session } from "../../types";
import {
  Badge,
  Button,
  Icon,
  LinkButton,
  Panel,
  Portrait,
  Refused,
  say,
  Show,
  Skeleton,
} from "../../ui";
import { BothTimes } from "../ask/both";
import { callAt, iTeach, othersIn, over, started, titleOf } from "../sessions/words";
import { Afterwards } from "./afterwards";
import { Plan } from "./plan";
import { Replacements } from "./replacements";
import { SessionResources } from "./resources";
import { Call, LEFT, Leave, newRoom, OtherHalf, Seats, Who } from "./side";
import { change, isHost, type Part, useNow } from "./use";
import "./session.css";

export default function SessionPage() {
  const { arg } = useRoute();
  const space = useSpace();
  const links = useLinks();
  const zone = useMe().user.time_zone;
  const path = `${space.api}/sessions/${arg}`;
  const load = useData<Session>(path);
  return (
    <>
      <a className="back" href={links.sessions()}>
        <Icon name="back" size={18} /> Sessions
      </a>
      <Show page of={load} waiting={<Skeleton shape="page" />}>
        {(session) => (
          <Whole
            part={{ session, path, me: space.my_membership_id, zone, reload: load.reload }}
          />
        )}
      </Show>
    </>
  );
}

function Whole({ part }: { part: Part }) {
  const { session, me, reload } = part;
  const space = useSpace();
  useNow(); // The state of the page follows the clock.
  const [earned, setEarned] = useState(0);
  const agreed = session.status === "confirmed";
  const ended = over(session);
  const running = agreed && started(session) && !ended;
  const live = agreed && !ended;

  // While it takes place, both write notes. Show what the other one wrote.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => document.hidden || void reload(), 20_000);
    return () => clearInterval(timer);
  }, [running, reload]);

  const canWrite = !space.ended && (agreed || session.status === "completed");
  return (
    <div className="session">
      <Stage part={part} earned={earned} onEarned={setEarned} running={running} />
      <div className="session-cols">
        <div className="session-main">
          {session.status === "cancelled" &&
            !iTeach(session, me) &&
            !started(session) &&
            !space.ended && <Replacements part={part} />}
          {(session.status !== "cancelled" || session.agenda || session.notes) && (
            <Plan part={part} open={canWrite} />
          )}
          {session.status !== "cancelled" && <SessionResources part={part} open={canWrite} />}
        </div>
        <aside className="session-side">
          <Who part={part} />
          {live && !space.ended && <Call part={part} />}
          {live &&
            !space.ended &&
            !space.isPair &&
            !started(session) &&
            isHost(part) &&
            session.kind !== "together" && <Seats part={part} />}
          <OtherHalf part={part} />
          {live && !started(session) && !space.ended && !session.other_half?.decision_needed && (
            <section>
              <p className="soft">
                Afterwards, you each have 14 days to say whether it took place.
              </p>
              <Leave part={part} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

/** The coloured field at the top: what this is, when, and the one thing to do now. */
function Stage(props: {
  part: Part;
  earned: number;
  onEarned: (xp: number) => void;
  running: boolean;
}) {
  const { part, earned, onEarned, running } = props;
  const { session, me, zone } = part;
  const space = useSpace();
  const links = useLinks();
  const others = othersIn(session, me);
  const [other] = others;
  const alone = others.length === 1 && other?.display_name !== LEFT;
  // The clock of the other person matters only while there is something to come to.
  const live = session.status === "confirmed" && !over(session);
  const about = useData<Ref & { about?: About | null }>(
    live && alone && other ? `${space.api}/members/${other.id}` : null,
  );
  const decide = Boolean(session.other_half?.decision_needed) && !space.ended;
  const settle = session.status === "confirmed" && over(session);
  const names = listOf(others.map((one) => firstName(one.display_name)));

  let tone: "cobalt" | "blossom" | "mint" | "well" = "well";
  let word: ReactNode;
  let body: ReactNode;
  if (decide) {
    tone = "blossom";
    word = "Waits for your decision";
    body = <Decide part={part} names={names} />;
  } else if (live) {
    tone = "cobalt";
    word = running ? "Now" : "Agreed";
    body = <Join part={part} running={running} />;
  } else if (settle) {
    tone = session.my_reflection || space.ended ? "well" : "blossom";
    word = session.answers_conflict
      ? "The answers do not agree"
      : session.my_reflection
        ? others.length === 1
          ? `Waiting for ${names}`
          : "Waiting for the others"
        : "Finished";
    body = space.ended ? (
      <p>Nobody settled whether it took place.</p>
    ) : (
      <Afterwards part={part} onEarned={onEarned} />
    );
  } else if (session.status === "completed") {
    tone = "mint";
    word = "Took place";
    body = (
      <>
        {earned > 0 && (
          <p className="earned" role="status">
            <b>You earned {earned} XP.</b> <a href={links.progress}>See your progress</a>
          </p>
        )}
        {space.ended ? null : <Afterwards part={part} onEarned={onEarned} />}
      </>
    );
  } else {
    const said = {
      cancelled: [
        "Cancelled",
        `This session was cancelled${started(session) ? "" : ", and the time is free again"}.`,
      ],
      not_held: ["Did not take place", "Everyone who answered said that it did not take place."],
      unconfirmed: [
        "Never confirmed",
        "Nobody settled within 14 days whether it took place. It does not count as completed.",
      ],
      confirmed: ["", ""],
      completed: ["", ""],
    }[session.status];
    word = said[0];
    body = (
      <>
        <p>{said[1]}</p>
        {!space.ended && other && alone && !iTeach(session, me) && (
          <LinkButton
            look="soft"
            href={links.ask(other.id, {
              skill: session.skill.id,
              kind: session.kind === "together" ? "together" : "teach",
            })}
          >
            Agree a new time with {firstName(other.display_name)}
          </LinkButton>
        )}
      </>
    );
  }
  return (
    <Panel tone={tone} className={`stage is-${tone}-stage`} label="This session">
      <div className="stage-words">
        <p className="stage-state" role="status">
          <Badge tone={running ? "butter" : "plain"}>{word}</Badge>
        </p>
        <h1>{titleOf(session, me)}</h1>
        <BothTimes
          from={session.starts_at}
          to={session.ends_at}
          zone={zone}
          other={
            about.data && other
              ? { name: firstName(other.display_name), zone: about.data.about?.time_zone }
              : undefined
          }
        />
        {space.ended && (
          <p>
            This pair has ended, so you can read this session, but not change it.
          </p>
        )}
        <div className="stage-body">{body}</div>
      </div>
      <div className={others.length > 1 ? "stage-who is-many" : "stage-who"}>
        {others.slice(0, 3).map((one) => (
          <Portrait key={one.id} of={one} size="fill" shape="bare" />
        ))}
      </div>
    </Panel>
  );
}

function Join({ part, running }: { part: Part; running: boolean }) {
  const { session } = part;
  const space = useSpace();
  const call = callAt(session.meeting_link, space.isPair);
  const host = isHost(part);
  const { busy, error, run } = useAction();
  if (space.ended) return null;
  const left = Math.ceil((new Date(session.ends_at).getTime() - Date.now()) / 60_000);
  if (call?.href)
    return (
      <>
        <LinkButton look="butter" icon="video" href={call.href} outside className="stage-join">
          Join the call
        </LinkButton>
        <p className="stage-small">
          {running
            ? `${count(left, "minute")} left. Write what you find out into the notes below.`
            : `On ${call.host}`}
        </p>
      </>
    );
  const goTo = (place: string, field: string) => {
    const part = document.querySelector(place);
    part?.querySelector("details")?.setAttribute("open", "");
    part?.scrollIntoView({ block: "center" });
    part?.querySelector<HTMLElement>(field)?.focus({ preventScroll: true });
  };
  const teacher = firstName(session.teacher.display_name);
  return (
    <>
      <p>
        {call
          ? "The link of this session cannot be opened from here."
          : host
            ? `There is no link to a call yet, and only you can add one.`
            : `There is no link to a call yet. Only ${teacher} can add one.`}
      </p>
      <div className="ui-buttons">
        {host ? (
          <>
            {!call && (
              <Button
                look="butter"
                icon="video"
                busy={busy}
                onClick={async () => {
                  if (await run(() => change(part, session.version, { meeting_link: newRoom() })))
                    say("Room made. Everyone in this session has the link.");
                }}
              >
                Make a Jitsi room
              </Button>
            )}
            <Button look="clear" onClick={() => goTo("#call", "input")}>
              Use a link of your own
            </Button>
          </>
        ) : (
          <Button look="butter" onClick={() => goTo(".plan", "textarea")}>
            Write the agenda
          </Button>
        )}
      </div>
      <Refused error={error} />
    </>
  );
}

function Decide({ part, names }: { part: Part; names: string }) {
  const { session, path } = part;
  const { busy, error, run } = useAction();
  return (
    <>
      <p className="stage-ask">
        The other half of your swap was cancelled. Will you still teach {names} {session.skill.name}?
      </p>
      <div className="ui-buttons">
        <Button
          busy={busy}
          onClick={async () => {
            if (await run(() => post(`${path}/keep`))) say("Session kept.");
          }}
        >
          Yes, keep it
        </Button>
        <Leave part={part} />
      </div>
      <Refused error={error} />
    </>
  );
}
