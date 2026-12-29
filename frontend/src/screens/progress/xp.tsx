// Where XP came from, and which limits there are.
import { useState } from "react";
import type { Progress } from "../../contracts";
import { Button, DataTable, Icon, Section } from "../../ui";
import { Bar } from "./bar";
import { KINDS, limitOf, RANK_NAMES, shortDay } from "./words";

const FIRST = 5;

/** Eight steps up, and how many of them I am. A place on the board is a round number instead. */
const Steps = ({ number }: { number: number }) => (
  <svg className="progress-steps" viewBox="0 0 78 44" width="78" height="44" aria-hidden="true">
    {Array.from({ length: 8 }, (_, i) => (
      <rect
        key={i}
        x={i * 10}
        y={36 - i * 5}
        width="8"
        height={8 + i * 5}
        rx="2.5"
        className={i < number ? "is-done" : "is-way"}
      />
    ))}
  </svg>
);

export function Xp({ data }: { data: Progress }) {
  const [all, setAll] = useState(false);
  const { xp, rank, xp_today, daily_limit, recent } = data;
  const byDay = new Map(data.days.map((one) => [one.day, one.xp]));
  const number = (points: number) => points.toLocaleString("en-GB");
  return (
    <Section title={`You have ${number(xp)} XP`}>
      <div className="progress-xp">
        <div>
          <div className="progress-rank">
            <Steps number={rank.number} />
            <div>
              <h3>{RANK_NAMES[rank.number - 1]}</h3>
              <p>Your XP rank: {rank.number} of 8</p>
            </div>
            <Bar part={rank.next ? xp / rank.next : 1} />
            <p className="progress-ends">
              <b>{number(xp)} XP</b>
              {rank.next && <span>{number(rank.next)} XP</span>}
            </p>
            <p className="soft">
              {rank.next
                ? `${number(rank.next - xp)} XP more for rank ${rank.number + 1}, “${RANK_NAMES[rank.number]}”.`
                : "This is the highest rank."}{" "}
              Only you see your rank.
            </p>
          </div>
          <p className="progress-honest">
            XP shows effort, not skill. It is based on what people say, and it never changes your
            levels or who is suggested to you.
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
              A session counts when both sides confirm it. Two people get XP together at most twice
              in seven days, and a day gives at most {daily_limit} XP. More sessions are always
              welcome, they just give no more XP. Opening the app, messages and a higher level give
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
                  const limit = limitOf(one.kind, one.points, byDay.get(one.day) ?? 0, daily_limit);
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
                      <span className={one.points ? "progress-points" : "progress-points is-none"}>
                        {one.points} XP
                      </span>
                    </li>
                  );
                })}
              </ul>
              {recent.length > FIRST && (
                <Button look="text" aria-expanded={all} onClick={() => setAll(!all)}>
                  {all ? "Show fewer" : `Show the last ${recent.length}`}
                </Button>
              )}
            </>
          ) : (
            <p className="soft">Nothing yet. Your first session or log entry appears here.</p>
          )}
        </div>
      </div>
    </Section>
  );
}
