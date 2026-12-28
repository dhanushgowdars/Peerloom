# Owner acceptance walkthrough

**Status:** ready, and not yet performed. It uses the plain interface of Phase 4, and its commands fetch that version. The new design has [its own list](DEMO.md). Criteria 4.5 and 4.6 stay open until the owner has done it.

Allow about 45 minutes. A real session must end before it can be confirmed, so part 4 uses that wait.

Criterion 4.5 asks whether the journey works **unaided**. In each part, read the goal and try it first. Use the steps only when stuck, and note where you needed them. Appearance does not matter yet.

## Part 1: start the application on Windows

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Git](https://git-scm.com/download/win). No account, key or other service is needed. The first start also needs the internet.

| Step | Do this | Expected result |
| --- | --- | --- |
| 1a | Start **Docker Desktop** from the Start menu, and wait | It says that the engine is running |
| 1b | Open **PowerShell** from the Start menu | A window where you can type |
| 1c | Run the commands below, one at a time | The last one ends with `Healthy` for `db` and `api`. The first time takes a few minutes. |
| 1d | Open <http://localhost:8000> in your browser | The page is titled **Peerloom**, with **Sign in** below. It is plain on purpose. |

```powershell
cd $HOME\Documents
```

```powershell
git clone --branch phase-4-backend-completion https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals.git peerloom-walkthrough
```

```powershell
cd peerloom-walkthrough\backend
```

```powershell
docker compose up --build --wait
```

### If it does not start

| Message | What to do |
| --- | --- |
| `docker` is not recognised, or it cannot connect to the Docker API | Docker Desktop is not running yet. Wait, and open a new PowerShell window. |
| A port is already in use or not available, with 5432 | Run `$env:PEERLOOM_DB_PORT="5433"`, then the last command again |
| The same, with 8000 | Run `$env:PEERLOOM_API_PORT="8010"`, then the last command again. Use <http://localhost:8010> from then on. |
| Anything else | Run `docker compose logs --tail 100`, and [report it](#report-a-problem) |

## Part 2: the prepared sample accounts

**Goal:** look at suggestions, understand why each person is there, and agree a session between Asha and Olu.

The sample accounts need no password. Open **two separate windows**, so that two people can be signed in:

- **Window A:** a normal browser window
- **Window B:** a private window (Ctrl+Shift+N in Chrome and Edge)

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 2a | A | Press **Enter the sample space as a member** | You are **Asha**. One space is listed: Sample: Riverside Makers Club. |
| 2b | B | Open the same address, and press **Enter the sample space as an organiser** | You are **Olu** |
| 2c | A and B | Open the space | It says that none of these people are real |
| 2d | A | Open **Find people** | Six people, starting with **Ben: Figma**. His reasons include the skill, the level, Asha's own goal, shared free time and a possible swap. There is no score or percentage. |
| 2e | A | Further down, under **How am I connected to…**, choose **Olu** | A chain of names and skills from Asha to Olu |
| 2f | A | Under **What if I learned…**, choose **Figma** and **Advanced** | It names who Asha could then help. Nothing is saved. |
| 2g | A | At the top, choose the skill **Presenting**, and press **Show** | Several people, including **Olu** |
| 2h | A | Open **Ask Olu to teach me Presenting**, choose a time two or three days from now, and send it | **Presenting with Olu: waiting for an answer** |
| 2i | B | Open **Overview**, follow **1 request to answer**, and press **Accept** | The session is listed under **Coming sessions** as **Agreed** |
| 2j | B | Open the session, and press **Cancel this session** | A question names Asha as affected. **Go back** changes nothing. |
| 2k | B | Press **Cancel Presenting** | The session is **Cancelled** |
| 2l | A | Open **Overview**, then **Sessions**, then the cancelled session | Overview mentions the cancellation. The session offers other teachers, often Aarav, and says whether the time changes. If nobody fits, it says so. |

Sample data is renewed whenever the application starts. Accounts that you create yourself are kept.

## Part 3: two people of your own, from the start

**Goal:** as a helper and a learner who have never used it, agree a session that starts in a few minutes.

Press **Sign out** in both windows first. Window A is now the **helper**, and window B the **learner**. Invented addresses such as `helper@example.com` are fine, because no email is sent.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 3a | A | Press **I need an account**. Use the name `Helper`, an address, and a password of at least 10 characters. | **Your spaces**, with none yet |
| 3b | B | Do the same, with the name `Learner` | The same |
| 3c | A | Create a space called `Test Club` | You are in the space |
| 3d | A | Open **People**, and press **Create an invite** | A code, shown only once |
| 3e | B | Enter the code under **Join with an invite** | You are in Test Club, which suggests adding skills |
| 3f | A | In **My skills and time**, add **SQL** to teach, level **Advanced**. Add free time on any day, 18:00 to 20:00. | Both are listed |
| 3g | B | Add **SQL** to learn. Add free time on the same day, 18:00 to 21:00, and a goal for SQL. | All are listed |
| 3h | B | Open **Find people** | **Helper: SQL**, with the skill, the level, your goal, and the shared time 18:00 to 20:00 |
| 3i | B | Ask Helper. **Change the time to five minutes from now, and the minutes to 15.** | **SQL with Helper: waiting for an answer** |
| 3j | A | From **Overview**, accept it **before it starts** | **Teach SQL with Learner**, agreed |
| 3k | A | Open the session, write an agenda, and save it | **Plan saved.** |
| 3l | B | Open the session | The same agenda, and a note that you have 14 days after it ends to say whether it took place |

## Part 4: while the session runs

**Goal:** see what happens with a skill that nobody teaches, and manage an account.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 4a | B | Add **Hindi** to learn, and open **Find people** | It says that nobody teaches Hindi yet |
| 4b | A | Open **People** | Under **Skills wanted and offered**, Hindi is wanted by 1 and offered by 0 |
| 4c | B | Open **Account**, and try to change the password with a wrong current password | A clear refusal |
| 4d | B | Change it with the right one. Then sign out, and sign in with the new password. | It works, and the old password does not |
| 4e | A | Open **Account**, and press **Delete my account** | It is **not offered**, because Helper is the only organiser. Four steps explain how to hand over. Close it. |

## Part 5: confirm the session

**Goal:** confirm that it took place, and see what changed.

Wait until the end time, which is 15 minutes after the start. Then reload the page.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 5a | B | Open **Overview** | **1 session to confirm** |
| 5b | B | Open the session, and read the text under **What happened** | It gives the last moment to answer, 14 days after the end. It says that an unconfirmed session does not count as completed, does not appear in your connections, and changes no level. |
| 5c | B | Choose **Yes, it took place**, set your level to **Basics**, and save | Your answer is shown. It still waits for the other person. |
| 5d | A | Open the session, choose **Yes, it took place**, and save | **Took place** |
| 5e | B | Open **My skills and time** | SQL is now **Basics**, because you said so |
| 5f | B | In **Find people**, show **People I have had a session with** | Helper and you: completed, SQL |

You cannot see the end of the 14 days in this walkthrough. Automated tests move the clock to check it.

## Part 6: hand over, and delete an account

**Goal:** delete Helper's account without leaving Test Club unmanaged.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 6a | A | In **People**, press **Make Learner an organiser** | Learner is an organiser |
| 6b | A | In **Account**, press **Delete my account** | The effects are listed, and the password is needed |
| 6c | A | Enter it, and press **Delete my account for good** | You are signed out |
| 6d | A | Try to sign in again as Helper | The email or password is not correct |
| 6e | B | Reload, then open **Sessions** | The past session remains, with **Former member** instead of Helper |
| 6f | B | Open **People** | Only Learner is listed |

## Stop

This stops the application and keeps your data:

```powershell
docker compose down
```

To also erase everything that you entered, run `docker compose down --volumes` instead. Start it again with `docker compose up --wait`.

## Report a problem

Anything counts: an error, an unexpected result, or a moment when you did not know what to do. Send this for each one, in the chat or as a [GitHub issue](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/issues):

```text
Step:            (for example 3i)
What I did:
What I expected:
What happened:   (the exact words on the page)
How bad:         could not continue / confusing / small
```

Add a screenshot if it helps. For an error, also add the output of this command. The logs leave out names, addresses and messages.

```powershell
docker compose logs --tail 100 api
```

At the end, also answer these:

1. Which parts could you finish without reading the steps?
2. What was most confusing?
3. **Would the plain journey be useful to a real class or club?** If not, the roadmap says to revise the product before design starts.

## Results

Filled in from the owner's report. Each issue is then fixed, or listed with a reason, for criterion 4.6.

| Part | Date | Result | Issues |
| --- | --- | --- | --- |
| 1. Start | | Not run | |
| 2. Sample accounts | | Not run | |
| 3. Own accounts | | Not run | |
| 4. During the session | | Not run | |
| 5. Confirm | | Not run | |
| 6. Delete | | Not run | |
