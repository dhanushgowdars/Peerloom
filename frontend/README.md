# Peerloom interface

The interface of Peerloom: React and TypeScript, without a router, component or animation library. Its look is described in the [design system](../docs/design/brand/README.md), and [what each page needs from the API](../docs/FRONTEND_BACKEND_MAP.md) separately.

To use it, start the [Docker demo](../backend/README.md#try-it-with-docker) and open <http://localhost:8000>.

## Develop

You need Node.js 22 or later, and the API running on port 8000. See the [backend instructions](../backend/README.md#develop).

```bash
npm ci
```

```bash
npm run dev
```

## Check

Build first, because the tests use the built files. They start their own server, and erase and rebuild the database `peerloom_test`.

```bash
npm run build
```

```bash
npx playwright install chromium
```

```bash
npm test
```

On Linux, this repeats the tests with no network at all. PostgreSQL must accept your own user name through its socket.

```bash
sudo --preserve-env=PATH,PEERLOOM_TEST_DATABASE_URL tests/offline.sh
```

CI shows the [exact set-up](../.github/workflows/ci.yml) for this, in the job `browser`.

## Where things are

| File | Contents |
| --- | --- |
| `src/api.ts` | The only code that talks to the API: tokens, safe repeats and refusals |
| `src/types.ts` | The parts of the API description that are used |
| `src/app.tsx` | Addresses, titles, and who is signed in |
| `src/landing.tsx`, `loom.tsx`, `how.tsx`, `entry.tsx` | The public pages. Only these load at first. |
| `src/workspace.tsx` | Navigation, and the page for each address inside a space |
| `src/ui.tsx` | Loading, errors, forms, questions, short messages, times and words |
| `src/weave.tsx`, `icons.tsx`, `reasons.tsx` | Swatches, threads, levels, icons, and the words for each reason |
| `src/graph.tsx`, `week.tsx` | The picture of connections, and the week that can be painted |
| Other files in `src/` | One for each page |
| `src/styles/` | `base.css` with every colour and size, `parts.css`, `public.css` and `workspace.css` |
| `tests/journeys.spec.ts` | Whole journeys, at three widths |
| `tests/quality.spec.ts` | Accessibility, keyboard, failures, long texts, motion and smoothness |
