import { replace, useRoute } from "../../app/routes";
import { useLinks, useSpace, useSpaces } from "../../app/space";
import { Old } from "../../old/frame";
import { OrganisePage } from "../../old/organise";
import { PeoplePage } from "../../old/people";
import { Tabs } from "../../ui";

/** community, and community/organise for organisers. A pair has no such page. */
export default function Community() {
  const space = useSpace();
  const { spaces } = useSpaces();
  const { arg } = useRoute();
  const links = useLinks();
  const people = (
    <Old>
      <PeoplePage space={space} reload={spaces.reload} />
    </Old>
  );
  if (!space.isOrganiser) return people;
  return (
    <Tabs
      label="Community"
      value={arg === "organise" ? "organise" : "people"}
      onChange={(part) => replace(links.community(part === "organise" ? part : ""))}
      tabs={[
        { value: "people", label: "People", content: people },
        {
          value: "organise",
          label: "Organise",
          content: (
            <Old>
              <OrganisePage space={space} reload={spaces.reload} />
            </Old>
          ),
        },
      ]}
    />
  );
}
