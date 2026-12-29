import { useRoute } from "../../app/routes";
import { useSpaces } from "../../app/space";
import { DiscoverPage } from "../../old/discover";
import { Old } from "../../old/frame";
import { PageHead } from "../../ui";
import { Building } from "../building";

/** Without a community there is still everyone outside of one, so `space` can be null. */
export default function Discover() {
  const { space } = useSpaces();
  const { arg, query } = useRoute();
  if (!space)
    return (
      <>
        <PageHead title="Discover" />
        <Building />
      </>
    );
  return (
    <Old>
      <DiscoverPage space={space} skill={arg ?? query.get("skill") ?? ""} />
    </Old>
  );
}
