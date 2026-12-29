import { useState } from "react";
import type { Resource } from "../../contracts";
import { useAction } from "../../lib/action";
import { put, withQuery } from "../../lib/api";
import { useData } from "../../lib/data";
import { count, languageName } from "../../lib/names";
import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  Icon,
  type IconName,
  IconButton,
  Refused,
  say,
  Section,
  Show,
} from "../../ui";
import type { Part } from "./use";

const KINDS: Record<Resource["kind"], [string, IconName]> = {
  video: ["Video", "video"],
  playlist: ["Playlist", "playlist"],
  course: ["Course", "school"],
  article: ["Article", "article"],
  reference: ["Reference", "resources"],
  exercises: ["Exercises", "exercises"],
};
const about = (one: Resource) =>
  `${KINDS[one.kind][0]} by ${one.publisher}, in ${languageName(one.language)}`;
const MOST = 10;

export function SessionResources({ part, open }: { part: Part; open: boolean }) {
  const { path, session } = part;
  const list = useData<{ items: Resource[] }>(`${path}/resources`);
  const [choosing, setChoosing] = useState(false);
  const { busy, error, run } = useAction();
  const items = list.data?.items ?? [];
  const set = (ids: string[]) => put(`${path}/resources`, { resource_ids: ids });
  const without = async (gone: Resource) => {
    const before = items.map((one) => one.id);
    if (await run(() => set(before.filter((id) => id !== gone.id))))
      say("Removed from this session.", { undo: () => run(() => set(before)) });
  };
  if (!open && list.data && !items.length) return null;
  return (
    <Section
      title="Resources"
      aside={
        open &&
        items.length > 0 &&
        items.length < MOST && (
          <Button look="soft" size="s" icon="plus" onClick={() => setChoosing(true)}>
            Add resources
          </Button>
        )
      }
    >
      <Show of={list} small>
        {({ items: all }) =>
          all.length ? (
            <ul className="links">
              {all.map((one) => (
                <li key={one.id}>
                  <a href={one.url} target="_blank" rel="noopener noreferrer">
                    <Icon name={KINDS[one.kind][1]} size={24} />
                    <span>
                      <b>{one.title}</b>
                      <small>{about(one)}</small>
                    </span>
                    <Icon name="outside" size={18} />
                    <span className="unseen">(opens in a new tab)</span>
                  </a>
                  {open && (
                    <IconButton
                      icon="close"
                      label={`Remove ${one.title}`}
                      disabled={busy}
                      onClick={() => void without(one)}
                    />
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="links-none">
              <p>Nothing is attached yet. Choose something that you both open in the session.</p>
              <Button look="soft" icon="plus" onClick={() => setChoosing(true)}>
                Add resources
              </Button>
            </div>
          )
        }
      </Show>
      <Refused error={error} />
      <Dialog
        open={choosing}
        onClose={() => setChoosing(false)}
        title={`Resources for ${session.skill.name}`}
      >
        <Choose
          skillId={session.skill.id}
          chosen={items.map((one) => one.id)}
          save={async (ids) => {
            await set(ids);
            setChoosing(false);
            say("Resources saved for everyone in this session.");
          }}
        />
      </Dialog>
    </Section>
  );
}

function Choose(props: {
  skillId: string;
  chosen: string[];
  save: (ids: string[]) => Promise<void>;
}) {
  const [ids, setIds] = useState(props.chosen);
  const listed = useData<{ items: Resource[] }>(
    withQuery("/resources", { skill_id: props.skillId }),
  );
  const saved = useData<{ items: Resource[] }>("/resources?saved=true");
  const { busy, error, run } = useAction();
  return (
    <Show of={listed} small>
      {({ items }) => {
        const mine = (saved.data?.items ?? []).filter(
          (one) => !items.some((other) => other.id === one.id),
        );
        const all = [...items, ...mine];
        if (!all.length)
          return (
            <EmptyState small title="No checked resource for this skill yet">
              Save one on the page Resources, and it can be chosen here. You can also write a link
              into the notes.
            </EmptyState>
          );
        return (
          <form
            className="choose"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void run(() => props.save(ids));
            }}
          >
            {all.map((one) => (
              <Checkbox
                key={one.id}
                label={one.title}
                hint={`${about(one)}${mine.includes(one) ? `, for ${one.skill.name}. You saved it.` : ""}`}
                checked={ids.includes(one.id)}
                disabled={!ids.includes(one.id) && ids.length >= MOST}
                onChange={(on) =>
                  setIds(on ? [...ids, one.id] : ids.filter((id) => id !== one.id))
                }
              />
            ))}
            {ids.length >= MOST && <p className="soft">Ten is the most for one session.</p>}
            <Refused error={error} />
            <div className="choose-end">
              <Button type="submit" busy={busy}>
                {ids.length ? `Save ${count(ids.length, "resource")}` : "Save without resources"}
              </Button>
            </div>
          </form>
        );
      }}
    </Show>
  );
}
