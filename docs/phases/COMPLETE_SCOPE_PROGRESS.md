# Complete scope: progress

The [complete scope](../COMPLETE_SCOPE.md) says what and why. This page says where the work is. If work stops, continue at the first package that is not done.

Every worker follows [the contract](../../frontend/src/contracts.ts), which was written before the code.

| Wave | Package | Branch | Owns | State |
| --- | --- | --- | --- | --- |
| 0 | WP0 Contract, tables, registries | `peerloom-complete` | Migrations, `openapi.json`, `app/main.py`, shared files | Done |
| 0 | F0 Frontend foundation | `wp/f0` | `frontend/src` shell and styles | In progress |
| 1 | WP1 and WP2 Profiles and matching | `wp/matching` | `app/about`, `app/profiles`, `app/discovery`, `app/sessions`, `engine/together.py`, `engine/combine.py`, `benchmark/together` | In progress |
| 1 | WP4 and WP5 Resources and activity | `wp/learning` | `app/resources`, `app/activity`, `app/events`, `seeds/resources.py` | In progress |
| 1 | WP6 Guests | `wp/guests` | `app/guests`, `seeds/guests.py`, `seeds/sample.py` | In progress |
| 1 | WP3 Discovery and pairs | `wp/network` | `app/network`, `app/accounts`, `app/deps.py` | In progress |
| 2 | F1 to F6 Screens | `wp/f*` | One route group each | Waits for F0 |
| 4 | WP8 and F7 Integration | `peerloom-complete` | Everything | |
| 5 | WP9 Documents, pictures, pull request | `peerloom-complete` | `docs` | |
