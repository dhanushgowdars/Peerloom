import { useSpaces } from "../../app/space";
import type { Progress as Data } from "../../contracts";
import { useData } from "../../lib/data";
import { PageHead, Show, Skeleton } from "../../ui";
import { Achievements } from "./achievements";
import { Board } from "./board";
import { ActivityCalendar } from "./calendar";
import { Today } from "./log";
import { Xp } from "./xp";
import "./progress.css";

/** Mine alone. Only the leaderboard, its last part, needs a community. */
export default function Progress() {
  const { space } = useSpaces();
  const progress = useData<Data>("/me/progress");
  return (
    <>
      <PageHead title="Progress">
        Only you can see this. Nobody else sees your streak or log.
      </PageHead>
      <Show of={progress} waiting={<Skeleton shape="panel" times={1} />}>
        {(data) => (
          <>
            <div className="progress-top">
              <Today data={data} />
              <ActivityCalendar data={data} />
            </div>
            <Xp data={data} />
            <Achievements data={data} />
          </>
        )}
      </Show>
      {space && !space.isPair && <Board space={space} />}
    </>
  );
}
