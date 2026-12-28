# Peerloom interface

A plain interface for the whole journey, without any visual design. Phase 5 replaces its appearance. [What each page needs from the API](../docs/FRONTEND_BACKEND_MAP.md) is written down separately.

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
| `src/ui.tsx` | Loading, errors, forms, questions before permanent actions, times and words |
| `src/app.tsx` | Addresses, spaces and the overview |
| Other files in `src/` | One for each part of the journey |
| `tests/` | Browser journeys |
