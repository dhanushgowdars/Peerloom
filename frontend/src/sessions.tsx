import { all, get, patch, post } from "./api";
import { AskForm } from "./asking";
import { Icon } from "./icons";
import { Reasons } from "./reasons";
import type { Cancel, Ref, Replacement, Session, SkillRef, Space } from "./types";
import {
  Act,
  Confirm,
  count,
  DayBlock,
  Empty,
  Form,
  HERE,
  LevelField,
  names,
  PageHead,
  say,
  Show,
  useLoad,
  When,
  zoneName,
} from "./ui";
import { PersonSwatch, Thread, type ThreadState } from "./weave";

const over = (session: Session) => new Date(session.ends_at).getTime() <= Date.now();

function statusText(session: Session): string {
  switch (session.status) {
    case "confirmed":
      if (!over(session)) return "Agreed";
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

const THREADS: Record<Session["status"], ThreadState> = {
  confirmed: "confirmed",
  completed: "completed",
  cancelled: "cancelled",
  not_held: "cancelled",
  unconfirmed: "loose",
};
const thread = (session: Session): ThreadState =>
  session.status === "confirmed" && over(session) ? "loose" : THREADS[session.status];

export function SessionsPage({ space }: { space: Space }) {
  const load = (when: string) => () => all<Session>(`/spaces/${space.id}/sessions?when=${when}`);
  const coming = useLoad(load("upcoming"), [space.id]);
  const past = useLoad(load("past"), [space.id]);
  const rows = (items: Session[]) => (
    <ul className="rows">
      {items.map((session) => (
        <li key={session.id} className="session-row">
          <DayBlock at={session.starts_at} />
          <div>
            <h3>
              <a href={`#/space/${space.id}/sessions/${session.id}`}>
                {session.i_teach ? "Teach" : "Learn"} {session.skill.name} with{" "}
                {session.i_teach
                  ? names(session.learners) || "nobody"
                  : session.teacher.display_name}
              </a>
            </h3>
            <p className="soft">
              <When from={session.starts_at} to={session.ends_at} />
            </p>
            <p className="status">
              <Thread state={thread(session)} /> <span>{statusText(session)}</span>
            </p>
            {session.other_half?.decision_needed && (
              <p>The other half of this swap was cancelled. Decide whether to keep this one.</p>
            )}
            {session.status === "confirmed" && over(session) && (
              <p>
                {session.my_reflection ? "You have answered. Others can answer" : "Answer"} by{" "}
                <When from={session.answer_by} />.
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <PageHead title="Sessions">
        <p className="soft">Times are in {zoneName(HERE)}.</p>
      </PageHead>
      <Show of={past}>
        {(items) => {
          const open = items.filter((session) => session.status === "confirmed" && over(session));
          return (
            open.length > 0 && (
              <section>
                <h2>Did these take place?</h2>
                {rows(open)}
              </section>
            )
          );
        }}
      </Show>
      <section>
        <h2>Coming sessions</h2>
        <Show of={coming}>
          {(items) =>
            items.length ? (
              rows(items)
            ) : (
              <Empty title="No sessions are planned.">
                <a href={`#/space/${space.id}/find`}>Find someone to learn from</a>
              </Empty>
            )
          }
        </Show>
      </section>
      {past.data && (
        <section>
          <h2>Past and cancelled sessions</h2>
          {(() => {
            const settled = past.data.filter(
              (session) => !(session.status === "confirmed" && over(session)),
            );
            return settled.length ? rows(settled) : <Empty title="None yet." />;
          })()}
        </section>
      )}
    </>
  );
}

export function SessionPage({ space, id }: { space: Space; id: string }) {
  const path = `/spaces/${space.id}/sessions/${id}`;
  const load = useLoad(() => get<Session>(path), [path]);
  return (
    <>
      <p className="crumb">
        <a href={`#/space/${space.id}/sessions`}>
          <Icon name="back" size={18} /> Sessions
        </a>
      </p>
      <Show of={load}>
        {(session) => <Detail space={space} session={session} path={path} reload={load.reload} />}
      </Show>
    </>
  );
}

type Part = { session: Session; path: string; reload: () => Promise<void> };

function Detail({ space, session, path, reload }: Part & { space: Space }) {
  const ended = over(session);
  const started = new Date(session.starts_at).getTime() <= Date.now();
  const agreed = session.status === "confirmed";
  const half = session.other_half;
  return (
    <>
      <div className="session-head">
        <h1>
          {session.skill.name}, <When from={session.starts_at} to={session.ends_at} />
        </h1>
        <p className="soft">Times are in {zoneName(HERE)}.</p>
        <div className="status big" role="status">
          {/* A new key when it changes, so that the thread is drawn once more. */}
          <Thread key={thread(session)} state={thread(session)} width={200} />
          <span>{statusText(session)}</span>
        </div>
      </div>
      {half?.decision_needed && (
        <section className="note change">
          <Icon name="warn" />
          <div>
            <p>The other half of this swap was cancelled. Will you still teach this one?</p>
            <Act
              act={() =>
                post(`${path}/keep`).then(() => {
                  say("Session kept.");
                  return reload();
                })
              }
            >
              Yes, keep it
            </Act>
          </div>
        </section>
      )}
      <div className="session-cols">
        <div>
          {(agreed && ended) || session.my_reflection ? (
            <Reflect session={session} path={path} reload={reload} open={agreed} />
          ) : null}
          {session.status === "cancelled" && !session.i_teach && !started && (
            <Replacements space={space} session={session} path={path} />
          )}
          {agreed && !ended ? (
            <Plan key={session.version} session={session} path={path} reload={reload} />
          ) : (
            <Notes session={session} />
          )}
        </div>
        <aside className="session-side">
          <Who space={space} session={session} />
          {half && (
            <p>
              This is half of a swap.{" "}
              <a href={`#/space/${space.id}/sessions/${half.session_id}`}>See the other half</a>
            </p>
          )}
          {agreed && !ended && (
            <p className="soft">
              After it ends, you each have 14 days to say whether it took place. It counts as
              completed only when the teacher and a learner both say so.
            </p>
          )}
          {agreed && !started && <CancelButton session={session} path={path} reload={reload} />}
        </aside>
      </div>
    </>
  );
}

function Who({ space, session }: { space: Space; session: Session }) {
  const one = (person: Ref, role: string) => (
    <li key={role + person.id}>
      <PersonSwatch person={person} size={40} />
      <span>
        {person.display_name === "Former member" ? (
          <b>{person.display_name}</b>
        ) : (
          <a href={`#/space/${space.id}/people/${person.id}`}>{person.display_name}</a>
        )}
        <small className="soft">
          {role}
          {person.id === space.my_membership_id && ", you"}
        </small>
      </span>
    </li>
  );
  return (
    <section>
      <h2>Who is in it</h2>
      <ul className="who">
        {one(session.teacher, "Teacher")}
        {session.learners.map((person) => one(person, "Learner"))}
      </ul>
      <p className="soft">
        {session.learners.length} of {count(session.seat_count, "seat")} taken
      </p>
    </section>
  );
}

function Notes({ session }: { session: Session }) {
  if (!session.agenda && !session.notes) return null;
  return (
    <section>
      <h2>The plan</h2>
      <dl className="notes">
        {session.agenda && (
          <div>
            <dt>Agenda</dt>
            <dd>{session.agenda}</dd>
          </div>
        )}
        {session.notes && (
          <div>
            <dt>Shared notes</dt>
            <dd>{session.notes}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function Plan({ session, path, reload }: Part) {
  return (
    <section>
      <h2>Plan it together</h2>
      <p className="soft">Everyone in this session can read and change this.</p>
      {session.meeting_link && (
        <a
          className="btn quiet meeting"
          href={session.meeting_link}
          rel="noreferrer noopener"
          target="_blank"
        >
          <Icon name="outside" size={18} />
          Open the meeting link on {new URL(session.meeting_link).hostname}
        </a>
      )}
      <Form
        label="Save plan"
        done="Plan saved."
        keep
        className="form wide"
        submit={async (v) => {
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
          <div className="row">
            <label>
              Meeting link (optional)
              <small>Shown only to people in this session.</small>
              <input name="link" type="url" defaultValue={session.meeting_link ?? ""} />
            </label>
            <label>
              Seats
              <small>Others in this space can take free ones.</small>
              <input
                name="seats"
                type="number"
                min={Math.max(1, session.learners.length)}
                max={3}
                required
                defaultValue={session.seat_count}
              />
            </label>
          </div>
        )}
      </Form>
    </section>
  );
}

function CancelButton({ session, path, reload }: Part) {
  const action = session.i_teach || session.learners.length === 1 ? "Cancel" : "Leave";
  return (
    <Confirm
      kind="danger"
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
    <section className={open && !mine ? "panel" : undefined}>
      <h2>What happened</h2>
      {mine && (
        <>
          <p>You said that it {mine.happened ? "took place" : "did not take place"}.</p>
          {mine.note && (
            <blockquote>
              {mine.note} <small className="soft">(your private note)</small>
            </blockquote>
          )}
        </>
      )}
      {open && (
        <>
          <p>
            It counts as completed when the teacher and a learner both say that it took place.{" "}
            <strong>
              The last moment to answer is <When from={session.answer_by} />.
            </strong>
          </p>
          <p className="soft">
            After that it becomes unconfirmed for good. An unconfirmed session does not count as
            completed, does not appear in your connections, and changes no skill level.
          </p>
          <Form
            label={mine ? "Change my answer" : "Save my answer"}
            done="Answer saved."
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
            <fieldset className="big-choices">
              <legend>Did it take place?</legend>
              <label className="choice">
                <input type="radio" name="happened" value="yes" required />
                Yes, it took place
              </label>
              <label className="choice">
                <input type="radio" name="happened" value="no" />
                No, it did not
              </label>
            </fieldset>
            {!session.i_teach && <LevelOrSame skill={session.skill} />}
            <label>
              Private note (optional)
              <small>Only you can read it.</small>
              <textarea name="note" maxLength={2000} defaultValue={mine?.note ?? ""} />
            </label>
          </Form>
        </>
      )}
    </section>
  );
}

function LevelOrSame({ skill }: { skill: SkillRef }) {
  return (
    <div>
      <LevelField name="level" label={`My level in ${skill.name} now`} same />
      <p className="hint">
        One session does not prove a level. Change yours only if you think that it is true now. It
        is always shown as your own statement, and it is saved to your profile only when the session
        is completed.
      </p>
    </div>
  );
}

function Replacements(props: { space: Space; session: Session; path: string }) {
  const { space, session, path } = props;
  const found = useLoad(() => get<{ items: Replacement[] }>(`${path}/replacements`), [path]);
  const minutes =
    (new Date(session.ends_at).getTime() - new Date(session.starts_at).getTime()) / 60_000;
  return (
    <section>
      <h2>Other ways to learn {session.skill.name}</h2>
      <Show of={found}>
        {({ items }) =>
          items.length ? (
            items.map((item) => (
              <article key={item.kind + item.person.id + item.session_id} className="suggestion">
                <PersonSwatch person={item.person} size={48} />
                <div>
                  <h3>
                    {item.person.display_name}, <When from={item.starts_at} to={item.ends_at} />
                  </h3>
                  <p>
                    <span className="tag plain">
                      {item.time_changes ? "At a different time" : "At the same time"}
                    </span>
                  </p>
                  <Reasons reasons={item.reasons} />
                  {item.session_id ? (
                    <Act
                      kind="main"
                      act={async () => {
                        await post(`/spaces/${space.id}/sessions/${item.session_id}/seats`);
                        say("Seat taken.");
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
                </div>
              </article>
            ))
          ) : (
            <Empty title="Nobody else can teach this now.">
              <p>
                <a href={`#/space/${space.id}/find/${session.skill.id}`}>Look again</a> later, or
                for a related skill.
              </p>
            </Empty>
          )
        }
      </Show>
    </section>
  );
}
