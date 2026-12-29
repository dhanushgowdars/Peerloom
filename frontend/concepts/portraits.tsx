// Portraits for the invented people of the sample club. A real person never gets an invented face:
// outside the sample, a portrait is the first letter of the name.
import type { CSSProperties } from "react";

const urls = (found: Record<string, unknown>) =>
  Object.keys(found)
    .sort()
    .map((key) => found[key] as string);
const SETS = {
  people: urls(
    import.meta.glob("./portraits/people/*.svg", { eager: true, query: "?url", import: "default" }),
  ),
  line: urls(
    import.meta.glob("./portraits/line/*.svg", { eager: true, query: "?url", import: "default" }),
  ),
};
const CAST = [
  "Asha",
  "Ben",
  "Chen",
  "Maya",
  "Olu",
  "Ravi Venkataraghavan",
  "Anika",
  "Daniel",
  "Dina",
  "Lina",
  "Emeka",
  "Aarav",
  "Mina",
  "Kofi",
  "Yusuf",
  "Zoe",
  "Sara",
];

const number = (name: string) => {
  const cast = CAST.indexOf(name);
  if (cast >= 0) return cast;
  let sum = 7;
  for (const letter of name) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return sum % 24;
};

/** One of four grounds, so that a person keeps the same colour on every page. */
export const ground = (name: string) => number(name) % 4;

export function Portrait(props: {
  name: string;
  set: keyof typeof SETS;
  sample: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const { name, set, sample } = props;
  return (
    <span
      className={`portrait ground-${ground(name)} ${props.className ?? ""}`}
      style={props.style}
      aria-hidden="true"
    >
      {sample ? (
        <img src={SETS[set][number(name)]} alt="" width={200} height={200} />
      ) : (
        <b>{name.slice(0, 1).toUpperCase()}</b>
      )}
    </span>
  );
}
