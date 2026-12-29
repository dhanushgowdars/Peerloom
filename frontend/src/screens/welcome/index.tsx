import { Old } from "../../old/frame";
import { SpacesPage } from "../../old/spaces";

/** #/welcome/<step>: eight short steps after registering. It has its own frame. */
export default function Welcome() {
  return (
    <main className="app-page" tabIndex={-1}>
      <Old>
        <SpacesPage fresh={false} />
      </Old>
    </main>
  );
}
