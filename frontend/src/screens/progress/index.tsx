import { PageHead } from "../../ui";
import { Building } from "../building";

/** Mine alone. Only the leaderboard, its last part, needs a community. */
export default function Progress() {
  return (
    <>
      <PageHead title="Progress" />
      <Building />
    </>
  );
}
