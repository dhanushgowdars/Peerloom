// Searching for any subject. YouTube is asked only when Search is pressed, because everyone here
// shares a small number of searches a day.
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { go, linksFor, useRoute } from "../../app/routes";
import { useMe } from "../../app/session";
import { useLinks } from "../../app/space";
import type { FoundVideos, Resource, Video, VideoIdea, VideoLevel } from "../../contracts";
import { asRefusal, get, type Refusal, withQuery } from "../../lib/api";
import { useData, useLists } from "../../lib/data";
import { count, languageName } from "../../lib/names";
import { clock, dayWord, read } from "../../lib/time";
import { Button, Buttons, ErrorState, Icon, LinkButton, Select, TextField, usePhone } from "../../ui";
import { matching, useLessonLanguage, useMyLanguages } from "./facts";
import { Lesson } from "./lesson";
import { Videos, YouTubeMark } from "./videos";

const LEVEL: Record<VideoLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};
const KINDS = { video: "Videos", playlist: "Playlists" };

export type Asked = { q: string; level: string; kind: string; language: string };

/** What the address asks for. Without words that can be searched for, `q` is empty. */
export function useAsked(): Asked {
  const { query } = useRoute();
  const q = query.get("q")?.trim().slice(0, 80) ?? "";
  const one = (name: string, known: object) => {
    const value = query.get(name) ?? "";
    return value in known ? value : "";
  };
  return {
    q: q.length < 2 ? "" : q,
    level: one("level", LEVEL),
    kind: one("kind", KINDS),
    language: /^[a-z]{2,3}$/.exec(query.get("language") ?? "")?.[0] ?? "",
  };
}

const onYouTube = ({ q, level, language }: Asked) =>
  withQuery("https://www.youtube.com/results", {
    search_query: [q, level, language && languageName(language)].filter(Boolean).join(" "),
  });

const options = (any: string, names: Record<string, string>) => [
  { value: "", label: any },
  ...Object.entries(names).map(([value, label]) => ({ value, label })),
];

/** After a new search the reader and the focus go to what was found, but not on arrival. */
export function useArrivalAtResults({ q, level, kind, language }: Asked) {
  const phone = usePhone();
  const key = [q, level, kind, language].join("\n");
  const before = useRef(key);
  useEffect(() => {
    if (before.current === key) return;
    before.current = key;
    const head = document.getElementById("resources-results");
    head?.focus({ preventScroll: true });
    if (phone) head?.scrollIntoView();
  }, [key]);
}

export function SearchPanel({ asked }: { asked: Asked }) {
  const links = useLinks();
  const lists = useLists().data;
  const own = useLessonLanguage();
  const [form, setForm] = useState<Partial<Asked>>({});
  const [short, setShort] = useState(false);
  // Back, or an idea that was pressed, changes what is asked. The fields follow.
  const key = Object.values(asked).join("\n");
  useEffect(() => {
    setForm({});
    setShort(false);
  }, [key]);
  const now: Asked = { ...asked, language: asked.q ? asked.language : own, ...form };
  const set = (name: keyof Asked) => (event: { target: { value: string } }) =>
    setForm({ ...form, [name]: event.target.value });
  function submit(event: FormEvent) {
    event.preventDefault();
    const q = now.q.trim();
    setShort(q.length < 2);
    if (q.length >= 2) go(links.resources({ ...now, q }));
  }
  const languages = Object.fromEntries((lists?.languages ?? []).map((one) => [one.code, one.name]));
  if (now.language) languages[now.language] ??= languageName(now.language);
  return (
    <form role="search" className="resources-search" onSubmit={submit} noValidate>
      <TextField
        className="resources-words"
        label="What do you want to learn?"
        type="search"
        placeholder="For example: linear algebra"
        maxLength={80}
        autoComplete="off"
        enterKeyHint="search"
        value={now.q}
        onChange={set("q")}
        error={short ? "Write at least two letters." : undefined}
      />
      <Select
        label="Level"
        value={now.level}
        onChange={set("level")}
        options={options("Any level", LEVEL)}
      />
      <Select
        label="Kind"
        value={now.kind}
        onChange={set("kind")}
        options={options("Any kind", KINDS)}
      />
      <Select
        className="resources-language"
        label="Language"
        value={now.language}
        onChange={set("language")}
        options={options("Any language", languages)}
      />
      <Button type="submit" look="butter" icon="find">
        Search
      </Button>
    </form>
  );
}

const Away = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
    <span className="unseen"> (opens in a new tab)</span>
  </a>
);
export const Terms = () => (
  <p className="resources-terms">
    The words of your search go to YouTube, and its pictures load from there.{" "}
    <Away href="https://www.youtube.com/t/terms">YouTube Terms of Service</Away>{" "}
    <Away href="https://policies.google.com/privacy">Google Privacy Policy</Away>{" "}
    <a href={linksFor(null).privacy}>Privacy in Peerloom</a>
  </p>
);

