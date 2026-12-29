import type { State, Way } from "./ties";

/** One line as it is in the picture, for the list and the key. */
export const Line = ({ state, way = "learn", swap }: { state: State; way?: Way; swap?: boolean }) => (
  <svg
    className={`connections-line discover-lines is-${way}`}
    viewBox="0 0 54 16"
    width="54"
    height="16"
    aria-hidden="true"
  >
    <g className={`is-${state}`}>
      <path d="M5 8H49" />
      {state === "done" && <path className="is-inner" d="M5 8H49" />}
    </g>
    {swap && <path className="is-second" d="M5 14H49" />}
  </svg>
);
