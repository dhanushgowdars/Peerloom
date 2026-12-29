// The leaderboard of one community and one week. Nobody is on it without joining.
import { useMe } from "../../app/session";
import type { Place } from "../../app/space";
import type { Leaderboard } from "../../contracts";
import { useAction } from "../../lib/action";
import { put } from "../../lib/api";
import { useData } from "../../lib/data";
import { Button, Portrait, Refused, say, Section, Show } from "../../ui";
import { shortDay } from "./words";

export function Board({ space }: { space: Place }) {
  const { user } = useMe();
  const board = useData<Leaderboard>(`${space.api}/leaderboard`);
  const { busy, error, run } = useAction();
  const name = space.name.replace(/^Sample: /, "");
  const join = async (joined: boolean) => {
    if (await run(() => put(`${space.api}/leaderboard/me`, { joined })))
      say(
        joined
          ? "Joined. You are on the board."
          : "Left. Nobody sees you on the board.",
      );
  };
  return (
    <Section title={`This week in ${name}`}>
      <Show of={board} small>
        {(data) => (
          <div className="progress-board">
            <div>
              {data.joined ? (
                <p>
                  You take part. Others who take part can see your name, your
                  portrait and your XP from sessions in {name} since{" "}
                  {shortDay(data.week_start)}.
                </p>
              ) : (
                <p>
                  A small leaderboard, only for people who join it. If you join,
                  the others on it see three things: your name, your portrait
                  and your XP from this week's sessions in {name}. They never
                  see your streak, your log or your total.
                </p>
              )}
              <p className="soft">
                XP is not skill, and the board never changes who is suggested to
                anyone. With fewer than {data.needed} people, nobody is shown.
                You can leave at any time.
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
                <Places data={data} mine={space.my_membership_id} />
              ) : (
                <div className="progress-waits">
                  <h3>The board is still empty</h3>
                  <p>
                    It appears when at least {data.needed} people who joined
                    have XP from this week's sessions.
                  </p>
                </div>
              ))}
          </div>
        )}
      </Show>
    </Section>
  );
}

function Places({ data, mine }: { data: Leaderboard; mine: string }) {
  const { top, me } = data;
  const inside = top.some((one) => one.person.id === mine);
  return (
    <ol className="progress-places">
      {top.map((one) => (
        <li
          key={one.person.id}
          className={one.person.id === mine ? "is-me" : undefined}
        >
          <span className="progress-place">{one.place}</span>
          <Portrait of={one.person} size="s" />
          <b>{one.person.id === mine ? "You" : one.person.display_name}</b>
          <span>{one.xp} XP</span>
        </li>
      ))}
      {!me && (
        <li className="is-me is-apart">
          <span />
          <span>You have no XP from sessions here this week.</span>
        </li>
      )}
      {me && !inside && (
        <li className="is-me is-apart">
          <span className="progress-place">{me.place}</span>
          <b>You</b>
          <span>{me.xp} XP</span>
        </li>
      )}
    </ol>
  );
}
