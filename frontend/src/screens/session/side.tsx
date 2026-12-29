// Beside the plan: who is there, the call, the seats, and the way out.
import { replace } from "../../app/routes";
import { useLinks, useSpace } from "../../app/space";
import { useAction } from "../../lib/action";
import { get, post, Refusal } from "../../lib/api";
import { count, firstName, namesOf } from "../../lib/names";
import type { Cancel, Ref } from "../../types";
import {
  Button,
  ConfirmDialog,
  Form,
  Icon,
  PersonChip,
  Refused,
  say,
  Segmented,
  SubmitButton,
  TextField,
} from "../../ui";
import { CALL_PLACES, callAt, over } from "../sessions/words";
import { change, isHost, type Part } from "./use";

/** How the server calls someone who deleted their account. */
export const LEFT = "Former member";

export function Who({ part }: { part: Part }) {
  const { session, me } = part;
  const links = useLinks();
  const together = session.kind === "together";
  const line = (person: Ref, role: string) => {
    const answer = session.answers.find((one) => one.person_id === person.id);
    const said =
      over(session) && answer
        ? `, says it ${answer.happened ? "took place" : "did not take place"}`
        : "";
    const left = person.display_name === LEFT;
    return (
      <li key={person.id}>
        <PersonChip
          of={person}
          href={left || person.id === me ? undefined : links.person(person.id)}
          text={`${left ? "Has left Peerloom" : `${role}${person.id === me ? ", this is you" : ""}`}${said}`}
        />
      </li>
    );
  };
  return (
    <section>
      <h2>People</h2>
      <ul className="who">
        {line(session.teacher, together ? "Learns" : "Teaches")}
        {session.learners.map((one) => line(one, "Learns"))}
      </ul>
      {!together && session.seat_count > 1 && (
        <p className="soft">
          {session.learners.length} of {count(session.seat_count, "seat")} taken
        </p>
      )}
    </section>
  );
}

/** A room that nobody can guess. It is made here, and nothing is sent to Jitsi. */
export const newRoom = () => `https://meet.jit.si/Peerloom-${crypto.randomUUID().replaceAll("-", "")}`;

export function Call({ part }: { part: Part }) {
  const { session } = part;
  const { error, run } = useAction();
  const { isPair } = useSpace();
  const call = callAt(session.meeting_link, isPair);
  const from = isPair ? CALL_PLACES : `${CALL_PLACES}, or another place that you know`;
  const host = isHost(part);
  const save = (meeting_link: string | null) => change(part, session.version, { meeting_link });
  return (
    <section id="call">
      <h2>The call</h2>
      {call ? (
        <p>
          {call.href ? (
            <>
              The link leads to <b>{call.host}</b>. Only people in this session see it.
            </>
          ) : (
            <>
              The link leads to <b>{call.host}</b>, which cannot be opened from here. Links to{" "}
              {CALL_PLACES} can.
              <code className="side-link">{session.meeting_link}</code>
            </>
          )}
        </p>
      ) : (
        <p>
          {host
            ? "Everyone in this session will see the link that you add."
            : `When ${firstName(session.teacher.display_name)} adds a link, it appears here.`}
        </p>
      )}
      {host && (
        <details key={session.meeting_link} className="side-more">
          <summary>{call ? "Change or remove the link" : "Add a link"}</summary>
          <Form
            key={session.meeting_link}
            keep
            done="Link saved."
            action={(data) => {
              const link = String(data.get("meeting_link") ?? "").trim();
              if (!callAt(link, isPair)?.href)
                throw new Refusal(422, "invalid", "Check the link", [
                  {
                    field: "meeting_link",
                    message: isPair ? `Use an https link from ${CALL_PLACES}` : "Use a full link that begins with https://",
                  },
                ]);
              return save(link);
            }}
          >
            <TextField
              name="meeting_link"
              label="Link to the call"
              hint={`From ${from}`}
              inputMode="url"
              autoComplete="off"
              defaultValue={session.meeting_link ?? ""}
              required
            />
            <div className="ui-buttons">
              <SubmitButton>Save the link</SubmitButton>
              {call && (
                <Button
                  look="text"
                  onClick={async () => {
                    const before = session.meeting_link;
                    if (await run(() => save(null)))
                      say("Link removed.", {
                        undo: () => run(() => change(part, session.version + 1, { meeting_link: before })),
                      });
                  }}
                >
                  Remove
                </Button>
              )}
            </div>
          </Form>
        </details>
      )}
      {host && call?.host === "meet.jit.si" && (
        <p className="soft side-small">
          Jitsi asks the person who opens the room first to sign in there.
        </p>
      )}
      <Refused error={error} />
    </section>
  );
}

