// What I saved and what I said I finished. Checked lessons and videos from YouTube stay apart.
import { useLinks } from "../../app/space";
import type { Resource, Video } from "../../contracts";
import { useData } from "../../lib/data";
import { EmptyState, Icon, LinkButton, Section, Show, Skeleton } from "../../ui";
import { Lesson } from "./lesson";
import { Videos, YouTubeMark } from "./videos";

export function Saved({ items }: { items: Resource[] }) {
  const links = useLinks();
  const videos = useData<{ items: Video[] }>("/videos/mine");
  return (
    <Show of={videos} waiting={<Skeleton shape="row" times={3} />}>
      {({ items: mine }) => {
        const saved = {
          lessons: items.filter((one) => one.saved && !one.finished),
          videos: mine.filter((one) => one.saved && !one.finished),
        };
        const finished = {
          lessons: items.filter((one) => one.finished),
          videos: mine.filter((one) => one.finished),
        };
        if (![saved, finished].some((one) => one.lessons.length + one.videos.length))
          return (
            <EmptyState
              title="Nothing saved yet"
              action={
                <LinkButton look="main" href={links.resources()}>
                  Find something to learn
                </LinkButton>
              }
            >
              Press Save at a lesson or a video, and it waits for you here.
            </EmptyState>
          );
        return (
          <>
            <Group title="Saved for later" {...saved} none="Nothing is waiting for you." />
            <Group title="Finished" {...finished} none="You have not marked anything as finished." />
          </>
        );
      }}
    </Show>
  );
}

function Group(props: { title: string; lessons: Resource[]; videos: Video[]; none: string }) {
  const { title, lessons, videos, none } = props;
  return (
    <Section title={title}>
      {lessons.length + videos.length === 0 && <p className="soft">{none}</p>}
      {lessons.length > 0 && (
        <div className="resources-group">
          <h3>
            <Icon name="check" /> Checked by Peerloom
          </h3>
          <ul>
            {lessons.map((one) => (
              <Lesson key={one.id} of={one} skill />
            ))}
          </ul>
        </div>
      )}
      {videos.length > 0 && (
        <div className="resources-group">
          <h3>
            <a href="https://www.youtube.com/" target="_blank" rel="noopener noreferrer">
              <YouTubeMark />
              <span className="unseen"> (opens in a new tab)</span>
            </a>
            From YouTube, not reviewed
          </h3>
          <Videos items={videos} label={`${title}, from YouTube`} />
        </div>
      )}
    </Section>
  );
}
