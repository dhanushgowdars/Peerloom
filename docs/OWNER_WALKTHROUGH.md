# Owner acceptance walkthrough

**Status:** ready, and not yet performed. It decides criteria 4.5 and 4.6, which stay open until the owner has done it. The look of the screens (C38, C49 and the owner's part of C50) is accepted separately. Everything else is covered by automated tests, so this is only what a person has to judge.

Allow about 40 minutes, part of it waiting: a real session must end before it can be confirmed.

Criterion 4.5 asks whether the journey works **unaided**. Read each goal and try it first. Open the hints only when stuck, and note where.

## 1. Start (5 minutes)

Follow [Start it on Windows](DEMO.md#start-it-on-windows), and open <http://localhost:8000>.

## 2. As a guest (5 minutes)

**Goal:** enter as a guest, find out who fits and why, and agree a session or a swap with that person.

**Expected:** reasons that you can check, and no percentage. The invented person answers when you press the button that starts with **Demo**.

## 3. Two people of your own (10 minutes)

Use a normal window for the **helper** and a private one (Ctrl+Shift+N) for the **learner**. If you are still a guest, sign out first. Invented addresses such as `helper@example.com` are fine, because no email is sent.

**Goal:** make two accounts and one community. Let the learner find the helper, ask for a session about SQL that starts within the next quarter of an hour and lasts 15 minutes, and let the helper accept it.

**Expected:** the learner sees why the helper fits, and both see the session as agreed.

<details><summary>Hints</summary>

- The helper needs SQL to teach at **Advanced**, and the learner SQL to learn. Both need free time today that covers the next two hours. All of this is on **My profile**, in the menu behind the portrait.
- The invite is on **Community**. The learner enters the code after making an account.
- In **Discover**, press **Find a time with Helper**. **Another start** has every quarter of an hour. For the length, choose **Other** and enter 15.
- The helper answers under **Sessions**, **Requests**. Reload the page if it is not there yet.

</details>

## 4. While it runs (5 minutes)

- Read the page **Privacy**, at the foot of the first page. It speaks for you, so say if a sentence is wrong.
- Look at **Resources** and **Settings**. Is anything unclear?

## 5. Confirm (5 minutes)

**Goal:** after the end, let both people say that the session took place.

**Expected:** it is **Completed** only after both answered. The learner then has XP on **Progress**, and the helper on **Connections**.

To stop, run `docker compose down`. To also erase what you entered, run `docker compose down --volumes`.

## The design

The first design was shown to the owner, and was rejected (D71). Concept A, Portraits, replaced it, with the comparison table and weekly calendar of Concept B. While you walk through, also note what you would change about the look, or that you accept it. The main views are in the [gallery](SCREENSHOTS.md).

## Report

For each problem, in the chat or as a [GitHub issue](https://github.com/dhanushgowdars/Peerloom/issues), without the key or anything private:

```text
Step:            (for example 3)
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
| 4. While it runs | | Not run | |
| 5. Confirm | | Not run | |