export function Seats({ part }: { part: Part }) {
  const { session } = part;
  const { busy, error, run } = useAction();
  const taken = session.learners.length;
  return (
    <section>
      <h2>Seats</h2>
      <p>
        {session.seat_count > taken
          ? `Anyone in this community can take ${session.seat_count - taken === 1 ? "the free seat" : "a free seat"}.`
          : session.seat_count === 3
            ? "All three seats are taken."
            : "With more seats, others in this community can join."}
      </p>
      <Segmented
        label="Number of seats"
        value={String(session.seat_count)}
        onChange={async (seats) => {
          if (busy) return;
          if (await run(() => change(part, session.version, { seat_count: Number(seats) })))
            say(`${count(Number(seats), "seat")} now.`);
        }}
        options={["1", "2", "3"].map((one) => ({
          value: one,
          label: one,
          disabled: Number(one) < taken,
        }))}
      />
      <Refused error={error} />
    </section>
  );
}

export function Leave({ part, look = "soft" }: { part: Part; look?: "soft" | "clear" }) {
  const { session, path, reload } = part;
  const links = useLinks();
  const space = useSpace();
  const ends = isHost(part) || session.learners.length === 1;
  const word = ends ? "Cancel" : "Leave";
  return (
    <ConfirmDialog<Cancel>
      open={(start, busy) => (
        <Button look={look} busy={busy} onClick={start}>
          {word} this session
        </Button>
      )}
      title={`${word} this session?`}
      confirm={`${word} the session`}
      keep="Keep it"
      prepare={() => get<Cancel>(`${path}/cancellation-preview`)}
      body={(found) => (
        <>
          <p>
            {found.session_ends
              ? "It ends for everyone, and this cannot be undone."
              : "You give up your seat. The session goes on without you."}
          </p>
          {found.affected.length > 0 && (
            <p>
              This affects {namesOf(found.affected)}. Peerloom does not pass on a reason, so tell
              them yourself if you can.
            </p>
          )}
          {found.other_half_continues && (
            <p>
              The other half of your swap is not cancelled. Whoever teaches it decides whether it
              still takes place.
            </p>
          )}
        </>
      )}
      act={async (found) => {
        await post(`${space.api}/sessions/${session.id}/cancel`, { version: found.version });
        say(found.session_ends ? "Session cancelled." : "You left the session.");
        // Whoever gives up their seat cannot open the session any more.
        if (isHost(part)) await reload();
        else replace(links.sessions());
      }}
    />
  );
}

export function OtherHalf({ part }: { part: Part }) {
  const links = useLinks();
  const half = part.session.other_half;
  if (!half) return null;
  const now = {
    confirmed: "It is agreed.",
    completed: "It took place.",
    cancelled: "It was cancelled.",
    not_held: "It did not take place.",
    unconfirmed: "Nobody confirmed it in time.",
  }[half.status];
  return (
    <section>
      <h2>Half of a swap</h2>
      <p>In the other half you change places. {now}</p>
      <a className="more" href={links.session(half.session_id)}>
        <Icon name="swap" size={18} /> Open the other half
      </a>
    </section>
  );
}
