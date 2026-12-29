# Complete scope: progress

The [complete scope](../COMPLETE_SCOPE.md) says what and why. This page says where the work is. Everything is built. What is left is the owner's: see the [handoff](../HANDOFF.md#next-action).

Every worker follows [the contract](../../frontend/src/contracts.ts), which was written before the code.

| Wave | Package | Branch | Owns | State |
| --- | --- | --- | --- | --- |
| 0 | WP0 Contract, tables, registries | `peerloom-complete` | Migrations, `openapi.json`, `app/main.py`, shared files | Done |
| 0 | F0 Frontend foundation | `wp/f0` | `frontend/src` shell and styles | Merged |
| 1 | WP1 and WP2 Profiles and matching | `wp/matching` | `app/about`, `app/profiles`, `app/discovery`, `app/sessions`, `engine/together.py`, `engine/combine.py`, `benchmark/together` | Merged |
| 1 | WP4 and WP5 Resources and activity | `wp/learning` | `app/resources`, `app/activity`, `app/events`, `seeds/resources.py` | Merged |
| 1 | WP6 Guests | `wp/guests` | `app/guests`, `seeds/guests.py`, `seeds/sample.py` | Merged |
| 1 | WP3 Discovery and pairs | `wp/network` | `app/network`, `app/accounts`, `app/deps.py` | Merged |
| 2 and 3 | F1 to F5 Screens (F6 was divided among them) | `wp/f1` to `wp/f5` | One route group each | Merged |
| 4 | WP8 and F7 Integration | `peerloom-complete`, `wp/f7` | Everything | Merged |
| 5 | WP9 Documents, pictures, pull request | `peerloom-complete` | `docs` | Done |
| Last | R1 YouTube in the API | `wp/r1` | `app/videos` | Merged |
| Last | R2 Blocks and names | `wp/r2` | `app/network`, `app/accounts` | Merged |
| Last | R3 Resources and navigation | `wp/r3` | `screens/resources`, `src/app` | Merged |
| Last | R4 Look and wording | `wp/r4` | Other screens, `src/styles`, `src/ui` | Merged |

Results, workers and commits are in the [evidence](../evidence/complete/README.md).
