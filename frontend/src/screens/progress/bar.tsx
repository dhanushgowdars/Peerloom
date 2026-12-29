/** How much of the way is done. The words beside it say the same in numbers. */
export const Bar = ({ part }: { part: number }) => (
  <span className="progress-bar" aria-hidden="true">
    <i style={{ width: `${Math.min(1, part) * 100}%` }} />
  </span>
);
