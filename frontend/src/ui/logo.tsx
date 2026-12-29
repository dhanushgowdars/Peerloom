import "./logo.css";

/** Two people, side by side. */
export const Logo = ({ words = true }: { words?: boolean }) => (
  <span className="ui-logo">
    <svg viewBox="0 0 34 26" width="34" height="26" aria-hidden="true">
      <circle cx="12" cy="13" r="10.5" />
      <path d="M20 3.4a10.5 10.5 0 1 1 0 19.2 14.2 14.2 0 0 0 0-19.2Z" />
    </svg>
    <span className={words ? undefined : "unseen"}>Peerloom</span>
  </span>
);