export function Ideas() {
  const links = useLinks();
  const language = useLessonLanguage();
  const items = useData<{ items: VideoIdea[] }>("/videos/ideas").data?.items ?? [];
  if (!items.length) return null;
  return (
    <section className="resources-ideas" aria-labelledby="resources-ideas">
      <h2 id="resources-ideas">Ideas for you</h2>
      <ul>
        {items.map(({ words, level, because }) => (
          <li key={`${words} ${level}`}>
            <a href={links.resources({ q: words, level, language })}>
              <Icon name="find" size={18} />
              <span>
                <b>{words}</b>
                <small>
                  {LEVEL[level]}. {because}
                </small>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * One search. It is not read again after every change, as `useData` would, because the server
 * counts each search. A video that was saved or finished is replaced in the list instead.
 */
function useFound(path: string) {
  const [found, setFound] = useState<{ path: string; data?: FoundVideos; error?: Refusal }>();
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    setFound(undefined);
    get<FoundVideos>(path, stop.signal).then(
      (data) => stop.signal.aborted || setFound({ path, data }),
      (error) => stop.signal.aborted || setFound({ path, error: asRefusal(error) }),
    );
    return () => stop.abort();
  }, [path, again]);
  const now = found?.path === path ? found : undefined;
  return {
    data: now?.data,
    error: now?.error,
    retry: () => setAgain(again + 1),
    replace: (one: Video) =>
      setFound(
        (last) =>
          last?.data && {
            ...last,
            data: {
              ...last.data,
              items: last.data.items.map((old) => (old.id === one.id ? one : old)),
            },
          },
      ),
  };
}

export function Results({ asked, lessons }: { asked: Asked; lessons: Resource[] }) {
  const found = useFound(withQuery("/videos/search", asked));
  const { data } = found;
  return (
    <div className="resources-found">
      <h2 id="resources-results" tabIndex={-1}>
        Results for “{asked.q}”
      </h2>
      <p className="unseen" role="status">
        {data?.state === "ok" && `YouTube found ${count(data.items.length, "result")}.`}
      </p>
      <Matches asked={asked} lessons={lessons} />
      <section aria-labelledby="resources-youtube" className="resources-youtube">
        <header>
          <a href="https://www.youtube.com/" target="_blank" rel="noopener noreferrer">
            <YouTubeMark />
            <span className="unseen"> (opens in a new tab)</span>
          </a>
          <h3 id="resources-youtube">From YouTube</h3>
          {data?.state === "ok" && data.items.length > 0 && (
            <LinkButton look="text" href={data.search_url} outside>
              See more on YouTube
            </LinkButton>
          )}
        </header>
        {found.error && !data ? (
          <>
            <ErrorState small error={found.error} retry={found.retry} />
            <Onward href={onYouTube(asked)} />
          </>
        ) : !data ? (
          <Waiting />
        ) : data.state === "ok" && data.items.length > 0 ? (
          <>
            <p className="resources-unreviewed">
              Peerloom has not reviewed these. The level is a word in the search, not a check.
            </p>
            <Videos
              items={data.items}
              label={`From YouTube for ${asked.q}`}
              changed={found.replace}
            />
          </>
        ) : (
          <Without data={data} retry={found.retry} />
        )}
      </section>
    </div>
  );
}

const Waiting = () => (
  <div className="videos" role="status">
    <span className="unseen">Asking YouTube</span>
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} className="videos-card videos-waiting" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    ))}
  </div>
);

const Onward = ({ href }: { href: string }) => (
  <LinkButton look="main" href={href} outside>
    Search on YouTube
  </LinkButton>
);

/** No list from YouTube, and why. The same search is always one press away. */
function Without({ data, retry }: { data: FoundVideos; retry: () => void }) {
  const zone = useMe().user.time_zone;
  const again = data.again_at
    ? `${dayWord(data.again_at, zone).replace(/^To/, "to")} at ${clock(read(data.again_at, zone).minutes)}`
    : "later";
  const [title, text] = {
    ok: ["YouTube found nothing for this", "Try fewer words, or another level, kind or language."],
    off: [
      "Your search is ready on YouTube",
      "Videos are not listed here at the moment. Open the same search there.",
    ],
    used_up: [
      "Today’s searches are used up",
      `Everyone on Peerloom shares a small number each day. You can search here again ${again}.`,
    ],
    wait: [
      "A short break from searching",
      `There were many searches in a short time. You can search here again ${again}.`,
    ],
    unavailable: ["YouTube did not answer", "Try again in a moment, or open the search there."],
  }[data.state] as [string, string];
  return (
    <div className="resources-without">
      <h4>{title}</h4>
      <p>{text}</p>
      <Buttons>
        <Onward href={data.search_url} />
        {data.state === "unavailable" && (
          <Button look="soft" icon="reload" onClick={retry}>
            Try again
          </Button>
        )}
      </Buttons>
    </div>
  );
}

function Matches({ asked, lessons }: { asked: Asked; lessons: Resource[] }) {
  const links = useLinks();
  const phone = usePhone();
  const mine = useMyLanguages();
  const found = matching(lessons, asked.q, asked.language ? [asked.language, ...mine] : mine);
  const [first] = found;
  if (!first)
    return (
      <p className="resources-none">
        No checked lesson matches these words. <a href={links.resources()}>See all checked lessons</a>
      </p>
    );
  const skills = new Map(found.map((one) => [one.skill.id, one.skill]));
  return (
    <section aria-labelledby="resources-matches" className="resources-matches">
      <header>
        <h3 id="resources-matches">
          <Icon name="check" /> Checked by Peerloom
        </h3>
        {[...skills.values()].slice(0, 2).map((one) => (
          <a key={one.id} href={links.resources({ skill: one.id })}>
            All {one.name} lessons
          </a>
        ))}
      </header>
      <ul>
        {found.slice(0, phone ? 2 : 3).map((one) => (
          <Lesson key={one.id} of={one} />
        ))}
      </ul>
    </section>
  );
}

