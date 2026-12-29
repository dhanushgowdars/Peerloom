import { useRoute } from "../../app/routes";
import { useSpaces } from "../../app/space";
import { Old } from "../../old/frame";
import { PersonPage } from "../../old/person";
import { PageHead } from "../../ui";
import { Building } from "../building";

/** "people/<membership>" is someone in this space, "found/<public id>" is someone outside. */
export default function Person() {
  const { space } = useSpaces();
  const { arg, key } = useRoute();
  const outside = /(^|\/)found\//.test(key);
  if (!space || !arg || outside)
    return (
      <>
        <PageHead title="Person" />
        <Building />
      </>
    );
  return (
    <Old>
      <PersonPage space={space} id={arg} />
    </Old>
  );
}
