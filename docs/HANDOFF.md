# Handoff

Start here when resuming work. This page describes the present only. Rewrite it at the end of every phase, or whenever work pauses.

**Last updated:** 29 December 2026

## Where things stand

- **Phases 0 to 3 are complete** and merged.
- **Phase 4 is built and verified.** Pull request 5 is waiting for the owner. The [evidence](evidence/phase-4/README.md) covers every criterion except 4.5 and 4.6, which need the owner.
- **The API is frozen.** A test fails on any change that is not recorded.
- **The first design of Phase 5 was rejected** (D71). It stays on `design/peerloom-frontend`, in draft pull request 6.
- **The [complete scope](COMPLETE_SCOPE.md) is built and tested** on `peerloom-complete`, with concept A for every page (D74, D75). It waits for the owner in a pull request. The [final refinements](COMPLETE_SCOPE.md#19-final-refinements) are included: YouTube, account-wide blocks, chosen names and a last pass over the screens. The [evidence](evidence/complete/README.md) covers all 50 criteria except C38 and the owner's part of C49 and C50.
- The original app in `skill-sync/` is unchanged and preserved as `legacy-v0`.

## What works now

Everything in the [README](../README.md#what-it-does): from first steps or guest entry, through finding someone in a community or beyond it, to a confirmed session, lessons and progress. The interface is in [`frontend/`](../frontend/README.md), and the Docker demo serves it at <http://localhost:8000>. The [demonstration](DEMO.md) takes five minutes.

## Next action

All of this is for the owner:

- Look at the finished screens, with the [demonstration](DEMO.md), and accept them or list what to change (C38).
- Make a free YouTube key and try one real search, with [this guide](YOUTUBE_SETUP.md). The search was tested only with invented answers.
- Before a public release: a privacy policy that names YouTube's services, and email confirmation before strangers can meet.
- Decide in which order to merge. `peerloom-complete` contains everything of pull request 5.
- Decide separately about a public deployment. Nothing is deployed.

Still open from Phase 4:

1. The owner tries the journey for criterion 4.5, using the [walkthrough](OWNER_WALKTHROUGH.md), and lists what was confusing.
2. Each item is fixed, or listed with a reason, for criterion 4.6. Record both in the evidence.
3. The owner merges pull request 5. D61 and D63 are approved. The merge commit is the stable backend checkpoint.
4. The owner publishes the tag for Phase 3. The cloud environment tried again on 28 December and was refused with HTTP 403. The commands name the commit, so they can be run at any time:

   ```bash
   git fetch origin main
   ```

   ```bash
   git tag -a m3-sessions d530dd8055fcdef4c97082579a822a3f20e37be4 -m "Phase 3: backend sessions complete"
   ```

   ```bash
   git push origin m3-sessions
   ```

## Read in this order

1. [Master roadmap](PEERLOOM_ROADMAP.md), for scope, phases and acceptance criteria
2. [Decision log](DECISION_LOG.md), for decisions from D21 onwards
3. [Phase procedure](phases/README.md), for status and required steps
4. The technical document for the work in hand:

| Topic | Document |
| --- | --- |
| Requirements, permissions, terms | [Product specification](PRODUCT_SPECIFICATION.md) |
| Modules and request handling | [Architecture](ARCHITECTURE.md) |
| Tables, constraints, locking | [Database design](DATABASE_DESIGN.md) |
| Endpoints and errors | [API contract](API_CONTRACT.md) |
| Ranking, reasons, benchmark | [Recommendation engine](RECOMMENDATION_ENGINE.md) |
| Suites and reporting | [Testing strategy](TESTING_STRATEGY.md) |
| Threats and controls | [Security](SECURITY.md) |
| Colours, type, motion, words | [Design system](design/brand/README.md) |
| Design stages and toolkit | [Frontend roadmap](FRONTEND_ROADMAP.md) |
| What each page needs from the API | [From interface to API](FRONTEND_BACKEND_MAP.md) |

## Reference points

| | |
| --- | --- |
| Original project | `86cd31d75df71b00712a0d854b3fabe8fb1eec63`, tag `legacy-v0` |
| Phase 0 | `471d6afcebfc9696589cd65c2f2a3ef31ea73791`, tag `m0-baseline` |
| Phase 1 | `9c338dd12198511d7286d1245ca1bb9eaab3b94a` |
| Phase 2 | `888b5ee16e0a7b2e085fa8d892c1e1db5a877f99` |
| Phase 3 | `d530dd8055fcdef4c97082579a822a3f20e37be4` |
| Phase 4 code | `fd4db29`, branch `phase-4-backend-completion` |
| Phase 5 code | `1617628`, branch `design/peerloom-frontend` |
| Design concepts | `4038ec1`, branch `design/peerloom-v2` |
| Complete scope, plan | `48536a4`, branch `plan/complete-scope` |
| Complete scope, code | branch `peerloom-complete` |
| Next tag | `m3-sessions`, on `d530dd8` |

## Things to know

- **Adding an endpoint inside a space** needs an entry in `backend/tests/test_permissions.py`. The build fails without one.
- **Adding a permission** means changing `backend/app/permissions.py` and the table in the product specification together. A test compares them.
- **Locking several rows** must follow the [locking order](DATABASE_DESIGN.md#locking-order).
- **Cancelling needs the version from the preview.** This is how people see exactly whom they affect.
- **Tests move time with the `clock` fixture.** Code must use `app/clock.py`, never the system time directly.
- **Changing the API** means updating `docs/api/openapi.json` with one command, and the history in the [contract](API_CONTRACT.md#change-history).
- **Adding a refusal code** needs a row in the contract. A test compares them.
- **Work that adds something to an account** must call `lock_account` first, so that nothing survives a deletion.
- **Browser tests use the built interface.** Run `npm run build` before them.
- **Building or changing a page** starts with [the guide](../frontend/BUILDING.md). Look at the pictures afterwards with `tests/gallery.mjs`.
- **Colours have one meaning each.** See the [design system](design/brand/README.md) before adding one.
- **Changing a ranking rule** needs a new `RULES` value in `backend/engine/__init__.py`, new benchmark seeds, and a new results folder. Keep the old results. CI fails if the committed results cannot be reproduced.
- **The checker in `backend/tests/engine/` must never import the engine's functions.** It is a second opinion.
- **Changing the sample data** changes its fingerprint in `backend/tests/test_sample.py`. Update it only on purpose.
- **Each person has one row for each skill and direction.** Weekly limits are on the membership.
- **Git identity.** A new environment may use a different default. Set the name and email used on commit `0cbee16` for this repository, then check both the author and committer. Leave out co-author trailers and session links.
- **Signatures.** Commits made in the cloud environment appear as "Unverified" on GitHub, because the signing key is not registered to the owner.
- **PostgreSQL in the cloud environment.** The programs are installed but not running. Start a temporary server, or run `dockerd`.
- **A YouTube key** belongs only in `backend/.env`, which Git ignores. Tests never use the network.
- **Do not repeat the product research.** Its conclusions are in the roadmap.

## Waiting on the owner

| Item | Needed by |
| --- | --- |
| The walkthrough for 4.5 | Before a release. The roadmap says to revise the product if the journey is not useful. |
| C38, C49 and C50 | Before merging the complete scope |
| Name, licence, hosting and the future of `skill-sync/` | Phase 6 |
