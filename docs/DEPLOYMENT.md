# Public demonstration, free of charge

**Status: live at <https://peerloom.onrender.com>** since 30 December 2026, from commit `4038b43`. The owner created the server and the database with these steps. [What was checked](evidence/release/README.md)

What is public is a **demonstration for guests only**. It has no accounts, everyone in it is invented, and each guest has a private copy. Discovery of strangers is off, and the server refuses to start if real accounts and discovery are combined.

## Where it runs

| Part | Host | Free plan, as published by the host |
| --- | --- | --- |
| Pages and API, one Docker image | [Render](https://render.com/docs/free), web service | 750 hours a month. Sleeps after 15 minutes without a visit, and needs about a minute to wake. |
| Database | [Neon](https://neon.com/docs/introduction/plans), PostgreSQL 16 | 1 GB, and 100 hours of a full processor a month, which is 400 hours at the smallest size. Sleeps after 5 minutes. No end date. |

Read on 29 December 2026, through a search of the hosts' own pages. The hosts can change their plans, so look at both pages before you start. **If either asks for a payment card, stop, and decide first.** Some people report that Render asks for one to check who they are. Without a card there is nothing to charge: at a limit, the service pauses until the next month.

**Not used, and why:**

- **Vercel.** It would work, but adds nothing. The image already sends the pages and the API from one address. A second host in front would add a second proxy, hide the visitor's address and mean two places to deploy. Its free plan is for non-commercial use only.
- **Render's own free PostgreSQL.** It is deleted after 30 days.

**Render's hours are shared** by every free service in the same workspace. A visit costs the time of the visit and 15 minutes more. If all of them are used up, Render pauses every free service there until the next month. Nothing here keeps the server awake, and the daily clean-up does not touch it.

**What a visitor notices:** the first visit after a pause takes about a minute. In a rehearsal with Render's published limits, a tenth of a processor and 512 MB, the server itself started in 16 seconds with an empty database and 14 seconds later on, used 119 MB, and let a guest in within one second. The network to Neon was not part of that.

## 1. Merge, in this order

Done on 29 December 2026. Pull requests 5 and 7 are merged with a merge commit each, and `main` was then exactly the tested commit. Pull request 6 is closed without merging. Pull requests 8 and 9 followed. What remains is the tag for Phase 3, with the commands in the [handoff](HANDOFF.md#next-action).

## 2. Before anything is created

- [x] CI is green on `main`: all 7 jobs, on the deployed commit `4038b43`
- [ ] The [walkthrough](OWNER_WALKTHROUGH.md) is done (4.5), and its issues are handled (4.6)
- [ ] You have read the page **Privacy** in Peerloom, and agree with every sentence
- [x] You have approved the deployment

## 3. Make the database at Neon

1. Sign up at <https://neon.com> with GitHub, on the **Free** plan.
2. Create a project: name `peerloom`, PostgreSQL **16**, region **AWS Asia Pacific (Singapore)**. The region cannot be changed later, and should be the same as the server's.
3. In the settings of its compute, set the largest size to **0.25**. A larger one uses up the free hours faster.
4. Press **Connect**, switch **Connection pooling off**, and copy the address. It begins with `postgresql://`. It contains the password, so treat it like one.

The project must be new and empty. Never use a database with real accounts.

## 4. Make the server at Render

1. Sign up at <https://render.com> with GitHub, on the free **Hobby** workspace. Give it access to this repository only.
2. Press **New**, then **Blueprint**, and choose this repository. Render reads [`render.yaml`](../render.yaml), which holds every setting except two secrets. It names **one** web service on the plan `free`, and no database, disk, cron job or worker. If Render lists anything else, or a price, stop.
3. Render asks for the two. Paste them there and nowhere else:
   - `PEERLOOM_DATABASE_URL`: the address from Neon
   - `PEERLOOM_YOUTUBE_API_KEY`: the key. If you also use it on your own computer, make a second key for the server, in the **same** Google project: YouTube allows only one project for each application.
4. Check that the plan says **Free**, and apply. The first build takes some minutes.
5. Open the log. It should end like this:

```text
The database is ready.
Removed 0 expired guest copies.
[ok] PostgreSQL is 15 or later
[ok] The tables are up to date. If not, run setup.
[PROBLEM] PostgreSQL keeps the contents of refused rows out of its log. …
[ok] …
Not ready.
```

**One `[PROBLEM]` line, about the log, is expected.** Neon does not let its customers change that setting. If the database refuses a row, Neon's own log could quote it. That is acceptable only because guests are invented. It is one more reason not to open real accounts there. Any other `[PROBLEM]` means: stop, and report it.

## 5. The daily clean-up

Google allows details of videos to be kept for 30 days, and guests are promised that their copy is deleted. A sleeping server cannot do that, and cron jobs at Render cost money. So [a small job at GitHub](../.github/workflows/demo-cleanup.yml) does it, which is free for a public repository. It speaks to Neon directly. The server is not woken, and none of Render's hours are used.

In the repository, open **Settings**, **Secrets and variables**, **Actions**:

1. Under **Secrets**: a new one called `DEMO_DATABASE_URL`, with the address from Neon
2. Under **Variables**: a new one called `DEMO_CLEANUP`, with the value `on`
3. Open **Actions**, **Demo clean-up**, **Run workflow**. It should end green, with "Removed … expired guest copies."

Details are read again after 20 days, and cleared after 28. That leaves two days in case a run fails. GitHub writes to you when one does.

**One thing to remember:** GitHub switches such jobs off after 60 days without any activity in the repository. Put a reminder in your calendar for every 50 days: open **Demo clean-up** and look at its last run. If it was switched off, press **Enable workflow** and run it once. The server also cleans up each time it starts and each time a guest enters.

## 6. Check it, before you share the address

Open **Actions**, **Demo check**, **Run workflow**, and enter the address. It takes about 20 minutes, and ends with "All checks passed." [The script](../backend/check_live.py) looks at:

- the first page, HTTPS and the protective headers
- that nobody can make an account, and that discovery of strangers is off
- that one guest cannot open anything of another
- a real search of YouTube, and that the same search is not asked twice
- that what a guest saved is still there after the server slept and started again

**After the pause, 502 is a normal first answer.** Render's proxy can refuse a request at once while the server behind it still sleeps. So the script asks again, for five minutes at most, until the application itself says that it and its database are ready. Only then does it look for the same guest and the same saved goal, once and without a second try. If it fails with "It had been asleep", someone visited during the pause. Run it again.

Then look yourself, which takes five minutes:

| Do this | Expected result |
| --- | --- |
| Open the address | The first page, with **Try as guest** and without **Create an account** or **Sign in** |
| Open **Privacy** at the foot of the page | The notice, naming Render, Neon and YouTube |
| Enter on your phone, without Wi-Fi, and search **Resources** for `bread baking` | Videos with pictures and YouTube's mark. Each opens on YouTube. |
| In Google's console, look at the quota of the API | One search was used for all of this |

The address is in the [README](../README.md). Also put it into the field **Website** of the repository.

## Changing it, and switching it off

- **A new version:** Render does not deploy by itself. After a merge, press **Manual Deploy**. The database is brought up to date when the server starts.
- **Switch it off:** press **Suspend** in Render's settings of the service. Also delete the server's YouTube key.
- **A leaked secret:** make a new password in Neon, or delete the key at Google, and enter the new one at Render.
- **A backup** is not needed: nothing in it is worth keeping. To begin again, make a new project at Neon.
- **An address of your own:** also set `PEERLOOM_ALLOWED_ORIGINS` to `["https://your-address"]` at Render. Otherwise every button is refused.

## Limits

- YouTube gives 100 searches a day to the whole Google project, on your computer and on the server together. The server uses 90 at most, and all guests together 10. When these are used up, the page says so.
- 20 guests can enter from one address in an hour, and 200 can be inside at once. A class behind one address may meet the first limit.
- One server, one small processor: many people at the same moment will wait.
- Render or Neon can pause a free service. Neither promises that it stays available.

## Before real accounts

This guide does not cover them. They would first need confirmation of email addresses, a way back for a forgotten password, someone who handles reports, a decision and advice on younger users, a database whose log can be controlled, backups, and a privacy notice that was checked for this use. See [Security](SECURITY.md#before-any-public-deployment). Discovery of strangers stays off until all of that exists.
