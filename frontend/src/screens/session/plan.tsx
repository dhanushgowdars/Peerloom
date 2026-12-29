// The agenda and the notes, which everyone in the session writes together.
import { useState } from "react";
import { changedMeanwhile, useAction } from "../../lib/action";
import { Button, Notice, Refused, say, Section, TextArea } from "../../ui";
import { change, type Part } from "./use";

type Draft = { version: number; agenda?: string; notes?: string };
const FIELDS = { agenda: "Agenda", notes: "Notes and outcomes" } as const;
type Field = keyof typeof FIELDS;

/** What happened is below the fields on a phone, so it is brought into view. */
const toStale = (box: HTMLElement | null) => {
  box?.focus({ preventScroll: true });
  box?.scrollIntoView({ block: "center" });
};

export function Plan({ part, open }: { part: Part; open: boolean }) {
  const { session } = part;
  const [draft, setDraft] = useState<Draft>();
  const { busy, error, run, clear } = useAction();
  const stale = changedMeanwhile(error);

  if (!open)
    return (
      <Section title="What you worked on">
        {!session.agenda && !session.notes && (
          <p className="soft">Nobody wrote an agenda or notes.</p>
        )}
        <dl className="plan-read">
          {(Object.keys(FIELDS) as Field[]).map(
            (field) =>
              session[field] && (
                <div key={field}>
                  <dt>{FIELDS[field]}</dt>
                  <dd>{session[field]}</dd>
                </div>
              ),
          )}
        </dl>
      </Section>
    );

  const edited = (field: Field) =>
    draft?.[field] !== undefined && draft[field] !== (session[field] ?? "");
  const dirty = edited("agenda") || edited("notes");
  const write = (field: Field, text: string) =>
    // What was read when the writing began, so that nobody else's words are lost unseen.
    setDraft((old) => ({ version: session.version, ...old, [field]: text }));
  const drop = () => {
    setDraft(undefined);
    clear();
  };
  async function save(version: number) {
    // Only what I changed is sent, so that the other part stays as someone else wrote it.
    const changes = Object.fromEntries(
      (Object.keys(FIELDS) as Field[])
        .filter(edited)
        .map((field) => [field, draft?.[field]?.trim() || null]),
    );
    if (await run(() => change(part, version, changes))) {
      setDraft(undefined);
      say("Saved for everyone in this session.");
    }
  }
  return (
    <Section title="Plan and notes" aside={<p className="soft">Everyone in this session can read and change them.</p>}>
      <form
        className="plan"
        aria-label="Plan and notes"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft && !busy) void save(stale ? session.version : draft.version);
        }}
      >
        <TextArea
          label={FIELDS.agenda}
          placeholder="What do you want to work on? One line for each step is enough."
          rows={3}
          maxLength={2000}
          value={draft?.agenda ?? session.agenda ?? ""}
          onChange={(event) => write("agenda", event.target.value)}
        />
        <TextArea
          label={FIELDS.notes}
          placeholder="What you found out, links, and what comes next."
          rows={5}
          maxLength={2000}
          value={draft?.notes ?? session.notes ?? ""}
          onChange={(event) => write("notes", event.target.value)}
        />
        {stale ? (
          <div ref={toStale} tabIndex={-1} className="plan-stale" role="alert">
            <Notice tone="warn" title="Someone changed this session while you were writing">
              {(Object.keys(FIELDS) as Field[]).filter(edited).map((field) => (
                <p key={field}>
                  {FIELDS[field]} there now: {session[field] ? <q>{session[field]}</q> : "nothing"}
                </p>
              ))}
              {!dirty && "It says the same as you wrote."}
            </Notice>
            <div className="ui-buttons">
              {dirty && (
                <Button type="submit" busy={busy}>
                  Save mine instead
                </Button>
              )}
              <Button look="soft" onClick={drop}>
                Keep what is there now
              </Button>
            </div>
          </div>
        ) : (
          <Refused error={error} />
        )}
        {dirty && !stale && (
          <div className="ui-buttons">
            <Button type="submit" busy={busy}>
              Save for everyone
            </Button>
            <Button look="text" onClick={drop}>
              Undo my changes
            </Button>
          </div>
        )}
      </form>
    </Section>
  );
}
