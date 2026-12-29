# Learning resources

The list is in [backend/seeds/resources.py](../backend/seeds/resources.py): 76 links with a title, publisher, kind, skill, levels and language, and two shared paths ("Python from zero, together" and "Git from zero, together"). `python -m app.cli setup` loads it.

## Checking

```bash
cd backend
uv run python -m app.cli check-links --record ../docs/evidence/resources/checked.csv
```

- A YouTube video or playlist is asked for its title and channel (oEmbed). Both must be exactly as listed.
- Any other page must answer 200 and contain the listed title.
- The command needs the internet. The server never opens a link. Tests compare the list with [the last record](evidence/resources/checked.csv) and stay offline.

Last checked on 29 December 2026: all 76 passed.

**What the check does not show:** that a page is good, complete or current. Levels and languages were judged by hand from titles, channel descriptions and video titles. Nobody watched the videos, and the audio language could not be checked automatically.

## Changing the list

1. Open the link and copy its title as it is.
2. Add or remove the entry, run the check, and set `CHECKED_ON`.
3. A link that is taken off is marked `retired` at the next load. It is no longer listed, but stays where someone saved it or added it to a session.

A link whose skill is not in the database is left out at load time.

## Left out

The Java Programming course of the University of Helsinki, because its own page calls it a legacy course that is no longer maintained.

## Search

When a skill is chosen, the API also returns a YouTube search for "skill, level, tutorial, language". Show it as "Web search, not reviewed".

Anyone can also search YouTube itself for any subject. That is separate from this list, needs a free key, and nobody reviews what it finds (D87). See [setting up the key](YOUTUBE_SETUP.md).
