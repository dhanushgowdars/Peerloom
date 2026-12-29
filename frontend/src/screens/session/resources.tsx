import { useState } from "react";
import type { Resource, Video } from "../../contracts";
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
  IconButton,
  Refused,
  say,
  Section,
  Show,
  Skeleton,
} from "../../ui";
import { KIND } from "../resources/facts";
import { MOST_VIDEOS, videoName, YouTubeMark } from "../resources/videos";
import type { Part } from "./use";
import "./resources.css";

const about = (one: Resource) =>
  `${KIND[one.kind][0]} by ${one.publisher}, in ${languageName(one.language)}`;
const aboutVideo = (one: Video) =>
  `${one.kind === "playlist" ? "Playlist" : "Video"}${one.channel ? ` by ${one.channel}` : ""}`;
const MOST = 10;

type Attached = { lessons: string[]; videos: string[] };

/** Lessons that Peerloom checked, and videos that someone found. Both stay in their own list. */
export function SessionResources({ part, open }: { part: Part; open: boolean }) {
  const { path, session } = part;
  const list = useData<{ items: Resource[] }>(`${path}/resources`);
  const found = useData<{ items: Video[] }>(`${path}/videos`);
  const [choosing, setChoosing] = useState(false);
  const { busy, error, run } = useAction();
  const lessons = list.data?.items ?? [];
  const videos = found.data?.items ?? [];
  const number = lessons.length + videos.length;
  const ids = (all: { id: string }[]) => all.map((one) => one.id);
  const setLessons = (next: string[]) => put(`${path}/resources`, { resource_ids: next });
  const setVideos = (next: string[]) => put(`${path}/videos`, { video_ids: next });
  const without = async (id: string, before: string[], set: (next: string[]) => Promise<unknown>) => {
    if (await run(() => set(before.filter((one) => one !== id))))
      say("Removed from this session.", { undo: () => run(() => set(before)) });
  };
  const remove = (name: string, act: () => Promise<void>) =>
    open && (
      <IconButton
        icon="close"
        label={`Remove ${name}`}
        disabled={busy}
        onClick={() => void act()}
      />
    );
  if (!open && list.data && found.data && !number) return null;
  return (
    <Section
      title="Resources"
      aside={
        open &&
        number > 0 &&
        (lessons.length < MOST || videos.length < MOST_VIDEOS) && (
          <Button look="soft" size="s" icon="plus" onClick={() => setChoosing(true)}>
            Add resources
          </Button>
        )
      }
    >
      <Show of={list} small>
        {() =>
          number ? (
            <>
              {lessons.length > 0 && (
                <>
                  <h3 className="links-from">Checked by Peerloom</h3>
                  <ul className="links">
                    {lessons.map((one) => (
                      <li key={one.id}>
                        <a href={one.url} target="_blank" rel="noopener noreferrer">
                          <Icon name={KIND[one.kind][1]} size={24} />
                          <span>
                            <b>{one.title}</b>
                            <small>{about(one)}</small>
                          </span>
                          <Icon name="outside" size={18} />
                          <span className="unseen">(opens in a new tab)</span>
                        </a>
                        {remove(one.title, () => without(one.id, ids(lessons), setLessons))}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {videos.length > 0 && (
                <>
                  <h3 className="links-from">From YouTube, not reviewed</h3>
                  <ul className="links">
                    {videos.map((one) => (
                      <li key={one.id}>
                        <a href={one.url} target="_blank" rel="noopener noreferrer">
                          <YouTubeMark height={17} />
                          <span>
                            <b>{videoName(one)}</b>
                            <small>{aboutVideo(one)}</small>
                          </span>
                          <Icon name="outside" size={18} />
                          <span className="unseen">(opens on YouTube in a new tab)</span>
                        </a>
                        {remove(videoName(one), () => without(one.id, ids(videos), setVideos))}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : found.loading ? (
            <Skeleton />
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
      <Refused error={found.data ? error : (found.error ?? error)} />
      <Dialog
        open={choosing}
        onClose={() => setChoosing(false)}
        title={`Resources for ${session.skill.name}`}
      >
        <Choose
          skillId={session.skill.id}
          chosen={{ lessons: ids(lessons), videos: ids(videos) }}
          attached={videos}
          save={async (next) => {
            if (next.lessons.join() !== ids(lessons).join()) await setLessons(next.lessons);
            if (next.videos.join() !== ids(videos).join()) await setVideos(next.videos);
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
  chosen: Attached;
  /** Videos that are here already. Someone else may have saved them. */
  attached: Video[];
  save: (next: Attached) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(props.chosen);
  const listed = useData<{ items: Resource[] }>(
    withQuery("/resources", { skill_id: props.skillId }),
  );
  const saved = useData<{ items: Resource[] }>("/resources?saved=true");
  const kept = useData<{ items: Video[] }>("/videos/mine");
  const { busy, error, run } = useAction();
  const box = (part: keyof Attached, id: string, most: number) => ({
    checked: chosen[part].includes(id),
    disabled: !chosen[part].includes(id) && chosen[part].length >= most,
    onChange: (on: boolean) =>
      setChosen({
        ...chosen,
        [part]: on ? [...chosen[part], id] : chosen[part].filter((one) => one !== id),
      }),
  });
  const number = chosen.lessons.length + chosen.videos.length;
  return (
    <Show of={listed} small>
      {({ items }) => {
        const mine = (saved.data?.items ?? []).filter(
          (one) => !items.some((other) => other.id === one.id),
        );
        const all = [...items, ...mine];
        const videos = [
          ...props.attached,
          ...(kept.data?.items ?? []).filter(
            (one) => one.saved && !props.attached.some((other) => other.id === one.id),
          ),
        ];
        if (!all.length && !videos.length)
          return (
            <EmptyState small title="No checked resource for this skill yet">
              Save a lesson or a video on the page Resources, and it can be chosen here. You can
              also write a link into the notes.
            </EmptyState>
          );
        return (
          <form
            className="choose"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void run(() => props.save(chosen));
            }}
          >
            {all.length > 0 && <h3>Checked by Peerloom</h3>}
            {all.map((one) => (
              <Checkbox
                key={one.id}
                label={one.title}
                hint={`${about(one)}${mine.includes(one) ? `, for ${one.skill.name}. You saved it.` : ""}`}
                {...box("lessons", one.id, MOST)}
              />
            ))}
            <h3>
              <a href="https://www.youtube.com/" target="_blank" rel="noopener noreferrer">
                <YouTubeMark height={17} />
                <span className="unseen"> (opens in a new tab)</span>
              </a>{" "}
              Saved from YouTube, not reviewed
            </h3>
            {videos.map((one) => (
              <Checkbox
                key={one.id}
                label={videoName(one)}
                hint={aboutVideo(one)}
                {...box("videos", one.id, MOST_VIDEOS)}
              />
            ))}
            {!videos.length && (
              <p className="soft">
                Nothing yet. Search for a video on the page Resources and save it.
              </p>
            )}
            {(chosen.lessons.length >= MOST || chosen.videos.length >= MOST_VIDEOS) && (
              <p className="soft">Ten lessons and ten videos are the most for one session.</p>
            )}
            <Refused error={error} />
            <div className="choose-end">
              <Button type="submit" busy={busy}>
                {number ? `Save ${count(number, "resource")}` : "Save without resources"}
              </Button>
            </div>
          </form>
        );
      }}
    </Show>
  );
}
