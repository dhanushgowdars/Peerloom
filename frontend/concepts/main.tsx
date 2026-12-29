import { lazy, Suspense, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import "./shell.css";
import { WAIT } from "./recorded";

const Daylight = lazy(() => import("./a/concept"));
const Evening = lazy(() => import("./b/concept"));

const RECORDED = Boolean(import.meta.env.VITE_RECORDED);

export const PAGES = [
  ["landing", "Public page"],
  ["home", "Home"],
  ["find", "Find people"],
  ["schedule", "Agree a time"],
] as const;

const subscribe = (act: () => void) => {
  addEventListener("hashchange", act);
  return () => removeEventListener("hashchange", act);
};

/** Moves between the concepts and their pages. It is not a part of either design. */
function Switcher({ concept, page }: { concept: string; page: string }) {
  const other = concept === "a" ? "b" : "a";
  return (
    <nav className="switcher" aria-label="Design preview">
      <a href="#/">
        Concept {concept.toUpperCase()}
        {RECORDED && ", recorded"}
      </a>
      {PAGES.map(([key, name]) => (
        <a key={key} href={`#/${concept}/${key}`} aria-current={page === key ? "page" : undefined}>
          {name}
        </a>
      ))}
      <a className="swap-concept" href={`#/${other}/${page}`}>
        See in {other.toUpperCase()}
      </a>
    </nav>
  );
}

function Start() {
  return (
    <main className="start">
      <h1>Two directions for Peerloom</h1>
      <p>
        The same four pages, drawn twice. Signed-in pages use the real Peerloom API with the
        invented sample club. The two public pages show facts copied from that club.
      </p>
      {RECORDED && <p>This copy shows recorded answers. Nothing that you send is saved.</p>}
      <div className="start-pair">
        {(
          [
            ["a", "A. Portraits", "Led by people. Light, colourful, one person at a time."],
            ["b", "B. Evenings", "Led by time. Dark, compact, everyone side by side."],
          ] as const
        ).map(([key, name, says]) => (
          <section key={key} className={`start-${key}`}>
            <h2>{name}</h2>
            <p>{says}</p>
            <ul>
              {PAGES.map(([page, title]) => (
                <li key={page}>
                  <a href={`#/${key}/${page}`}>{title}</a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}

function Preview() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [, concept = "", page = ""] = hash.split("?")[0]!.split("/");
  if (concept !== "a" && concept !== "b") return <Start />;
  const Concept = concept === "a" ? Daylight : Evening;
  return (
    <>
      <Suspense fallback={null}>
        <Concept page={page} />
      </Suspense>
      {!location.search.includes("plain") && <Switcher concept={concept} page={page} />}
    </>
  );
}

const root = document.getElementById("root");
void WAIT.then(() => root && createRoot(root).render(<Preview />));
