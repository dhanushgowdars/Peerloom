# Peerloom interface

The interface of Peerloom: React and TypeScript, with a few small accessible parts from Radix. [Building a screen](BUILDING.md) explains how pages are made. Its look is described in the [design system](../docs/design/brand/README.md), and [what each page needs from the API](../docs/FRONTEND_BACKEND_MAP.md) separately.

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

## Look at it

Start the API and the interface as above, and then photograph every page at five sizes. This also reports errors, sideways scrolling and accessibility faults.

```bash
PEERLOOM_WEB=http://127.0.0.1:5173 node tests/gallery.mjs /tmp/gallery
```

Use a database that you can spare, because it enters as several guests.

## Where things are

| Folder or file | Contents |
| --- | --- |
| `src/app/` | Addresses, who is signed in, the community, and the bar around every page |
| `src/lib/` | The only code that talks to the API, reading, changing, times and names |
| `src/ui/` | Parts that every page uses. See them at `/kit/`. |
| `src/screens/` | One folder for each page. Each loads when it is opened. |
| `src/styles/` | `tokens.css` with every colour and size, and `base.css` |
| `src/contracts.ts` | What the API offers, in words, for whoever builds a page |
| `tests/journeys.spec.ts` | Whole journeys, at three widths |
| `tests/demo.spec.ts` | The five-minute demonstration |
| `tests/quality.spec.ts` | Accessibility, keyboard, failures, long texts, motion and smoothness |
| Other `tests/*.spec.ts` | One for each group of pages |
