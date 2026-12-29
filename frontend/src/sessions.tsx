import { useState } from "react";
import { all, get, patch, post } from "./api";
import { AskForm } from "./asking";
import { Reasons } from "./find";
import type { Cancel, Replacement, Session, SkillRef, Space } from "./types";
import { Act, Confirm, Form, LevelField, names, Show, useLoad, When } from "./ui";

function statusText(session: Session): string {
  const ended = new Date(session.ends_at).getTime() <= Date.now();
  switch (session.status) {
    case "confirmed":
      if (!ended) return "Agreed";
      return session.answers_conflict
        ? "Finished. The answers do not agree about whether it took place."
        : "Finished. Waiting for people to say whether it took place.";
    case "completed":
      return "Took place";
    case "cancelled":
      return "Cancelled";
    case "not_held":
      return "Did not take place";
    case "unconfirmed":
      return "Unconfirmed. Nobody settled it within 14 days, so it does not count as completed.";
  }
}

export function SessionsPage({ space }: { space: Space }) {
  const load = (when: string) => () =>
    all<Session>(`/spaces/${space.id}/sessions?when=${when}`);
  const coming = useLoad(load("upcoming"), [space.id]);
  const past = useLoad(load("past"), [space.id]);
  const list = (items: Session[]) =>
    items.length ? (
      <ul>
        {items.map((session) => (
          <li key={session.id}>
            <a href={`#/space/${space.id}/sessions/${session.id}`}>
              {session.i_teach ? "Teach" : "Learn"} {session.skill.name} with{" "}
              {session.i_teach ? names(session.learners) || "nobody" : session.teacher.display_name}
            </a>
            , <When from={session.starts_at} to={session.ends_at} />. {statusText(session)}
            {session.status === "confirmed" && new Date(session.ends_at).getTime() <= Date.now() && (
              <>
                {" "}
                Answer by <When from={session.answer_by} />.
              </>
            )}
          </li>
        ))}
      </ul>
    ) : (
      <p>None.</p>
    );
  return (
    <>
      <h2>Coming sessions</h2>
      <Show of={coming}>{list}</Show>
      <h2>Past and cancelled sessions</h2>
      <Show of={past}>{list}</Show>
    </>
  );
}

export function SessionPage({ space, id }: { space: Space; id: string }) {
  const path = `/spaces/${space.id}/sessions/${id}`;
  const load = useLoad(() => get<Session>(path), [path]);
  // Kept here, because the form below starts afresh with each version.
  const [saved, setSaved] = useState(false);
  return (
    <Show of={load}>
      {(session) => {
        const ended = new Date(session.ends_at).getTime() <= Date.now();
        const started = new Date(session.starts_at).getTime() <= Date.now();
        const agreed = session.status === "confirmed";
        const half = session.other_half;
        return (
          <>
            <h2>
              {session.skill.name}, <When from={session.starts_at} to={session.ends_at} />
            </h2>
            <p role="status">{statusText(session)}</p>
            <ul>
              <li>
                Teacher: {session.teacher.display_name}
                {session.i_teach && " (you)"}
              </li>
              <li>
                Learners: {names(session.learners) || "none"} ({session.learners.length} of{" "}
                {session.seat_count} seats)
              </li>
              {half && (
                <li>
                  This is half of a swap.{" "}
                  <a href={`#/space/${space.id}/sessions/${half.session_id}`}>See the other half</a>
                </li>
              )}
            </ul>
            {half?.decision_needed && (
              <section>
                <p>The other half of this swap was cancelled. Will you still teach this one?</p>
                <Act act={() => post(`${path}/keep`).then(load.reload)}>Yes, keep it</Act>
              </section>
            )}
            {agreed && !ended && (
              <>
                <Edit
                  key={session.version}
                  session={session}
                  path={path}
                  reload={load.reload}
                  onSaved={setSaved}
                />
                <p role="status">{saved && "Plan saved."}</p>
              </>
            )}
            {agreed && !ended && (
              <p>
                After it ends, you each have 14 days to say whether it took place. It counts as
                completed only when the teacher and a learner both say so.
              </p>
            )}
            {!(agreed && !ended) && <Notes session={session} />}
            {agreed && !started && (
              <CancelButton session={session} path={path} reload={load.reload} />
            )}
            {(agreed && ended) || session.my_reflection ? (
              <Reflect session={session} path={path} reload={load.reload} open={agreed} />
            ) : null}
            {session.status === "cancelled" && !session.i_teach && !started && (
              <Replacements space={space} session={session} path={path} />
            )}
          </>
        );
      }}
    </Show>
  );
}

function Notes({ session }: { session: Session }) {
  return (
    <>
      {session.agenda && <p>Agenda: {session.agenda}</p>}
      {session.notes && <p>Shared notes: {session.notes}</p>}
    </>
  );
}

type Part = { session: Session; path: string; reload: () => Promise<void> };

