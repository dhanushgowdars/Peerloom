# Phase 0 evidence

Checked on 28 December 2026 with Node 22.24 and Python 3.13 on Linux. The original app was tested from a separate copy, compared with `skill-sync/` and found identical. Nothing in `skill-sync/` was changed.

No CI is configured, so every result below was produced by hand.

| ID | Result | How it was checked |
| --- | --- | --- |
| 0.1 | Passed | See "Legacy checkpoint" below |
| 0.2 | Passed | README compared with the source, and every endpoint called. See "Original API". |
| 0.3 | Passed | Listed in the [README](../../ORIGINAL_PROTOTYPE.md#known-limitations) |
| 0.4 | Passed | See "Scope of the change". The one script checks Markdown and is not part of the app. |
| 0.5 | Passed | The [roadmap](../../PEERLOOM_ROADMAP.md) covers each topic. Its three diagrams rendered in Mermaid 11. |
| 0.6 | Passed | See "Commit identity" |

## Legacy checkpoint

```bash
git ls-remote --tags origin legacy-v0
```

```text
86cd31d75df71b00712a0d854b3fabe8fb1eec63	refs/tags/legacy-v0
```

The tag points directly to the original commit. The owner published it with a [release](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/releases/tag/legacy-v0) on 28 December 2026.

## Scope of the change

```bash
git diff --stat legacy-v0..HEAD -- . ':!docs' ':!README.md'
```

Expected result: no output, because only `docs/` and `README.md` differ.

## Original API

Called through Flask's test client on the unchanged copy.

| Request | Status | Note |
| --- | --- | --- |
| `GET /api/recommend/1` | 200 | |
| `GET /api/recommend/1?skill=Java` | 200 | Empty list. This is the failing case behind criterion 2.5. |
| `GET /api/graph-data` | 200 | |
| `GET /api/user-stats/1` | 200 | |
| `GET /api/teacher/stats` | 200 | |
| `POST /api/refresh-data` | 200 | |
| `GET /roadmap`, `/api/roadmap/1`, `/recommend`, `/graph-data` | 404 | Paths the old README listed, and one variation |

## Original frontend

| Command | Result |
| --- | --- |
| `npm run build` | Passed. 469.06 kB of JavaScript, 151.83 kB compressed. |
| `npm run lint` | **Failed** with 10 errors and 1 warning. These were there before Phase 0. |

## Commit identity

```bash
git log --format='%h %an <%ae> | %cn <%ce>' legacy-v0..HEAD
```

Expected result: the owner's name and email as both author and committer on every line.

## Documentation

```bash
python3 docs/evidence/check_docs.py
```

Expected result: "No problems found".

## Not verified

- The original Docker set-up, because Docker was not running
- The licences of the design tools in the [frontend roadmap](../../FRONTEND_ROADMAP.md#intended-toolkit)
