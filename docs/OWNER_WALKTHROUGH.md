# Owner acceptance walkthrough

**Status:** ready, and not yet performed. It decides criteria 4.5 and 4.6, which stay open until the owner has done it. It was first written for the plain pages of Phase 4, and now uses the final interface, because that is what would be released.

Allow about 45 minutes. A real session must end before it can be confirmed, so part 4 uses that wait.

Criterion 4.5 asks whether the journey works **unaided**. In each part, read the goal and try it first. Open the hints only when stuck, and note where you needed them.

## Part 1: start it

Follow [Start it on Windows](DEMO.md#start-it-on-windows). To try YouTube as well, first do step 4 of [the key guide](YOUTUBE_SETUP.md#4-give-the-key-to-peerloom).

**Expected:** <http://localhost:8000> shows the first page of Peerloom.

## Part 2: as a guest

**Goal:** without any help, enter as a guest, find out who fits and why, and agree a session or a swap with that person.

**Expected:** every suggestion has reasons that you can check, and no percentage. The invented person answers when you press the button that starts with **Demo**.

<details><summary>Hints</summary>

The table under [Show it](DEMO.md#show-it) has every step.

</details>

## Part 3: two people of your own

Use two windows, so that two people can be signed in: **A**, a normal window, for the **helper**, and **B**, a private window (Ctrl+Shift+N), for the **learner**. If you are still a guest in A, sign out first. Invented addresses such as `helper@example.com` are fine, because no email is sent.

**Goal:** starting from two new accounts, agree a real session about SQL that starts within the next quarter of an hour and lasts 15 minutes.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 3a | A | Create an account called `Helper`, and a community called `Test Club` | You are shown the first steps, and are in the community |
| 3b | A | Offer to teach **SQL**, level **Advanced**. Add free time today that covers the next two hours. | Both are on **My profile** |
| 3c | A | Make an invite for the community | A code, shown only once |
| 3d | B | Create an account called `Learner`, and join with the code | You are in Test Club |
| 3e | B | Say that you want to learn **SQL**. Add the same free time, and a goal that needs SQL. | All are on **My profile** |
| 3f | B | Open **Discover** | Helper, with the reasons: the skill, the level, your goal and the shared time |
| 3g | B | Ask Helper for the next quarter of an hour, and 15 minutes | Helper has your request |
| 3h | A | Accept it **before it starts** | The session is agreed |
| 3i | A and B | Write an agenda in A, and read it in B | Both see the same agenda |

<details><summary>Hints</summary>

- 3b, 3e: **My profile** is in the menu behind your portrait. Free time has its own tab.
- 3c: **Community**, then the part for invites.
- 3g: **Find a time with Helper**. Under the hours, **Another start** has every quarter of an hour. For the length, choose the last option and enter 15.
- 3h: **Sessions**, then **Requests**. Reload the page if it is not there yet.

</details>

## Part 4: while the session runs

**Goal:** see what happens with a skill that nobody teaches, with a wrong password, and with a block.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 4a | B | Add **Hindi** to learn, and choose it in **Discover** | It says that nobody teaches it yet |
| 4b | B | In **Settings**, try to change the password with a wrong current password | A clear refusal |
| 4c | A | In **Settings**, try to delete the account | It is refused, because Helper is the only organiser. It explains how to hand over. |
| 4d | B | In **Resources**, search for a subject, such as `bread baking` | With a key: videos from YouTube, marked as not reviewed. Without one: a clear message and a link. |
| 4e | B | Search for the same again | The same answer, at once |

## Part 5: confirm the session

Wait for the end of the session, and reload.

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 5a | B | On **Home**, answer whether it took place: yes, and your level is now **Basics** | It waits for Helper |
| 5b | A | Say that it took place | **Completed** |
| 5c | B | Open **My profile**, **Connections** and **Progress** | SQL is Basics, Helper taught you SQL, and there is XP |

## Part 6: hand over, and delete an account

| Step | Window | Do this | Expected result |
| --- | --- | --- | --- |
| 6a | A | Make Learner an organiser, then delete Helper's account | You are signed out, and cannot sign in again |
| 6b | B | Open the past session | It remains, with **Former member** |

To stop, run `docker compose down`. To also erase everything that you entered, run `docker compose down --volumes`.

## Report

For each problem, in the chat or as a [GitHub issue](https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals/issues), without the key or anything private:

```text
Step:            (for example 3g)
What I expected:
What happened:   (the exact words on the page)
How bad:         could not continue / confusing / small
```

Then answer these. The answers are criterion 4.5:

1. Which parts could you finish without the hints?
2. What was most confusing?
3. Would this be useful to a real class or club?

## Results

Filled in from the owner's report. Each issue is then fixed, or listed with a reason, for criterion 4.6.

| Part | Date | Result | Issues |
| --- | --- | --- | --- |
| 1. Start | | Not run | |
| 2. Guest | | Not run | |
| 3. Own accounts | | Not run | |
| 4. During the session | | Not run | |
| 5. Confirm | | Not run | |
| 6. Delete | | Not run | |
