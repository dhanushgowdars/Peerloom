// What YouTube found. Its words, pictures and order stay as YouTube gives them, and nobody at
// Peerloom reviewed any of it.
import { useState } from "react";
import { useMe } from "../../app/session";
import { useSpaces } from "../../app/space";
import type { Video } from "../../contracts";
import { useAction } from "../../lib/action";
import { get, put, Refusal } from "../../lib/api";
import { useAll } from "../../lib/data";
import { count, languageName } from "../../lib/names";
import { dayName, read } from "../../lib/time";
import type { Session } from "../../types";
import {
  Button,
  Dialog,
  EmptyState,
  Icon,
  Refused,
  Row,
  Rows,
  say,
  Show,
  Skeleton,
  When,
} from "../../ui";
import { over, titleOf } from "../sessions/words";
import "./videos.css";

export const MOST_VIDEOS = 10;
export const videoName = (one: Video) => one.title ?? `A ${one.kind} on YouTube`;

/** The mark of YouTube. It stands inside or beside a link to YouTube. */
export const YouTubeMark = ({ height = 20 }: { height?: number }) => (
  <img
    className="videos-mark"
    src="/youtube.svg"
    alt="YouTube"
    height={height}
    width={Math.round(height * 1.4275)}
  />
);

/** "1:05:09", as on YouTube. */
function length(seconds: number) {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (number: number) => String(number).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

function Picture({ of }: { of: Video }) {
  const [failed, setFailed] = useState<string>();
  const shown = of.thumbnail_url && of.thumbnail_url !== failed;
  return (
    <span className="videos-picture">
      {shown ? (
        <img
          src={of.thumbnail_url ?? undefined}
          alt=""
          width={320}
          height={180}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(of.thumbnail_url ?? undefined)}
        />
      ) : (
        <Icon name={of.kind === "playlist" ? "playlist" : "play"} size={36} />
      )}
    </span>
  );
}

export function VideoFacts({ of }: { of: Video }) {
  const zone = useMe().user.time_zone;
  return (
    <ul className="videos-facts">
      <li>{of.kind === "playlist" ? "Playlist" : "Video"}</li>
      {of.seconds != null && (
        <li>
          <span className="unseen">Length </span>
          {length(of.seconds)}
        </li>
      )}
      {of.videos_inside != null && <li>{count(of.videos_inside, "video")}</li>}
      {of.published_at && (
        <li>
          {dayName(read(of.published_at, zone), { day: "numeric", month: "short", year: "numeric" })}
        </li>
      )}
      {of.language && <li>{languageName(of.language.split("-")[0] ?? of.language)}</li>}
    </ul>
  );
}

export function Videos(props: {
  items: Video[];
  label: string;
  /** For a list that is not read again by itself. */
  changed?: (one: Video) => void;
}) {
  const { items, label, changed } = props;
  return (
    <ul className="videos" aria-label={label}>
      {items.map((one) => (
        <VideoCard key={one.id} of={one} changed={changed} />
      ))}
    </ul>
  );
}

function VideoCard({ of, changed }: { of: Video; changed?: (one: Video) => void }) {
  const { space } = useSpaces();
  const { busy, error, run } = useAction();
  const [adding, setAdding] = useState(false);
  const name = videoName(of);
  const mark = async (next: { saved?: boolean; finished?: boolean }, words: string) => {
    const { saved, finished } = of;
    const send = async () => {
      const now = await put<Video>(`/videos/${of.id}/mark`, { saved, finished, ...next });
      changed?.(now);
    };
    if (await run(send)) say(words);
  };
  return (
    <li className="videos-card">
      <a className="videos-link" href={of.url} target="_blank" rel="noopener noreferrer">
        <Picture of={of} />
        <span className="videos-words">
          <b title={of.title ?? undefined} lang={of.language ?? undefined}>
            {name}
          </b>
          <span className="videos-channel">
            <YouTubeMark height={14} />
            <span>{of.channel}</span>
            <Icon name="outside" size={16} />
          </span>
        </span>
        <span className="unseen"> (opens on YouTube in a new tab)</span>
      </a>
      {of.title == null ? (
        <p className="videos-cleared">
          YouTube lets us keep its details for 30 days. Open it to see what it is.
        </p>
      ) : (
        <VideoFacts of={of} />
      )}
      <div className="videos-acts">
        <Button
          look="text"
          icon={of.saved ? "check" : undefined}
          aria-pressed={of.saved}
          busy={busy}
          onClick={() =>
            void mark({ saved: !of.saved }, of.saved ? "Not saved any more." : "Saved.")
          }
        >
          {of.saved ? "Saved" : "Save"}
          <span className="unseen">: {name}</span>
        </Button>
        <Button
          look="text"
          icon={of.finished ? "check" : undefined}
          aria-pressed={of.finished}
          busy={busy}
          onClick={() =>
            void mark(
              { finished: !of.finished },
              of.finished ? "Not marked as finished any more." : "Marked as finished.",
            )
          }
        >
          {of.finished ? "Finished" : "Mark as finished"}
          <span className="unseen">: {name}</span>
        </Button>
        {space && !space.ended && (
          <Button look="text" onClick={() => setAdding(true)}>
            Add to a session
            <span className="unseen">: {name}</span>
          </Button>
        )}
      </div>
      <Refused error={error} />
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add to a session">
        <AddToSession of={of} done={() => setAdding(false)} />
      </Dialog>
    </li>
  );
}

/** My coming sessions in this community. What is attached to them already stays. */
function AddToSession({ of, done }: { of: Video; done: () => void }) {
  const { space } = useSpaces();
  const zone = useMe().user.time_zone;
  const coming = useAll<Session>(space && `${space.api}/sessions?when=upcoming`);
  const { busy, error, run } = useAction();
  const add = async (session: Session, title: string) => {
    const path = `${space?.api}/sessions/${session.id}/videos`;
    let there = false;
    const worked = await run(async () => {
      const { items } = await get<{ items: Video[] }>(path);
      there = items.some((one) => one.id === of.id);
      if (there) return;
      if (items.length >= MOST_VIDEOS)
        throw new Refusal(409, "too_many", "This session has ten videos already. Remove one first.");
      await put(path, { video_ids: [...items.map((one) => one.id), of.id] });
    });
    if (!worked) return;
    say(there ? "It was in that session already." : `Added to “${title}”.`);
    done();
  };
  return (
    <div className="videos-add">
      <p className="soft">{videoName(of)}</p>
      <Show of={coming} small waiting={<Skeleton shape="row" times={2} />}>
        {(all) => {
          const open = all.filter((one) => one.status === "confirmed" && !over(one));
          if (!open.length)
            return (
              <EmptyState small title="No coming session">
                Save the video now. You can add it when a time is agreed.
              </EmptyState>
            );
          return (
            <Rows label="Your coming sessions">
              {open.map((one) => {
                const title = titleOf(one, space?.my_membership_id ?? "");
                return (
                  <Row
                    key={one.id}
                    end={
                      <Button size="s" busy={busy} onClick={() => void add(one, title)}>
                        Add<span className="unseen"> to {title}</span>
                      </Button>
                    }
                  >
                    <b>{title}</b>
                    <small>
                      <When from={one.starts_at} to={one.ends_at} zone={zone} />
                    </small>
                  </Row>
                );
              })}
            </Rows>
          );
        }}
      </Show>
      <Refused error={error} />
    </div>
  );
}
