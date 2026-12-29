// Afterwards: did it take place, a private note, and a new level.
import { useState } from "react";
import type { Progress } from "../../contracts";
import { useMe } from "../../app/session";
import { useLinks } from "../../app/space";
import { useAction } from "../../lib/action";
import { get, post } from "../../lib/api";
import { firstName, LEVELS, namesOf } from "../../lib/names";
import type { Session } from "../../types";
import { Button, Form, LevelMeter, RadioCards, Refused, say, Select, SubmitButton, TextArea } from "../../ui";
import { iTeach, othersIn } from "../sessions/words";
import { Moment } from "../ask/both";
import type { Part } from "./use";

const xpNow = () =>
  get<Progress>("/me/progress").then(
    (progress) => progress.xp,
    () => undefined, // The answer counts, whether or not the points can be read.
  );

/** Do something, and tell what it earned: the difference in my own points, as the server has them. */
async function earning(act: () => Promise<unknown>) {
  const before = await xpNow();
  await act();
  const after = await xpNow();
  return before === undefined || after === undefined ? 0 : after - before;
}

export function Afterwards({ part, onEarned }: { part: Part; onEarned: (xp: number) => void }) {
  const { session, me } = part;
  const mine = session.my_reflection;
  const done = session.status === "completed";
  const [changing, setChanging] = useState(false);
  if (!mine || changing)
    return (
      <Answer
        part={part}
        onEarned={onEarned}
        onDone={() => setChanging(false)}
        onCancel={mine ? () => setChanging(false) : undefined}
      />
    );
  return (
    <div className="said">
      <p>
        You said that it {mine.happened ? "took place" : "did not take place"}
        {mine.new_level ? `, and that your level in ${session.skill.name} is now:` : "."}
      </p>
      {mine.new_level && <LevelMeter level={mine.new_level} />}
      {mine.note && (
        <p>
          Your private note: <q>{mine.note}</q>
        </p>
      )}
      {!done && <Others part={part} onEarned={onEarned} />}
      <Button look="text" onClick={() => setChanging(true)}>
        {!done ? "Change my answer" : iTeach(session, me) ? "Change my note" : "Change my note or level"}
      </Button>
    </div>
  );
}

/** Who still has to answer. For a guest, the invented people can do it now. */
function Others({ part, onEarned }: { part: Part; onEarned: (xp: number) => void }) {
  const { session, me, zone } = part;
  const { guest } = useMe();
  const { busy, error, run } = useAction();
  const waiting = othersIn(session, me).filter(
    (one) => !session.answers.some((answer) => answer.person_id === one.id),
  );
  const names = waiting.map((one) => firstName(one.display_name));
  return (
    <>
      <p>
        {session.answers_conflict
          ? "Your answers do not agree. Talk to each other, and change the one that is wrong."
          : waiting.length
            ? `Now ${namesOf(waiting)} can answer. It counts when a teacher and a learner agree.`.replace(
                "a teacher and a learner agree",
                othersIn(session, me).length === 1 ? "you both agree" : "the teacher and a learner agree",
              )
            : "Everyone has answered."}{" "}
        The last moment is <Moment at={session.answer_by} zone={zone} />.
      </p>
      {guest && waiting.length > 0 && (
        <Button
          look="ink"
          busy={busy}
          onClick={async () => {
            let earned = 0;
            const done = await run(async () => {
              earned = await earning(() =>
                post("/demo/answer", { what: "session", id: session.id }),
              );
            });
            if (!done) return;
            onEarned(earned);
            say(`${names.length === 1 ? `${names[0]} says` : "They say"} that it took place.`);
          }}
        >
          Demo: let {names.length === 1 ? names[0] : "the others"} answer
        </Button>
      )}
      <Refused error={error} />
    </>
  );
}

function Answer(props: {
  part: Part;
  onEarned: (xp: number) => void;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { part, onEarned } = props;
  const { session, path, me, zone } = part;
  const mine = session.my_reflection;
  const done = session.status === "completed";
  const [happened, setHappened] = useState<"yes" | "no" | undefined>(
    mine ? (mine.happened ? "yes" : "no") : done ? "yes" : undefined,
  );
  const links = useLinks();
  return (
    <Form
      className="answer"
      label="Did it take place?"
      keep
      done="Answer saved."
      action={async (data) => {
        const level = Number(data.get("new_level"));
        const yes = happened === "yes";
        const earned = await earning(() =>
          post<Session>(`${path}/reflections`, {
            happened: yes,
            note: String(data.get("note") ?? "").trim() || null,
            ...(yes && level ? { new_level: level } : {}),
          }),
        );
        onEarned(earned);
        props.onDone();
      }}
    >
      {!done && (
        <RadioCards
          legend="Did it take place?"
          columns={2}
          name="happened"
          value={happened}
          onChange={setHappened}
          options={[
            { value: "yes", title: "Yes, it took place" },
            { value: "no", title: "No, it did not" },
          ]}
        />
      )}
      {happened && (
        <div className="answer-more">
          {happened === "yes" && !iTeach(session, me) && (
            <Select
              name="new_level"
              label={`Your level in ${session.skill.name} now`}
              hint="One session does not prove a level. Change it only if you think that it is true."
              defaultValue={mine?.new_level ?? ""}
              options={[
                { value: "", label: "The same as before" },
                ...[1, 2, 3].map((level) => ({ value: level, label: LEVELS[level]! })),
              ]}
            />
          )}
          <TextArea
            name="note"
            label="Private note"
            hint="Only you can read it. For example how it went, and what you want to do next."
            optional
            rows={2}
            maxLength={2000}
            defaultValue={mine?.note ?? ""}
          />
        </div>
      )}
      <div className="ui-buttons">
        {happened && <SubmitButton>Save my answer</SubmitButton>}
        {props.onCancel && (
          <Button look="text" onClick={props.onCancel}>
            Leave it as it is
          </Button>
        )}
      </div>
      {!done && (
        <p className="answer-by">
          You can answer until <Moment at={session.answer_by} zone={zone} />. After that the session
          stays unconfirmed: it does not count as completed, and gives no points.{" "}
          <a href={links.how}>How it counts</a>
        </p>
      )}
    </Form>
  );
}