function Edit({
  session,
  path,
  reload,
  onSaved,
}: Part & { onSaved: (saved: boolean) => void }) {
  return (
    <>
      {session.meeting_link && (
        <p>
          <a href={session.meeting_link} rel="noreferrer noopener" target="_blank">
            Open the meeting link on {new URL(session.meeting_link).hostname}
          </a>
        </p>
      )}
      <h3>Plan it together</h3>
      <Form
        label="Save plan"
        keep
        submit={async (v) => {
          onSaved(false);
          await patch(path, {
            version: session.version,
            agenda: v.optional("agenda"),
            notes: v.optional("notes"),
            ...(session.i_teach && {
              meeting_link: v.optional("link"),
              seat_count: v.number("seats"),
            }),
          });
          await reload();
          onSaved(true);
        }}
      >
        <label>
          Agenda
          <textarea name="agenda" maxLength={2000} defaultValue={session.agenda ?? ""} />
        </label>
        <label>
          Shared notes
          <textarea name="notes" maxLength={2000} defaultValue={session.notes ?? ""} />
        </label>
        {session.i_teach && (
          <>
            <label>
              Meeting link (optional)
              <input name="link" type="url" defaultValue={session.meeting_link ?? ""} />
            </label>
            <label>
              Seats. Others in this space can take free ones.
              <input
                name="seats"
                type="number"
                min={Math.max(1, session.learners.length)}
                max={3}
                defaultValue={session.seat_count}
              />
            </label>
          </>
        )}
      </Form>
    </>
  );
}

function CancelButton({ session, path, reload }: Part) {
  const action = session.i_teach || session.learners.length === 1 ? "Cancel" : "Leave";
  return (
    <Confirm
      open={`${action} this session`}
      title={`${action} ${session.skill.name}?`}
      confirm={`${action} ${session.skill.name}`}
      prepare={() => get<Cancel>(`${path}/cancellation-preview`)}
      body={(found) => (
        <>
          <p>
            {found.session_ends
              ? "The session ends for everyone. This cannot be undone."
              : "You give up your seat. The session goes on without you."}
          </p>
          <p>Affected: {names(found.affected) || "nobody else"}.</p>
          {found.other_half_continues && (
            <p>The other half of the swap is not cancelled. Its teacher decides about it.</p>
          )}
        </>
      )}
      act={async (found) => {
        await post(`${path}/cancel`, { version: found.version });
        if (found.session_ends) await reload();
        else location.hash = location.hash.replace(/\/[^/]+$/, "");
      }}
    />
  );
}

function Reflect({ session, path, reload, open }: Part & { open: boolean }) {
  const mine = session.my_reflection;
  return (
    <>
      <h3>What happened</h3>
      {mine && (
        <p>
          You said that it {mine.happened ? "took place" : "did not take place"}.
          {mine.note && ` Your private note: ${mine.note}`}
        </p>
      )}
      {open && (
        <>
          <p>
            It counts as completed when the teacher and a learner both say that it took place.{" "}
            <strong>
              The last moment to answer is <When from={session.answer_by} />.
            </strong>{" "}
            After that it becomes unconfirmed for good. An unconfirmed session does not count as
            completed, does not appear in your connections, and changes no skill level.
          </p>
          <Form
            label={mine ? "Change my answer" : "Save my answer"}
            submit={async (v) => {
              const level = v.number("level");
              await post(`${path}/reflections`, {
                happened: v.text("happened") === "yes",
                note: v.optional("note"),
                ...(level && v.text("happened") === "yes" ? { new_level: level } : {}),
              });
              await reload();
            }}
          >
            <fieldset>
              <legend>Did it take place?</legend>
              <label>
                <input type="radio" name="happened" value="yes" required /> Yes, it took place
              </label>
              <label>
                <input type="radio" name="happened" value="no" /> No, it did not
              </label>
            </fieldset>
            {!session.i_teach && <LevelOrSame skill={session.skill} />}
            <label>
              Private note (only you can read it)
              <textarea name="note" maxLength={2000} defaultValue={mine?.note ?? ""} />
            </label>
          </Form>
        </>
      )}
    </>
  );
}

function LevelOrSame({ skill }: { skill: SkillRef }) {
  return (
    <>
      <p>
        One session does not prove a level. Change yours only if you think that it is true now. It
        is always shown as your own statement, and it is saved to your profile only when the
        session is completed.
      </p>
      <LevelField name="level" label={`My level in ${skill.name} now`} same />
    </>
  );
}

function Replacements(props: { space: Space; session: Session; path: string }) {
  const { space, session, path } = props;
  const found = useLoad(() => get<{ items: Replacement[] }>(`${path}/replacements`), [path]);
  const minutes =
    (new Date(session.ends_at).getTime() - new Date(session.starts_at).getTime()) / 60_000;
  return (
    <>
      <h3>Other ways to learn {session.skill.name}</h3>
      <Show of={found}>
        {({ items }) =>
          items.length ? (
            items.map((item) => (
              <article key={item.kind + item.person.id + item.session_id}>
                <h4>
                  {item.person.display_name}, <When from={item.starts_at} to={item.ends_at} />
                </h4>
                <p>{item.time_changes ? "At a different time" : "At the same time"}</p>
                <Reasons reasons={item.reasons} />
                {item.session_id ? (
                  <Act
                    act={async () => {
                      await post(`/spaces/${space.id}/sessions/${item.session_id}/seats`);
                      location.hash = `#/space/${space.id}/sessions/${item.session_id}`;
                    }}
                  >
                    Take a free seat
                  </Act>
                ) : (
                  <AskForm
                    space={space}
                    to={item.person}
                    skill={session.skill}
                    start={new Date(item.starts_at)}
                    minutes={minutes}
                  />
                )}
              </article>
            ))
          ) : (
            <p>
              Nobody else can teach this now. <a href={`#/space/${space.id}/find`}>Look again</a>{" "}
              later, or for a related skill.
            </p>
          )
        }
      </Show>
    </>
  );
}
