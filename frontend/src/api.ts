// The only place that talks to the API. See docs/API_CONTRACT.md.
import type { SignedIn } from "./types";

export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    title: string,
    readonly fields: { field: string; message: string }[] = [],
  ) {
    super(title);
  }
}

let csrf = "";
let onSignedOut = () => {};

export function whenSignedOut(act: () => void) {
  onSignedOut = act;
}

let onChanged = () => {};

/** Called after every successful change, so that counts can be read again. */
export function whenChanged(act: () => void) {
  onChanged = act;
}

/** Remember the token that every change needs. It is kept in memory only. */
export function keepToken(answer: SignedIn): SignedIn {
  csrf = answer.csrf_token;
  return answer;
}

async function send(method: string, path: string, body: unknown, key: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["X-CSRF-Token"] = csrf;
  if (method === "POST") headers["Idempotency-Key"] = key;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** Send one request. Repeats use the same key, so nothing can happen twice. */
export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const key = crypto.randomUUID();
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await send(method, path, body, key);
    } catch {
      if (attempt < 2) continue;
      throw new Refusal(0, "offline", "The server cannot be reached. Try again.");
    }
    if (response.ok && method !== "GET") onChanged();
    if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T;
    const problem = await response.json().catch(() => ({}));
    const code: string = problem.code ?? "http_error";
    if (attempt < 3 && code === "try_again") continue;
    if (attempt < 2 && code === "csrf_failed") {
      keepToken(await call<SignedIn>("GET", "/me")); // Another tab signed in again.
      continue;
    }
    if (code === "not_signed_in" && path !== "/me") onSignedOut();
    throw new Refusal(
      response.status,
      code,
      problem.title ?? "Something went wrong",
      problem.errors ?? [],
    );
  }
}

export const get = <T>(path: string) => call<T>("GET", path);
export const post = <T>(path: string, body?: unknown) => call<T>("POST", path, body);
export const patch = <T>(path: string, body: unknown) => call<T>("PATCH", path, body);
export const put = <T>(path: string, body: unknown) => call<T>("PUT", path, body);
export const remove = (path: string) => call<void>("DELETE", path);

/** Every page of a list. */
export async function all<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null | undefined;
  do {
    const query = new URLSearchParams({ limit: "100", ...(cursor ? { cursor } : {}) });
    const page = await get<{ items: T[]; next_cursor?: string | null }>(
      `${path}${path.includes("?") ? "&" : "?"}${query}`,
    );
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return items;
}
