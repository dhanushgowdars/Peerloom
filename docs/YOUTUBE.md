# Searching YouTube

**Status:** built and tested with invented answers, and **working with a real key** on the [live demonstration](https://peerloom.onrender.com). **Update when:** a limit, a rule of YouTube or a step of the search changes.

Peerloom has 76 lessons whose links and titles were checked by a program, and whose levels were set by hand. For every other subject, anyone who is signed in can search YouTube through its official Data API. Results keep YouTube's words and order, stand apart from the checked lessons, and are labelled as not reviewed. To switch this on, see [setting up the key](YOUTUBE_SETUP.md).

**Contents:** [A search](#a-search-step-by-step) · [Limits](#limits) · [When it fails](#when-something-goes-wrong) · [Retention](#how-long-anything-is-kept) · [Privacy](#privacy) · [Key](#the-key) · [YouTube's rules](#youtubes-rules) · [Not verified](#not-verified)

## The problem to solve

YouTube gives one project 100 searches a day, for everyone together. One busy class could use them in minutes. So Peerloom asks as rarely as it can, shares each answer, and always has something useful to show when it may not ask.

## A search, step by step

```mermaid
flowchart TD
  A["Someone presses Search"] --> B(["Under 120 in an hour?"])
  B -->|"yes"| C(["Same search answered<br/>in the last 7 days?"])
  C -->|"no"| D["Wait for others with<br/>the same search,<br/>and look again"]
  D -->|"still none"| F(["Quota left for this<br/>person and server?"])
  F -->|"yes: count it first"| G["Ask YouTube, then<br/>read the lengths"]
  G -->|"answered"| H["Store the answer"]
  H --> Z["Show the results"]
  C -->|"yes"| Z
  D -->|"found"| Z
  F -->|"no"| Y["Look for an answer<br/>up to 28 days old"]
  G -->|"failed"| Y
  Y -->|"found"| Z
  Y -->|"none"| X["Say why, and link to the<br/>same search on YouTube"]
  B -->|"no"| X
```

1. **Validate.** The words have 2 to 80 characters. Level, kind and language are optional. Anything else is refused with `invalid_input`.
2. **Look in the store.** A search is the same when its words match, ignoring capitals and extra spaces, and so do level, kind and language. This uses no quota. A server without a key stops before this step, with `off`.
3. **Join equal searches.** A PostgreSQL advisory lock on the search lets one request ask, even across several server processes. The others wait, look in the store again and find the answer.
4. **Reserve quota.** The counts are raised and saved *before* the call. If any limit is passed, everything is taken back and YouTube is not asked. It is not asked during a [pause](#when-something-goes-wrong) either. A call that fails still counts, because YouTube may have counted it too.
5. **Ask.** At most 12 results, with `safeSearch=strict`. The API cannot filter by level, so the level and the word "tutorial" are added to the words. The language is a preference and not a filter.
6. **Read the details.** One more call for videos and one for playlists add lengths and numbers of videos. If this fails, the results are shown without them.
7. **Store and answer.** Nothing that came back is trusted: identifiers, addresses of pictures, dates and text are checked one by one, and an unusable result is left out.

No database transaction is open during a call. A request that waits for YouTube holds one database connection, so at most four may do so at once in each server process.

The search is sent only when someone presses the button, never while they type. **Ideas** for what to search come from one's own skills and goals, and do not ask YouTube.

## Limits

From [`limits.py`](../backend/app/videos/limits.py), [`service.py`](../backend/app/videos/service.py), [`youtube.py`](../backend/app/videos/youtube.py) and the settings.

| Limit | Value | Counts |
| --- | --- | --- |
| Whole server | 90 a day. `PEERLOOM_YOUTUBE_DAILY_SEARCHES` can set 0 to 100. | Searches sent to YouTube |
| One person | 10 a day | Searches sent to YouTube |
| One guest | 3 a day | Searches sent to YouTube |
| All guests and sample accounts together | 10 a day | Searches sent to YouTube |
| One account | 120 in an hour | Every search, also those answered from the store |
| At the same time | 4 for each server process | Searches and re-reading |
| Results | 12 | |
| Waiting for a free place, for an equal search | 1 second, 10 seconds | |
| Waiting for YouTube | 4 seconds for each step, 8 seconds to read an answer | |
| Size of an answer | 5,000,000 bytes | |
| Videos in one session | 10 | |

A day ends at midnight in California, as YouTube's does, also when the clock changes there. Counts are kept in PostgreSQL, so all server processes share them and a restart does not reset them.

Reading details again uses a separate allowance at YouTube, 10,000 calls a day. Peerloom does not count those calls.

## When something goes wrong

The search answers `200` in every case below. `state` says what happened, and `search_url` opens the same search on YouTube itself.

| `state` | When | What Peerloom does |
| --- | --- | --- |
| `ok` | There is an answer, new or stored. It can be empty. | `read_at` says when YouTube was asked |
| `off` | The server has no key | Never asks. Stored answers are not shown either. |
| `used_up` | The server's 90 are used, or YouTube says that the quota is | Stops asking until the day ends. `again_at` says when. |
| `wait` | One person's limit, or that of all guests, is reached | `again_at` says when to try again |
| `unavailable` | YouTube failed or was too slow, or too many searches were waiting | Can be tried again at once, except during a pause |

- **An older answer is better than none.** After `used_up`, `unavailable` and a daily `wait`, a stored answer up to 28 days old is shown with its date, as `ok`. The limit of 120 an hour has no such step.
- **A pause.** After three failures in a row, YouTube is not asked for one minute. Being out of quota is not such a failure.
- **Always there.** The checked lessons, shared paths and saved videos do not depend on YouTube.

## How long anything is kept

YouTube allows its data to be kept for 30 days, then it must be read again or deleted.

| Age | What happens |
| --- | --- |
| Up to 7 days | The same search is answered from the store |
| Over 20 days | Details of a saved video, or one in a session, are read again when someone opens that list |
| Up to 28 days | A stored search may still help when YouTube cannot be asked |
| Over 28 days | Details are no longer shown, even if they are still stored. The clean-up deletes the search and the details. |
| 30 days | YouTube's limit. The two days between are a margin. |

A video that someone saved, finished or added to a session keeps its place and its link, without title or picture. When its list is next opened, YouTube is asked for the details again, at most once a day. Other videos are deleted.

**The clean-up runs** after each new search, when old details are read again, when a guest enters, and when the database is prepared at start. A server can also sleep for weeks. For that, the workflow [`demo-cleanup.yml`](../.github/workflows/demo-cleanup.yml) runs `python -m app.cli guests clean` every day at 20:23 UTC. It connects to the database directly, so the server is not woken. **It does nothing until the owner switches it on** with the variable `DEMO_CLEANUP` and the secret `DEMO_DATABASE_URL`, as the [deployment guide](DEPLOYMENT.md) explains. Elsewhere, run the same command daily.

## Privacy

| Who | Learns |
| --- | --- |
| Google, from the server | The words, level, kind and language, and the address of the server. Nothing says who searched. |
| Google, from the browser | The visitor's internet address, because pictures load from `i.ytimg.com`. Also when someone opens a video. No page of Peerloom is named to it. |
| The database | A hash of the search, the results and the time. Not the words, and not who searched. Daily counts are kept under a hash. |
| Other people | Nothing about a search. Saved and finished videos are one's own. Everyone in a session sees the videos added to it. |

- Opening a video is not recorded. "Finished" is what the person says, and gives no XP (D91).
- The hash is not encryption. Someone with the database could test whether a guessed search was made, but not by whom.
- The server's list of requests leaves out everything after the `?` in an address.

## The key

One key serves the whole server. It comes from `PEERLOOM_YOUTUBE_API_KEY`, and never reaches the browser.

- It is sent in the header `X-Goog-Api-Key`, and **never in an address**, where it could end up in logs.
- Redirects are not followed, so the key goes to `youtube.googleapis.com` only.
- The log gets one safe word, such as `403_quotaExceeded`. It never gets the key or the search.
- Settings hide it when they are printed. Python's own message about a malformed key would repeat it, so that message is dropped.

[`test_videos.py`](../backend/tests/test_videos.py) checks each of these. One place outside Peerloom's control: `docker compose config` prints the key.

## YouTube's rules

The full [comparison with Google's pages](evidence/complete/README.md#youtubes-rules) is in the evidence. It is not a review by Google or a lawyer.

| Rule | Here |
| --- | --- |
| Do not change results or mix them with others | YouTube's words and order, in a part of their own |
| Show the logo, linked to YouTube | Beside the results, unchanged |
| Link the terms, and have a privacy policy | Under the search. The page **Privacy** names YouTube and Google. The owner still has to agree with its text (D94). |
| Read again or delete within 30 days | After 20 days, and at the latest after 28 |
| No way around the quota | One project, and at most 90 of its 100 searches |

## Not verified

- **One real search is checked, and not every case.** The [check of the live server](evidence/release/README.md) found 11 results for "bread baking", and the same search was not sent twice. All automated tests use a [stand-in](../backend/tests/fake_youtube.py) that answers in the form of Google's documentation. If YouTube answers differently, no test here would notice.
- The screenshots of a search show invented results.
- How good real results are for a subject, a level or a language is not known.
- The quota of 100 searches was read on Google's page on 29 December 2026. It was not tried.
- The clean-up workflow ran against the hosted database by hand on 30 December 2026, and found nothing to delete yet. A run with something to delete was only rehearsed on a local database.

The first real check is [step 6 of the set-up](YOUTUBE_SETUP.md#6-check-that-it-works).
