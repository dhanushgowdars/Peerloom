import { PageHead } from "../../ui";
import { Building } from "../building";

/** ask/<membership>?skill=<id>&kind=learn|swap|together */
export default function Ask() {
  return (
    <>
      <PageHead title="Agree a time" />
      <Building />
    </>
  );
}
