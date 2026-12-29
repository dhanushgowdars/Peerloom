// The leaderboard of one community and one week. Nobody is on it without joining.
import { useMe } from "../../app/session";
import type { Place } from "../../app/space";
import type { Leaderboard } from "../../contracts";
import { useAction } from "../../lib/action";
import { put } from "../../lib/api";
import { useData } from "../../lib/data";
import { Badge, Button, Portrait, Refused, say, Section, Show } from "../../ui";
import { shortDay } from "./words";

export function Board({ space }: { space: Place }) {
  const { user } = useMe();
  const board = useData<Leaderboard>(`${space.api}/leaderboard`);
  const { busy, error, run } = useAction();
  const name = space.name.replace(/^Sample: /, "");
  const join = async (joined: boolean) => {
    if (await run(() => put(`${space.api}/leaderboard/me`, { joined })))
      say(joined ? "Joined. You are on the board." : "Left. Nobody sees you on the board.");
  };
  return (
    <Section title={`This week in ${name}`}>
      <Show of={board} small>
        {(data) => (
          <div className="progress-board">
            <div>
              {data.joined ? (
                <p>
                  You take part. Others who take part can see your name, your portrait and your XP
                  from sessions in {name} since {shortDay(data.week_start)}.
                </p>
              ) : (
                <p>
                  A small leaderboard, only for people who join it. If you join, the others on it
                  see three things: your name, your portrait and your XP from this week's sessions
                  in {name}. They never see your streak, your log or your total.
                </p>
              )}
              <p className="soft">
                XP is not skill, and the board never changes who is suggested to anyone. With fewer
                than {data.needed} people, nobody is shown. You can leave at any time.
              </p>
              <Refused error={error} />
              <Button
                look={data.joined ? "soft" : "main"}
                busy={busy}
                onClick={() => void join(!data.joined)}
              >
                {data.joined ? "Leave the leaderboard" : "Join the leaderboard"}
              </Button>
            </div>
            {!data.joined && (
              <div className="progress-seen">
                <h3>What the others would see</h3>
                <Portrait of={user} size="m" />
                <b>{user.display_name}</b>
                <span>and your XP from this week's sessions here</span>
              </div>
            )}
            {data.joined &&
              (data.shown ? (
                <Places data={data} mine={space.my_membership_id} name={name} />
              ) : (
                <div className="progress-waits">
                  <h3>The board is still empty</h3>
                  <p>
                    It appears when at least {data.needed} people who joined have XP from this
                    week's sessions.
                  </p>
                </div>
              ))}
          </div>
        )}
      </Show>
    </Section>
  );
}

/** The API gives ten places. A shorter list is everyone on the board, so they can be counted. */
const SHOWN = 10;

function Places({ data, mine, name }: { data: Leaderboard; mine: string; name: string }) {
  const { user } = useMe();
  const { top, me } = data;
  const inside = top.some((one) => one.person.id === mine);
  const all = top.length < SHOWN ? ` of ${top.length}` : "";
  return (
    <div className="progress-table-of">
      <h3>
        {me
          ? `Place ${me.place}${all} this week in ${name}`
          : "You have no XP from sessions here this week."}
      </h3>
      <p className="soft">A place counts this week's sessions only. It is not your XP rank.</p>
      <ol className="progress-places">
        {top.map((one) => (
          <Line key={one.person.id} {...one} mine={one.person.id === mine} />
        ))}
        {me && !inside && <Line {...me} person={user} mine apart />}
      </ol>
    </div>
  );
}

function Line(props: {
  place: number;
  xp: number;
  person: { display_name: string; portrait?: string | null };
  mine: boolean;
  apart?: boolean;
}) {
  const { place, xp, person, mine, apart } = props;
  return (
    <li className={mine ? `is-me${apart ? " is-apart" : ""}` : undefined}>
      <span className="progress-place">
        <span className="unseen">Place </span>
        {place}
      </span>
      <Portrait of={person} size="s" />
      <span className="progress-who">
        <b>{person.display_name}</b>
        {mine && <Badge tone="cobalt">You</Badge>}
      </span>
      <span className="progress-week-xp">{xp} XP</span>
    </li>
  );
}
