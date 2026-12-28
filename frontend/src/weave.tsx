// What makes Peerloom look like Peerloom: swatches, threads, levels and the mark.

/** Quiet pairs of dyes. Saffron and petrol are left out, because they have a meaning. */
const DYES = [
  ["#14213d", "#b9c7cc"],
  ["#7a3346", "#dcc2bd"],
  ["#55652f", "#cdd2a6"],
  ["#4f6385", "#c6d0de"],
  ["#5b4a3a", "#d9cbb4"],
] as const;
const CELLS = 6;

/** The same weave every time for the same identifier. It says nothing about the person. */
function pattern(id: string) {
  let hash = 2166136261;
  for (const letter of id) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0;
  const over = 1 + ((hash >>> 4) % 3);
  const under = 1 + ((hash >>> 7) % 3);
  // Each row moves along, so that the threads always cross. Otherwise it is only stripes.
  const step = 1 + (hash % (over + under - 1));
  const mirror = (hash >>> 10) % 2 === 1;
  const [warp, weft] = DYES[(hash >>> 12) % DYES.length] ?? DYES[0];
  let path = "";
  for (let row = 0; row < CELLS; row++)
    for (let column = 0; column < CELLS; column++) {
      const across = mirror && column >= CELLS / 2 ? CELLS - 1 - column : column;
      if ((across + row * step) % (over + under) < over) path += `M${column} ${row}h1v1h-1z`;
    }
  return { path, warp, weft };
}

export function Swatch({ id, size = 40 }: { id: string; size?: number }) {
  const { path, warp, weft } = pattern(id);
  return (
    <svg
      className="swatch"
      width={size}
      height={size}
      viewBox={`0 0 ${CELLS} ${CELLS}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect width={CELLS} height={CELLS} fill={weft} />
      <path d={path} fill={warp} />
    </svg>
  );
}

/** Someone who deleted their account has no pattern. */
export function PersonSwatch(props: {
  person: { id: string; display_name: string };
  size?: number;
}) {
  const { person, size = 40 } = props;
  if (person.display_name === "Former member")
    return <span className="swatch swatch-none" style={{ width: size, height: size }} />;
  return <Swatch id={person.id} size={size} />;
}

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <path d="M4 0h8v28H4zM16 0h8v28h-8z" fill="#ef9a2d" />
      <path d="M0 4h15v8H0zM13 16h15v8H13zM25 4h3v8h-3zM0 16h3v8H0z" fill="#1f7287" />
      <path d="M12 4h4v8h-4zM12 16h4v8h-4z" fill="#1f7287" />
    </svg>
  );
}

export type ThreadState =
  "suggested" | "requested" | "confirmed" | "completed" | "cancelled" | "loose";

/** The state of an arrangement, told by its shape and not only by colour. */
export function Thread({ state, width = 56 }: { state: ThreadState; width?: number }) {
  const w = width;
  const wave = (first: number) => {
    let d = `M1 ${first}`;
    const side = first < 7 ? 1 : -1;
    for (let x = 1, n = 0; x + 9 <= w - 1; x += 9, n++)
      d += `q4.5 ${side * (n % 2 ? -10 : 10)} 9 0`;
    return d;
  };
  return (
    <svg
      className={`thread thread-${state}`}
      width={w}
      height={14}
      viewBox={`0 0 ${w} 14`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {state === "completed" ? (
        <>
          <path className="ply-a" d={wave(6.9)} />
          <path className="ply-b" d={wave(7)} />
        </>
      ) : state === "cancelled" ? (
        <path
          d={`M1 7H${w / 2 - 7}l4 -4M${w / 2 - 7} 7l4 3M${w - 1} 7H${w / 2 + 7}l-4 4M${w / 2 + 7} 7l-4 -3`}
        />
      ) : (
        <path d={`M2 7H${w - 2}`} />
      )}
    </svg>
  );
}

const LEVEL_NAMES = ["New to it", "Basics", "Working level", "Advanced"];

/** Three pegs. Filled ones are reached, and an outlined one is the aim. */
export function Level({ level, target }: { level: number; target?: number | null }) {
  return (
    <span className="level">
      <span className="pegs" aria-hidden="true">
        {[1, 2, 3].map((peg) => (
          <i key={peg} className={peg <= level ? "reached" : peg <= (target ?? 0) ? "aim" : ""} />
        ))}
      </span>
      {LEVEL_NAMES[level]}
      {target != null && `, aiming for ${LEVEL_NAMES[target]}`}
    </span>
  );
}
