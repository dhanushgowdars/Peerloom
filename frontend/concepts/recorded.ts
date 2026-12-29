// Resolved at once in the normal build. A build with VITE_RECORDED answers from saved API replies,
// so that the concepts can be opened where no Peerloom server runs. Nothing is saved there: an
// answered request is only marked as answered until the page is loaded again.
import type { Request, Session } from "../src/types";

type Saved = Record<string, unknown>;

/** Move every saved moment by whole weeks, so that next week stays next week. */
function later(text: string, savedAt: number): string {
  const week = 7 * 24 * 3_600_000;
  const weeks = Math.floor((Date.now() - savedAt) / week);
  return text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, (at) =>
    new Date(Date.parse(at) + weeks * week).toISOString(),
  );
}

async function start() {
  if (!import.meta.env.VITE_RECORDED) return;
  const saved = (await import("./recorded.json")).default as { at: string; answers: Saved };
  const answers = JSON.parse(later(JSON.stringify(saved.answers), Date.parse(saved.at))) as Saved;
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  window.fetch = async (input, init) => {
    const path = decodeURIComponent(String(input).replace(/^.*\/api\/v1/, ""));
    if (init?.method && init.method !== "GET") {
      const [, path_, id, what] = path.match(/^(.*\/requests)\/([^/]+)\/(accept|decline)$/) ?? [];
      const list = path_ && (answers[path_] as { items: Request[] });
      const request = list ? list.items.find((one) => one.id === id) : undefined;
      if (request && path_) {
        request.status = what === "accept" ? "accepted" : "declined";
        const upcoming = answers[path_.replace(/requests$/, "sessions?when=upcoming")] as {
          items: Session[];
        };
        const [like] = upcoming.items;
        if (what === "accept" && like)
          upcoming.items = [
            ...upcoming.items,
            {
              ...like,
              id: request.id,
              skill: request.skill,
              teacher: request.recipient,
              learners: [request.sender],
              i_teach: true,
              starts_at: request.starts_at,
              ends_at: request.ends_at,
              agenda: null,
              notes: null,
            },
          ].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      }
      return reply({});
    }
    const key = path.replace(/[?&]limit=\d+/, "").replace(/[?&]$/, "");
    return key in answers ? reply(answers[key]) : reply({ title: "Not saved" }, 404);
  };
}

export const WAIT = start();
