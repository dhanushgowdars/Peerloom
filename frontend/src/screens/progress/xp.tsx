// Where XP came from, and which limits there are.
import { useState } from "react";
import type { Progress } from "../../contracts";
import { Button, DataTable, Icon, Section } from "../../ui";
import { KINDS, limitOf, shortDay } from "./words";

const FIRST = 5;

export function Xp({ data }: { data: Progress }) {
  const [all, setAll] = useState(false);
  const { xp, rank, xp_today, daily_limit, recent } = data;
  const byDay = new Map(data.days.map((one) => [one.day, one.xp]));
  const part = rank.next
    ? ((xp - rank.from) / (rank.next - rank.from)) * 100
    : 100;
  return (
    <Section title={`${xp.toLocaleString("en-GB")} XP`}>
      <div className="progress-xp">
        <div>
          <div className="progress-rank">
            <p>
              <b>Rank {rank.number}</b> of 8
            </p>
            <p className="soft">
              {rank.next
                ? `${rank.next - xp} XP more for rank ${rank.number + 1}`
                : "The highest"}
            </p>
            <svg
              viewBox="0 0 100 10"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect width="100" height="10" className="is-way" />
              <rect width={part} height="10" className="is-done" />
            </svg>
          </div>
          <p className="progress-honest">
            XP shows effort, not skill. It is based on what people say, and it
            never changes your levels or who is suggested to you.
          </p>
          <p className="soft">
            Today you have {xp_today} of at most {daily_limit} XP.
          </p>
          <details className="progress-rules">
            <summary>
              <Icon name="down" /> What counts, and the limits
            </summary>
            <DataTable
              caption="What gives XP"
              rows={Object.values(KINDS)}
              keyOf={(one) => one.rule}
              columns={[
                { key: "rule", title: "What", cell: (one) => one.rule },
                { key: "limit", title: "How often", cell: (one) => one.limit },
                { key: "xp", title: "XP", align: "end", cell: (one) => one.xp },
              ]}
            />
            <p>
              A session counts when both sides confirm it. Two people get XP
              together at most twice in seven days, and a day gives at most{" "}
              {daily_limit} XP. More sessions are always welcome, they just give
              no more XP. Opening the app, messages and a higher level give
              nothing.
            </p>
          </details>
        </div>
        <div>
          <h3>What gave you XP</h3>
          {recent.length ? (
            <>
              <ul className="progress-recent">
                {recent.slice(0, all ? undefined : FIRST).map((one, i) => {
                  const limit = limitOf(
                    one.kind,
                    one.points,
                    byDay.get(one.day) ?? 0,
                    daily_limit,
                  );
                  return (
                    <li key={`${one.day}${one.kind}${i}`}>
                      <Icon name={KINDS[one.kind].icon} />
                      <span>
                        <b>
                          {KINDS[one.kind].did}
                          {one.skill && `, ${one.skill.name}`}
                        </b>
                        <small>
                          {shortDay(one.day)}
                          {limit && `. ${limit}`}
                        </small>
                      </span>
                      <span
                        className={
                          one.points
                            ? "progress-points"
                            : "progress-points is-none"
                        }
                      >
                        {one.points} XP
                      </span>
                    </li>
                  );
                })}
              </ul>
              {recent.length > FIRST && (
                <Button
                  look="text"
                  aria-expanded={all}
                  onClick={() => setAll(!all)}
                >
                  {all ? "Show fewer" : `Show the last ${recent.length}`}
                </Button>
              )}
            </>
          ) : (
            <p className="soft">
              Nothing yet. Your first session or log entry appears here.
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}
