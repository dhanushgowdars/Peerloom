# Scope review, 29 December 2026

Five reviews of the code at `30e9974`, made side by side, each with one question. They are working notes with exact file and line references. The [complete scope](../../COMPLETE_SCOPE.md) is the result, and it wins where they differ.

| Review | Question |
| --- | --- |
| [Requirements](requirements.md) | What did Skill Sync promise, what exists, and which decisions conflict? |
| [Matching](matching.md) | How does ranking work, and what do the three kinds of partner need? |
| [Sessions, resources, activity](sessions-resources-activity.md) | What is the smallest complete version of each? |
| [Screens and guests](screens-and-guests.md) | Which screens, and how does a guest get in within a minute? |
| [Security and privacy](security-and-privacy.md) | How can strangers work together without weakening communities? |

## Where the reviews differed

| Topic | Options | Chosen, and why |
| --- | --- | --- |
| Working with strangers | One open community, or private pairs | Pairs. Nothing is shown to people who have not agreed. |
| Session without a teacher | Empty `teacher`, or the host stays there | The host stays there. The frozen API keeps its promise. |
| Free time in discovery | Never, or weekday and part of day | Rough times that the person writes for this purpose |
| Life of a guest | 24 hours, or 2 hours idle and 8 at most | The shorter. A new copy takes milliseconds. |
| XP | Only sessions, or also logs and resources | Both, but only sessions count for the leaderboard |

## Measured

[`guest_copy_prototype.py`](guest_copy_prototype.py) copied the sample 200 times inside PostgreSQL 16, in a throwaway database on the development machine: 575 rows for each copy; 13.4 ms median, 16.1 ms at the 95th percentile and 24.8 ms at most; 28.8 MB for all 200. Deleting a copy took 5.8 ms (median of 50). Other guests and the original were unchanged. It ran one copy at a time, so it says nothing about many at once.

## Not verified

- No learning resource in the third review has been opened. The sites could not be reached from here.
- Limits, XP values and times are proposals, not measurements.
- The search over 50,000 people has been designed, not built or timed.
