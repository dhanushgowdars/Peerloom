import { Building } from "../building";
import { PageHead } from "../../ui";

/** #/demo: six scenarios, filled in and ready to change. */
export default function GuestEntry() {
  return (
    <main className="app-page" tabIndex={-1}>
      <PageHead title="Try Peerloom as a guest" />
      <Building />
    </main>
  );
}
