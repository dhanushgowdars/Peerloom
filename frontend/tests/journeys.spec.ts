import { expect, inDays, newBrowser, PASSWORD, SOON, test, together } from "./people";
import type { Page } from "@playwright/test";

const password = (page: Page, label = "Password") => page.getByLabel(label, { exact: true });
const badge = (page: Page, word: string) => page.getByText(word, { exact: true });

test("4.1 two new accounts, from registration to a completed session", async ({
  register,
  later,
}) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await asha.teaches("SQL");
  await asha.isFree(SOON, "18:00", "20:00");
  await mina.wants("SQL");
  await mina.isFree(SOON, "18:30", "21:00");
  await mina.go("My skills and time");
  await mina.addsGoal("Build a robot database", "SQL");
  await expect(
    mina.page.getByRole("listitem").filter({ hasText: "Build a robot database" }),
  ).toContainText("SQL");

  await mina.go("Find people");
  const why = await mina.suggestion("Asha");
  for (const reason of [
    "Asha can teach you SQL",
    "3 levels above you",
    "By their own account",
    "Fits your goal",
    "Build a robot database",
    "You are both free",
    new RegExp(`${SOON} 18:30 to 20:00, (India time|Asia/(Kolkata|Calcutta))`),
  ])
    await expect(why.getByText(reason).first()).toBeVisible();
  await expect(mina.page.locator("main")).not.toContainText("%");
  await mina.go("Connections");
  await mina.picksSkill(mina.page.getByLabel("Person or skill"), "Asha");
  await expect(mina.page.locator(".person-trace")).toContainText(/You.*want to learn.*SQL.*Asha/);
  await expect(mina.page.locator(".person-trace")).toContainText("is taught by Asha");

  await mina.asksFor("SQL", asha);
  await asha.accepts("Mina would like you to teach SQL");
  await asha.opensSession("Teach Mina SQL");
  await expect(asha.page.getByRole("heading", { level: 1 })).toHaveText("Teach Mina SQL");
  const when = asha.page.getByRole("region", { name: "This session" }).locator(".both-mine time");
  await expect(when).toContainText("18:30 to 19:30");
  const starts = new Date((await when.getAttribute("datetime"))!);
  expect(starts.toLocaleDateString("en-GB", { weekday: "long", timeZone: "Asia/Kolkata" })).toBe(
    SOON,
  );
  await asha.page.getByLabel("Agenda").fill("Tables and joins");
  await asha.press("Save for everyone");
  await expect(asha.page.getByText("Saved for everyone in this session.")).toBeVisible();
  await mina.opensSession("Learn SQL with Asha");
  await expect(mina.page.getByLabel("Agenda")).toHaveValue("Tables and joins");
  await expect(mina.page.getByText("Did it take place?")).toHaveCount(0);

  await later(8 * 24);
  await mina.go("Home");
  await expect(
    mina.page.getByRole("heading", { name: "Did SQL with Asha take place?" }),
  ).toBeVisible();
  await mina.answers("SQL", "Asha");
  await mina.saysItTookPlace("Basics");
  await expect(mina.page.getByText("You said that it took place")).toBeVisible();
  await expect(mina.page.getByText(/^Now Asha can answer/)).toBeVisible();
  await asha.answers("SQL", "Mina");
  await asha.saysItTookPlace();
  await expect(badge(asha.page, "Completed")).toBeVisible();

  await mina.go("My skills and time");
  await expect(mina.skill("SQL")).toContainText("Basics, aims for Working");
  await mina.go("Connections");
  await mina.page.getByRole("radio", { name: "Learned with" }).click();
  await mina.page.getByRole("radio", { name: "List" }).click();
  await expect(mina.page.getByRole("button", { name: /Asha.*Asha taught you SQL/ })).toBeVisible();
});

