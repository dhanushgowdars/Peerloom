import { Badge } from "../../ui";
import type { State } from "./words";

/** The state of a request or a session: a mark, a word and a colour that always go together. */
export const StateMark = ({ state }: { state: State }) => (
  <Badge tone={state.tone} icon={state.icon}>
    {state.word}
  </Badge>
);
