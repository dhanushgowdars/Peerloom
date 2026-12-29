// The same people, to compare side by side.
import { useMemo } from "react";
import { setQuery, useRoute } from "../../app/routes";
import { DAYS } from "../../lib/names";
import { toMinutes } from "../../lib/time";
import { Icon, LevelMeter, NotKnown, Portrait, useMedia } from "../../ui";
import { factOf, type Fit, givesOf, type Held, kindOf, languageOf, levelsOf, namesIn, timeWords } from "./fit";
import "./table.css";

type Mine = Held[];
type Sort = "name" | "time";

const minutesOf = (fit: Fit) =>
  factOf(fit, "shared_time")?.times.reduce((sum, one) => sum + one.minutes, 0) ?? 0;

/** Seven days, with the hours that both have in butter. Early is at the top. */
export function WeekMarks({ fit }: { fit: Fit }) {
  const times = factOf(fit, "shared_time")?.times ?? [];
  const [first, last] = [6 * 60, 24 * 60];
  const y = (minutes: number) => ((Math.max(minutes, first) - first) / (last - first)) * 30;
  return (
    <svg className="discover-week" viewBox="0 0 82 30" width="82" height="30" aria-hidden="true">
      {DAYS.map((day, i) => (
        <rect key={day} className="is-day" x={i * 12} width="10" height="30" rx="3" />
      ))}
      {times.map((one) => {
        const [from, to] = [y(toMinutes(one.start)), y(toMinutes(one.end) || last)];
        return (
          <rect
            key={`${one.weekday}${one.start}`}
            className="is-both"
            x={one.weekday * 12}
            y={Math.min(from, 26)}
            width="10"
            height={Math.max(4, to - from)}
            rx="2.5"
          />
        );
      })}
    </svg>
  );
}

const days = (fit: Fit) =>
  [...new Set(factOf(fit, "shared_time")?.times.map((one) => DAYS[one.weekday]!.slice(0, 3)))].join(", ");

function Level({ fit, mine }: { fit: Fit; mine: Mine }) {
  const level = levelsOf(fit, mine);
  if (!level) return <NotKnown>Not compared</NotKnown>;
  return (
    <span className="discover-level">
      <LevelMeter level={level.theirs} />
      <small>{level.words}</small>
    </span>
  );
}

const Time = ({ fit }: { fit: Fit }) =>
  factOf(fit, "shared_time") ? (
    <span className="discover-time">
      <WeekMarks fit={fit} />
      <span aria-hidden="true">{days(fit)}</span>
      <span className="unseen">{timeWords(fit)}</span>
    </span>
  ) : (
    <NotKnown />
  );

const Language = ({ fit }: { fit: Fit }) => {
  const language = languageOf(fit);
  if (!language) return <NotKnown>Not listed</NotKnown>;
  return language.good ? language.short : <NotKnown>{language.short}</NotKnown>;
};

export function FitTable(props: {
  caption: string;
  fits: Fit[];
  mine: Mine;
  chosen?: string;
  onChoose: (key: string) => void;
}) {
  const { fits, mine, chosen, onChoose } = props;
  const wide = useMedia("(width >= 900px)");
  const asked = useRoute().query.get("sort");
  // A rough time has no length, so it gives no honest order.
  const rough = fits.some((fit) => fit.rough);
  const sort: Sort | null = asked === "name" || (asked === "time" && !rough) ? asked : null;
  const rows = useMemo(() => {
    if (sort === "name")
      return fits.toSorted((a, b) => a.person.display_name.localeCompare(b.person.display_name));
    if (sort === "time") return fits.toSorted((a, b) => minutesOf(b) - minutesOf(a));
    return fits;
  }, [fits, sort]);

  if (!wide)
    return (
      <ul className="discover-list" aria-label={props.caption}>
        {rows.map((fit) => (
          <li key={fit.key}>
            <button type="button" onClick={() => onChoose(fit.key)}>
              <Portrait of={fit.person} />
              <span>
                <b>{fit.person.display_name}</b>
                <span>
                  {kindOf(fit).short}: {fit.taught.name}
                </span>
                <small>
                  {[
                    levelsOf(fit, mine)?.words,
                    days(fit) && `both free ${days(fit)}`,
                    languageOf(fit)?.good === false && languageOf(fit)?.short !== "Not listed"
                      ? languageOf(fit)?.short.replace(/^Not /, "not ").replace(/^None/, "no language")
                      : languageOf(fit)?.good && languageOf(fit)?.short,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </small>
              </span>
              <Icon name="right" />
            </button>
          </li>
        ))}
      </ul>
    );

  const head = (key: Sort, title: string, order: "ascending" | "descending") => (
    <th scope="col" aria-sort={sort === key ? order : undefined}>
      <button
        type="button"
        className="discover-sort"
        title={sort === key ? "Best fit first again" : undefined}
        onClick={() => setQuery({ sort: sort === key ? null : key })}
      >
        {title} <Icon name={sort === key ? (order === "ascending" ? "up" : "down") : "updown"} size={16} />
      </button>
    </th>
  );
  return (
    <>
      <table className="ui-table discover-table">
        <caption className="unseen">{props.caption}</caption>
        <thead>
          <tr>
            {head("name", "Person", "ascending")}
            <th scope="col">What you would do</th>
            <th scope="col">Their level</th>
            {rough ? <th scope="col">Often both free</th> : head("time", "Both free", "descending")}
            <th scope="col">Language</th>
            <th scope="col">Wants from you</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((fit) => (
            <tr
              key={fit.key}
              className={fit.key === chosen ? "is-open is-selected" : "is-open"}
              onClick={(event) => {
                if (!(event.target as Element).closest("a, button")) onChoose(fit.key);
              }}
            >
              <th scope="row">
                <button
                  type="button"
                  aria-pressed={fit.key === chosen}
                  onClick={() => onChoose(fit.key)}
                >
                  <span className="discover-who">
                    <Portrait of={fit.person} size="s" />
                    <span>{fit.person.display_name}</span>
                  </span>
                </button>
              </th>
              <td>
                <span className="discover-kind">
                  <Icon name={kindOf(fit).icon} size={18} />
                  <span>
                    {fit.taught.name}
                    <small>{kindOf(fit).short}</small>
                  </span>
                </span>
              </td>
              <td>
                <Level fit={fit} mine={mine} />
              </td>
              <td>
                <Time fit={fit} />
              </td>
              <td>
                <Language fit={fit} />
              </td>
              <td>
                {fit.kind === "can_help" ? (
                  fit.wanted.name
                ) : givesOf(fit).length ? (
                  namesIn(givesOf(fit))
                ) : (
                  <NotKnown>Nothing yet</NotKnown>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="discover-foot" role="status">
        {sort === "name"
          ? "In the order of the alphabet."
          : sort === "time"
            ? "The most shared time first."
            : "The first fits best by the reasons shown. There is no score."}{" "}
        Levels are what people say about themselves.
      </p>
    </>
  );
}