test("4.2 a swap confirms both halves, and one can be kept alone", async ({ register }) => {
  const asha = await register("Asha");
  const bo = await register("Bo");
  await together([asha, bo]);
  await asha.teaches("SQL");
  await asha.wants("Figma");
  await bo.teaches("Figma");
  await bo.wants("SQL");

  await asha.go("Find people");
  const why = await asha.suggestion("Bo");
  await expect(why.getByText("Wants to learn SQL from you")).toBeVisible();
  await why.getByRole("link", { name: "Propose a swap" }).click();
  await asha.picks(inDays(3, "18:00"));
  await asha.page.getByRole("radio", { name: "You teach", exact: true }).click();
  await asha.picks(inDays(4, "18:00"));
  await expect(asha.page.getByText("You teach Bo SQL", { exact: true })).toBeVisible();
  await asha.press("Propose this swap");
  await expect(asha.page.getByRole("heading", { name: "Your swap is with Bo" })).toBeVisible();
  await asha.go("Requests");
  await expect(asha.request(/^You proposed to swap .* with Bo$/)).toBeVisible();

  await bo.accepts("Asha would like to swap");
  await expect(bo.page.getByText("Teach Asha Figma", { exact: true })).toBeVisible();
  await expect(bo.page.getByText("Learn SQL with Asha", { exact: true })).toBeVisible();

  // Bo cancels one half. Asha, who would still teach the other, decides about it.
  await bo.opensSession("Teach Asha Figma");
  await bo.press("Cancel this session");
  const dialog = bo.page.getByRole("dialog");
  await expect(dialog.getByText("This affects Asha.")).toBeVisible();
  await expect(dialog.getByText("The other half of your swap is not cancelled")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel the session" }).click();
  await expect(badge(bo.page, "Cancelled")).toBeVisible();

  await asha.looksAgain();
  await asha.go("Home");
  await expect(asha.page.getByText("1 coming session cancelled by someone else")).toBeVisible();
  await expect(
    asha.page.getByRole("heading", { name: "Will you still teach SQL to Bo?" }),
  ).toBeVisible();
  await asha.page.getByRole("link", { name: "Look at it, or cancel it" }).click();
  await asha.press("Yes, keep it");
  await expect(asha.page.getByText(/Will you still teach Bo SQL\?/)).toHaveCount(0);
  await expect(badge(asha.page, "Agreed")).toBeVisible();
});

test("4.2 a cancellation, and a replacement at the same time", async ({ register }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  const ravi = await register("Ravi");
  await together([asha, mina, ravi]);
  for (const teacher of [asha, ravi]) {
    await teacher.teaches("Python");
    await teacher.isFree("Wednesday", "18:00", "20:00");
  }
  await mina.wants("Python");
  await mina.isFree("Wednesday", "18:00", "20:00");
  await mina.asksFor("Python", asha);
  await asha.accepts("Mina would like you to teach Python");

  await asha.opensSession("Teach Mina Python");
  await asha.press("Cancel this session");
  const dialog = asha.page.getByRole("dialog");
  await expect(dialog.getByText("This affects Mina.")).toBeVisible();
  // The safe choice has the focus, and Escape changes nothing.
  await expect(dialog.getByRole("button", { name: "Keep it" })).toBeFocused();
  await asha.page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(badge(asha.page, "Agreed")).toBeVisible();

  // Mina changes the plan while Asha is deciding, so Asha is asked again.
  await asha.press("Cancel this session");
  await mina.opensSession("Learn Python with Asha");
  await mina.page.getByLabel("Agenda").fill("Loops");
  await mina.press("Save for everyone");
  await expect(mina.page.getByText("Saved for everyone in this session.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel the session" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel the session" }).click();
  await expect(badge(asha.page, "Cancelled")).toBeVisible();

  await mina.page.reload();
  const other = mina.page.getByRole("listitem").filter({ hasText: "Ravi" });
  await expect(other.getByText("The same time")).toBeVisible();
  await other.getByRole("link", { name: "Ask Ravi" }).click();
  await mina.press("Ask Ravi");
  await expect(mina.page.getByRole("heading", { name: "Ravi has your request" })).toBeVisible();
  await ravi.accepts("Mina would like you to teach Python");
  await mina.looksAgain();
  await mina.go("Sessions");
  await expect(mina.page.getByText("Learn Python with Ravi", { exact: true })).toBeVisible();
});

test("4.2 a skill with no teacher", async ({ register }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await mina.go("Find people");
  await expect(
    mina.page.getByRole("heading", { name: "What would you like to learn?" }),
  ).toBeVisible();
  await expect(
    mina.page.getByText("People are suggested for something you want to learn."),
  ).toBeVisible();
  await mina.wants("Kotlin");
  await mina.go("Find people");
  await expect(mina.page.getByText("Nobody in this community teaches Kotlin yet")).toBeVisible();
  // Someone who teaches a related skill is offered, and is labelled as such.
  await asha.teaches("Java");
  await mina.page.reload();
  await expect(mina.page.getByText("Nobody in this community teaches Kotlin yet")).toBeVisible();
  await expect(
    mina.page.getByRole("region", { name: "Asha", exact: true }).getByRole("heading", { level: 2 }),
  ).toHaveText("Asha teaches Java, close to Kotlin");
  await asha.go("Skills");
  await expect(asha.page.getByRole("row", { name: /^Kotlin 1 Nobody$/ })).toBeVisible();
});

test("answering with another time, declining, and an open seat", async ({ register }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  const ravi = await register("Ravi");
  await together([asha, mina, ravi]);
  await asha.teaches("Git");
  await mina.wants("Git");
  await ravi.wants("Git");
  await mina.asksFor("Git", asha, inDays(3, "10:00"));
  await asha.go("Requests");
  await asha.press("Suggest another time");
  const another = asha.page.getByRole("dialog");
  await asha.picks(inDays(3, "15:00"), another);
  await another.getByRole("button", { name: "Suggest this time" }).click();
  await expect(another).toHaveCount(0);
  await mina.accepts("Asha suggests another time to teach you Git");

  await asha.opensSession("Teach Mina Git");
  await asha.page.getByRole("radio", { name: "2", exact: true }).click();
  await expect(asha.page.getByText("1 of 2 seats taken")).toBeVisible();
  await ravi.go("Find people");
  await ravi.press("Take a seat in Git");
  await expect(ravi.page.getByText("2 of 2 seats taken")).toBeVisible();
  await expect(ravi.page.locator(".who li").filter({ hasText: "Ravi" })).toContainText(
    "Learns, this is you",
  );
  await ravi.press("Leave this session");
  const leaving = ravi.page.getByRole("dialog");
  await expect(leaving.getByText("The session goes on without you")).toBeVisible();
  await leaving.getByRole("button", { name: "Leave the session" }).click();
  await expect(ravi.page.getByRole("heading", { level: 1, name: "Sessions" })).toBeVisible();
  await expect(ravi.page.getByRole("heading", { name: "No session is planned" })).toBeVisible();

  await ravi.asksFor("Git", asha, inDays(5, "10:00"));
  await asha.go("Requests");
  await asha.press("Decline");
  await expect(asha.request("Ravi asked you to teach Git", "Declined")).toBeVisible();
});

test("text from other people is only ever shown as text", async ({ register }) => {
  const harmful = "<img src=x onerror=document.title='Attacked'>";
  const asha = await register(harmful);
  const mina = await register("Mina");
  await together([asha, mina], "<b>Club</b>");
  await expect(mina.page.getByRole("heading", { name: "Welcome to <b>Club</b>" })).toBeVisible();
  await asha.teaches("Git");
  await mina.wants("Git");
  await mina.asksFor("Git", asha, inDays(3, "10:00"));
  await asha.accepts("Mina would like you to teach Git");
  await asha.opensSession("Teach Mina Git");
  await asha.page.getByLabel("Agenda").fill(`<script>document.title="Attacked"</script>`);
  await asha.press("Save for everyone");
  await expect(asha.page.getByText("Saved for everyone in this session.")).toBeVisible();
  await asha.press("Use a link of your own");
  await asha.page.getByLabel("Link to the call").fill("https://meet.example.com/room");
  await asha.press("Save the link");
  await expect(asha.page.getByRole("link", { name: /^Join the call/ })).toBeVisible();
  await mina.opensSession(`Learn Git with ${harmful}`);
  await expect(mina.page.locator(".who li").filter({ hasText: harmful })).toContainText(
    `${harmful} Teaches`,
  );
  // The address shows where the link leads, before it is opened.
  const link = mina.page.getByRole("link", { name: /^Join the call/ });
  await expect(link).toHaveAttribute("href", "https://meet.example.com/room");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(mina.page.getByText("On meet.example.com")).toBeVisible();
  await expect(mina.page).toHaveTitle("Session | Peerloom");
  await expect(mina.page.locator("img, main script")).toHaveCount(0);
});

test("leaving a space, and removing someone", async ({ register }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  const ravi = await register("Ravi");
  await together([asha, mina, ravi]);

  await mina.go("People");
  await mina.press("Leave Robotics Club");
  const leaving = mina.page.getByRole("dialog");
  await expect(leaving).toContainText("Your skills, goals and free time in this community");
  await expect(leaving).toContainText("You need an invite to return");
  await leaving.getByRole("button", { name: "Go back" }).click();
  await expect(leaving).toBeHidden();
  await mina.press("Leave Robotics Club");
  await leaving.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(mina.page.getByText("You are not in a community yet")).toBeVisible();

  await asha.go("People");
  await asha.page.getByRole("link", { name: "Ravi" }).click();
  await asha.press("Remove Ravi");
  const removing = asha.page.getByRole("dialog");
  await expect(removing).toContainText("of Ravi in Robotics Club will be deleted");
  await asha.page.keyboard.press("Escape");
  await expect(removing).toBeHidden();
  await expect(asha.page.getByRole("heading", { level: 1, name: "Ravi" })).toBeVisible();
  await asha.press("Remove Ravi");
  await removing.getByRole("button", { name: "Remove Ravi" }).click();
  await expect(asha.page.getByText(/^1 person\. /)).toBeVisible();
  await expect(asha.page.getByRole("link", { name: "Ravi" })).toHaveCount(0);

  // The last organiser is told why, and is not offered a button that would be refused.
  await mina.page.reload();
  await asha.press("Leave Robotics Club");
  await expect(asha.page.getByRole("dialog")).toContainText("You are the only one here");
  await expect(asha.page.getByRole("dialog").getByRole("button")).toHaveText(["Close"]);
});

test("changing a password, and deleting an account", async ({ register, browser }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  const second = await newBrowser(browser, [], "Mina");
  const signIn = async (word: string) => {
    await second.page.getByLabel("Email").fill(mina.email);
    await second.page.getByLabel("Password", { exact: true }).fill(word);
    await second.press("Sign in");
  };
  await second.page.goto("/#/sign-in");
  await signIn(PASSWORD);
  // With one space, signing in leads straight to it.
  await expect(
    second.page.getByRole("heading", { name: "Welcome to Robotics Club" }),
  ).toBeVisible();

  await mina.page.goto("/#/settings/password");
  const current = password(mina.page, "Current password");
  const next = password(mina.page, "New password");
  await current.fill("not the password");
  await next.fill("  a new long password ");
  await mina.press("Change password");
  await expect(mina.page.getByRole("alert")).toHaveText("The current password is not correct");
  await current.fill(PASSWORD);
  await next.fill("  a new long password ");
  await mina.press("Change password");
  await expect(mina.page.getByText("Password changed.")).toBeVisible();

  // The other browser is signed out at its next step, and the old password is refused.
  await second.page.goto("/#/settings/devices");
  await expect(second.page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(PASSWORD);
  await expect(second.page.getByRole("alert")).toHaveText("The email or password is not correct");
  await signIn("  a new long password ");
  await expect(
    second.page.getByRole("heading", { level: 1, name: "Other browsers" }),
  ).toBeVisible();

  await mina.page.goto("/#/settings/delete");
  await expect(mina.page.locator("main")).toContainText("Former member");
  await mina.press("Delete my account");
  const dialog = mina.page.getByRole("dialog");
  await expect(dialog.getByText("You leave 1 community")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Keep my account" })).toBeFocused();
  await password(dialog.page(), "Current password").fill("  a new long password ");
  await dialog.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(mina.page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
  await asha.looksAgain();
  await asha.go("People");
  await expect(asha.page.getByRole("link", { name: /^Asha\s*You\s*Organiser$/ })).toBeVisible();
  await expect(asha.page.getByRole("link", { name: "Mina" })).toHaveCount(0);

  // Nobody else is left, so Asha's account can go and the space is closed.
  await asha.page.goto("/#/settings/delete");
  await asha.press("Delete my account");
  await expect(asha.page.getByRole("dialog")).toContainText("Robotics Club is closed");
  await asha.page.keyboard.press("Escape");
});

test("the 14-day deadline, and deleting the account of a sole organiser", async ({
  register,
  later,
}) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await asha.teaches("SQL");
  await mina.wants("SQL");
  for (const day of [1, 3]) {
    await mina.asksFor("SQL", asha, inDays(day, "18:00"));
    await asha.accepts("Mina would like you to teach SQL");
  }
  await mina.opensSession("Learn SQL with Asha");
  await expect(mina.page.getByText(/14 days/)).toBeVisible();

  // The first session is confirmed by both, and the second only by the learner.
  await later(4 * 24);
  for (const [person, other] of [
    [mina, "Asha"],
    [asha, "Mina"],
  ] as const) {
    await person.go("Sessions");
    await person.page.getByRole("tab", { name: "Past" }).click();
    await expect(
      person.page.getByRole("heading", { name: `Did SQL with ${other} take place?` }),
    ).toHaveCount(2);
    await expect(person.page.getByText(/Answer by|answer until/)).toHaveCount(2);
    await person.answers("SQL", other, { last: true });
    await expect(person.page.getByText(/You can answer until .*After that/)).toBeVisible();
    await expect(person.page.getByText(/stays unconfirmed: it does not count as/)).toBeVisible();
    await person.saysItTookPlace();
  }
  await expect(badge(asha.page, "Completed")).toBeVisible();
  await mina.answers("SQL", "Asha");
  await mina.saysItTookPlace("Advanced");
  await expect(mina.page.getByText("You said that it took place")).toBeVisible();
  await later(18 * 24);
  await expect(badge(mina.page, "Not confirmed")).toBeVisible();
  await expect(mina.page.getByText("Nobody settled within 14 days")).toBeVisible();
  await mina.go("My skills and time");
  await expect(mina.skill("SQL")).toContainText("New to it");
  await later(0);

  await asha.page.goto("/#/settings/delete");
  await asha.press("Delete my account");
  const dialog = asha.page.getByRole("dialog");
  await expect(dialog).toContainText("You are the only organiser here");
  await expect(dialog.getByRole("button")).toHaveText(["Close"]);
  await dialog.getByRole("link", { name: "Robotics Club" }).click();
  await asha.page.getByRole("link", { name: "Mina" }).click();
  await asha.press("Make Mina an organiser");
  await expect(asha.page.getByText("Organiser of Robotics Club")).toBeVisible();
  await asha.page.goto("/#/settings/delete");
  await asha.press("Delete my account");
  await password(asha.page, "Current password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(asha.page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();

  await mina.page.reload();
  await mina.go("Sessions");
  await mina.page.getByRole("tab", { name: "Past" }).click();
  await expect(
    mina.page.getByText("Learn SQL with Former member", { exact: true }),
  ).toHaveCount(2);
  await expect(mina.page.getByText("Asha")).toHaveCount(0);
  await expect(badge(mina.page, "Completed")).toBeVisible();
  await mina.go("People");
  await expect(mina.page.getByRole("listitem").filter({ hasText: "Former member" })).toHaveCount(0);
});

test("the sample space, and an address that does not exist", async ({ browser }) => {
  const faults: string[] = [];
  const visitor = await newBrowser(browser, faults, "Visitor");
  await visitor.opensSample("organiser");
  await expect(visitor.page.getByText("Sample. Everyone here is invented.")).toBeVisible();
  for (const tab of [
    "Find people",
    "Requests",
    "Sessions",
    "Connections",
    "My skills and time",
    "People",
    "Skills",
  ]) {
    await visitor.go(tab);
    await expect(visitor.page.locator(".ui-skeleton")).toHaveCount(0);
    await expect(visitor.page.getByRole("alert")).toHaveCount(0);
  }
  // The sample is in Asia/Kolkata. The browser gives that zone another name, and still offers a time.
  await visitor.signsOut();
  await expect(visitor.page.getByRole("link", { name: "Try as guest" }).first()).toBeVisible();
  await visitor.opensSample("member");
  // It opens at once, and the way back to the list of spaces works.
  await expect(visitor.page.getByRole("heading", { level: 1 })).toBeVisible();
  await visitor.page.getByRole("button", { name: /^Change community/ }).click();
  await visitor.page.getByRole("link", { name: "Join or start a community" }).click();
  await expect(visitor.page.getByRole("heading", { name: "Your communities" })).toBeVisible();
  await visitor.page.locator("main").getByRole("link", { name: /Riverside/ }).click();
  await visitor.go("Find people");
  const ben = await visitor.suggestion("Ben");
  await ben.getByRole("link", { name: "Find a time with Ben" }).click();
  await expect(visitor.page.getByRole("heading", { level: 1 })).toHaveText("Learn Figma with Ben");
  // Which hour depends on the hour of this test: a time that begins within the hour is left out.
  await expect(
    visitor.page.getByText("The marked days are when you and Ben are both free."),
  ).toBeVisible();
  await expect(visitor.page.locator(".ask-send .both-mine")).toContainText(/\d\d:\d\d to \d\d:\d\d/);

  await visitor.page.goto(`/#/space/${crypto.randomUUID()}`);
  await expect(visitor.page.getByRole("alert")).toContainText("There is nothing at this address");
  expect(faults).toEqual([]);
});
