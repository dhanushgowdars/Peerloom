import { expect, inDays, newBrowser, PASSWORD, test, together } from "./people";

test("4.1 two new accounts, from registration to a completed session", async ({
  register,
  later,
}) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await asha.teaches("SQL");
  await asha.isFree("Tuesday", "18:00", "20:00");
  await mina.wants("SQL");
  await mina.isFree("Tuesday", "18:30", "21:00");
  await mina.page.getByLabel("Goal", { exact: true }).fill("Build a robot database");
  await mina.page.getByLabel("Skill for this goal").selectOption("SQL");
  await mina.press("Add goal");
  await expect(
    mina.page.getByRole("listitem").filter({ hasText: "Build a robot database" }),
  ).toContainText("SQL");

  await mina.go("Find people");
  const card = mina.suggestion("Asha");
  for (const reason of [
    "Asha teaches SQL",
    "3 levels above you, by their own account",
    "Fits your goal: Build a robot database",
    "Both free: Tuesday 18:30 to 20:00 (Asia/Kolkata)",
  ])
    await expect(card.getByText(reason)).toBeVisible();
  await expect(mina.page.locator("main")).not.toContainText("%");
  await mina.go("Connections");
  await mina.page.getByLabel("Person or skill").selectOption("Asha");
  await mina.press("Show the connection");
  await expect(mina.page.locator(".path")).toContainText("Mina wants to learn SQLAsha teaches SQL");

  await mina.asksFor("SQL", asha);
  await asha.accepts("SQL with Mina");
  await asha.opensSession("Teach SQL with Mina");
  await expect(
    asha.page.getByRole("heading", { name: /SQL, Tue .* 18:30 to 19:30/ }),
  ).toBeVisible();
  await asha.page.getByLabel("Agenda").fill("Tables and joins");
  await asha.press("Save plan");
  await expect(asha.page.getByText("Plan saved.")).toBeVisible();
  await mina.opensSession("Learn SQL with Asha");
  await expect(mina.page.getByLabel("Agenda")).toHaveValue("Tables and joins");
  await expect(mina.page.getByText("Did it take place?")).toHaveCount(0);

  await later(8 * 24);
  await mina.go("Home");
  await expect(mina.page.getByText("1 session to confirm")).toBeVisible();
  await mina.opensSession("Learn SQL with Asha");
  await mina.saysItTookPlace("Basics");
  await expect(mina.page.getByText("You said that it took place")).toBeVisible();
  await expect(mina.page.getByText("Waiting for people to say")).toBeVisible();
  await asha.opensSession("Teach SQL with Mina");
  await asha.saysItTookPlace();
  await expect(asha.page.getByText("Took place", { exact: true })).toBeVisible();

  await mina.go("My skills and time");
  await expect(mina.skill("SQL")).toContainText("Basics, aiming for Working level");
  await mina.go("Connections");
  await mina.press("People I have had a session with");
  await mina.press("List");
  await expect(mina.page.getByText("Asha and you: completed, SQL")).toBeVisible();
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
  const card = asha.suggestion("Bo");
  await expect(card.getByText("Wants to learn what you teach: SQL")).toBeVisible();
  await card.getByRole("button", { name: "Propose a swap to Bo" }).click();
  const form = card.locator("form", { hasText: "You teach" });
  await form.getByLabel("When you learn Figma").fill(inDays(3, "18:00"));
  await form.getByRole("combobox").selectOption("SQL");
  await form.getByLabel("When you teach").fill(inDays(4, "18:00"));
  await form.getByRole("button").click();
  await expect(asha.request("Swap with Bo", "waiting")).toBeVisible();

  await bo.accepts("Swap with Asha");
  await expect(bo.page.getByRole("link", { name: "Teach Figma with Asha" })).toBeVisible();
  await expect(bo.page.getByRole("link", { name: "Learn SQL with Asha" })).toBeVisible();

  // Bo cancels one half. Asha, who would still teach the other, decides about it.
  await bo.opensSession("Teach Figma with Asha");
  await bo.press("Cancel this session");
  const dialog = bo.page.getByRole("dialog");
  await expect(dialog.getByText("Affected: Asha.")).toBeVisible();
  await expect(dialog.getByText("The other half of the swap is not cancelled")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel Figma" }).click();
  await expect(bo.page.getByText("Cancelled", { exact: true })).toBeVisible();

  await asha.go("Home");
  await expect(asha.page.getByText("1 coming session cancelled by someone else")).toBeVisible();
  await asha.page.getByRole("link", { name: "1 session to keep or cancel" }).click();
  await asha.page.getByRole("link", { name: "Teach SQL with Bo" }).click();
  await asha.press("Yes, keep it");
  await expect(asha.page.getByText("Will you still teach this one?")).toHaveCount(0);
  await expect(asha.page.getByText("Agreed", { exact: true })).toBeVisible();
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
  await asha.accepts("Python with Mina");

  await asha.opensSession("Teach Python with Mina");
  await asha.press("Cancel this session");
  const dialog = asha.page.getByRole("dialog");
  await expect(dialog.getByText("Affected: Mina.")).toBeVisible();
  // The safe choice has the focus, and Escape changes nothing.
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  await asha.page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(asha.page.getByText("Agreed", { exact: true })).toBeVisible();

  // Mina changes the plan while Asha is deciding, so Asha is asked again.
  await asha.press("Cancel this session");
  await mina.opensSession("Learn Python with Asha");
  await mina.page.getByLabel("Agenda").fill("Loops");
  await mina.press("Save plan");
  await expect(mina.page.getByRole("button", { name: "Save plan" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel Python" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel Python" }).click();
  await expect(asha.page.getByText("Cancelled", { exact: true })).toBeVisible();

  await mina.page.reload();
  const other = mina.page.getByRole("article").filter({ hasText: "Ravi" });
  await expect(other.getByText("At the same time")).toBeVisible();
  await other.getByRole("button", { name: "Send request to Ravi" }).click();
  await ravi.accepts("Python with Mina");
  await mina.go("Sessions");
  await expect(mina.page.getByRole("link", { name: "Learn Python with Ravi" })).toBeVisible();
});

test("4.2 a skill with no teacher", async ({ register }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  await mina.go("Find people");
  await expect(mina.page.getByText("Add a skill you want to learn to see")).toBeVisible();
  await mina.wants("Kotlin");
  await mina.go("Find people");
  await expect(mina.page.getByText("Nobody in this space teaches Kotlin yet")).toBeVisible();
  // Someone who teaches a related skill is offered, and is labelled as such.
  await asha.teaches("Java");
  await mina.page.reload();
  await expect(mina.page.getByText("Nobody in this space teaches Kotlin yet")).toBeVisible();
  await expect(mina.suggestion("Asha")).toContainText("teaches Java, related to Kotlin");
  await expect(mina.suggestion("Asha")).toContainText(
    "Related skill: teaches Java, related to Kotlin",
  );
  await asha.go("Organise");
  await expect(asha.page.getByRole("row", { name: "Kotlin 1 nobody" })).toBeVisible();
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
  await asha.page.getByLabel(/^Another time/).fill(inDays(3, "15:00"));
  await asha.press("Suggest this time");
  await mina.accepts("This answers an earlier request");

  await asha.opensSession("Teach Git with Mina");
  await asha.page.getByLabel(/^Seats/).fill("2");
  await asha.press("Save plan");
  await expect(asha.page.getByText("1 of 2 seats taken")).toBeVisible();
  await ravi.go("Find people");
  await ravi.press("Take a seat");
  await expect(ravi.page.getByText("2 of 2 seats taken")).toBeVisible();
  await expect(ravi.page.locator(".who")).toContainText("RaviLearner, you");
  await ravi.press("Leave this session");
  await expect(ravi.page.getByText("The session goes on without you")).toBeVisible();
  await ravi.press("Leave Git");
  await expect(ravi.page.getByRole("heading", { name: "Coming sessions" })).toBeVisible();

  await ravi.asksFor("Git", asha, inDays(5, "10:00"));
  await asha.go("Requests");
  await asha.press("Decline");
  await expect(asha.request("Git with Ravi", "declined")).toBeVisible();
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
  await asha.accepts("Git with Mina");
  await asha.opensSession("Teach Git with Mina");
  await asha.page.getByLabel("Agenda").fill(`<script>document.title="Attacked"</script>`);
  await asha.page.getByLabel("Meeting link").fill("https://meet.example.com/room");
  await asha.press("Save plan");
  await mina.opensSession(`Learn Git with ${harmful}`);
  await expect(mina.page.locator(".who")).toContainText(`${harmful}Teacher`);
  // The address shows where the link leads, before it is opened.
  const link = mina.page.getByRole("link", { name: "Open the meeting link on meet.example.com" });
  await expect(link).toHaveAttribute("rel", "noreferrer noopener");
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
  await expect(leaving).toContainText("Your skills, goals and free time in this space");
  await expect(leaving).toContainText("You need an invite to return");
  await leaving.getByRole("button", { name: "Go back" }).click();
  await expect(leaving).toBeHidden();
  await mina.press("Leave Robotics Club");
  await leaving.getByRole("button", { name: "Leave Robotics Club" }).click();
  await expect(mina.page.getByText("You are not in a space yet")).toBeVisible();

  await asha.go("People");
  await asha.page.getByRole("link", { name: "Ravi" }).click();
  await asha.press("Remove Ravi");
  const removing = asha.page.getByRole("dialog");
  await expect(removing).toContainText("of Ravi in this space will be deleted");
  await asha.page.keyboard.press("Escape");
  await expect(removing).toBeHidden();
  await expect(asha.page.getByRole("heading", { name: "Ravi" })).toBeVisible();
  await asha.press("Remove Ravi");
  await removing.getByRole("button", { name: "Remove Ravi" }).click();
  await expect(asha.page.getByText("1 person", { exact: true })).toBeVisible();
  await expect(asha.page.getByRole("link", { name: "Ravi" })).toHaveCount(0);

  // The last organiser is told why, and is not offered a button that would be refused.
  await mina.page.reload();
  await asha.press("Leave Robotics Club");
  await expect(asha.page.getByRole("dialog")).toContainText("You are the only organiser");
  await expect(asha.page.getByRole("dialog").getByRole("button")).toHaveText(["Close"]);
});

test("changing a password, and deleting an account", async ({ register, browser }) => {
  const asha = await register("Asha");
  const mina = await register("Mina");
  await together([asha, mina]);
  const second = await newBrowser(browser, [], "Mina");
  const signIn = async (password: string) => {
    await second.page.getByLabel("Email").fill(mina.email);
    await second.page.getByLabel("Password").fill(password);
    await second.press("Sign in");
  };
  await second.page.goto("/#/sign-in");
  await signIn(PASSWORD);
  // With one space, signing in leads straight to it.
  await expect(
    second.page.getByRole("heading", { name: "Welcome to Robotics Club" }),
  ).toBeVisible();

  await mina.go("Account");
  const form = mina.page.locator("form", { hasText: "New password" });
  await form.getByLabel("Current password").fill("not the password");
  await form.getByLabel("New password").fill("  a new long password ");
  await form.getByRole("button").click();
  await expect(form.getByRole("alert")).toHaveText("The current password is not correct");
  await form.getByLabel("Current password").fill(PASSWORD);
  await form.getByRole("button").click();
  await expect(mina.page.getByText("Password changed.")).toBeVisible();

  // The other browser is signed out at its next step, and the old password is refused.
  await second.go("Account");
  await second.press("Sign out every other browser");
  await expect(second.page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await signIn(PASSWORD);
  await expect(second.page.getByRole("alert")).toHaveText("The email or password is not correct");
  await signIn("  a new long password ");
  await expect(second.page.getByRole("heading", { name: "Account", exact: true })).toBeVisible();

  await mina.press("Delete my account");
  const dialog = mina.page.getByRole("dialog");
  await expect(dialog.getByText("1 space left")).toBeVisible();
  await expect(dialog.getByText("Former member")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Go back" })).toBeFocused();
  await dialog.getByLabel("Current password").fill("  a new long password ");
  await dialog.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(mina.page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await asha.go("People");
  await expect(asha.page.getByRole("link", { name: "Asha Organiser, You" })).toBeVisible();
  await expect(asha.page.getByRole("link", { name: "Mina" })).toHaveCount(0);

  // Nobody else is left, so Asha's account can go and the space is closed.
  await asha.go("Account");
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
    await asha.accepts("SQL with Mina");
  }
  await mina.go("Sessions");
  await mina.page.getByRole("link", { name: "Learn SQL with Asha" }).first().click();
  await expect(mina.page.getByText("you each have 14 days to say")).toBeVisible();

  // The first session is confirmed by both, and the second only by the learner.
  await later(4 * 24);
  for (const [person, link] of [
    [mina, "Learn SQL with Asha"],
    [asha, "Teach SQL with Mina"],
  ] as const) {
    await person.go("Sessions");
    await expect(person.page.getByText(/Answer by/)).toHaveCount(2);
    await person.page.getByRole("link", { name: link }).last().click();
    await expect(person.page.getByText(/The last moment to answer is/)).toBeVisible();
    await expect(person.page.getByText("An unconfirmed session does not count as")).toBeVisible();
    await person.saysItTookPlace();
  }
  await expect(asha.page.getByText("Took place", { exact: true })).toBeVisible();
  await mina.go("Sessions");
  await mina.page.getByRole("link", { name: "Learn SQL with Asha" }).first().click();
  await mina.saysItTookPlace("Advanced");
  await expect(mina.page.getByText("You said that it took place")).toBeVisible();
  await later(18 * 24);
  await expect(mina.page.getByText("Unconfirmed. Nobody settled it within 14 days")).toBeVisible();
  await mina.go("My skills and time");
  await expect(mina.skill("SQL")).toContainText("New to it");
  await later(0);

  await asha.go("Account");
  await asha.press("Delete my account");
  const dialog = asha.page.getByRole("dialog");
  await expect(dialog).toContainText("You are the only organiser of these spaces");
  await expect(dialog.getByRole("button")).toHaveText(["Close"]);
  await dialog.getByRole("link", { name: "Robotics Club" }).click();
  await asha.page.getByRole("link", { name: "Mina" }).click();
  await asha.press("Make Mina an organiser");
  await expect(asha.page.getByText("Organiser of Robotics Club")).toBeVisible();
  await asha.go("Account");
  await asha.press("Delete my account");
  await dialog.getByLabel("Current password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Delete my account for good" }).click();
  await expect(asha.page.getByRole("link", { name: "Sign in" })).toBeVisible();

  await mina.page.reload();
  await mina.go("Sessions");
  await expect(mina.page.getByRole("link", { name: "Learn SQL with Former member" })).toHaveCount(
    2,
  );
  await expect(mina.page.getByText("Asha")).toHaveCount(0);
  await expect(mina.page.getByText("Took place")).toBeVisible();
  await mina.go("People");
  await expect(mina.page.getByRole("listitem").filter({ hasText: "Former member" })).toHaveCount(0);
});

test("the sample space, and an address that does not exist", async ({ browser }) => {
  const faults: string[] = [];
  const visitor = await newBrowser(browser, faults, "Visitor");
  await visitor.page.goto("/");
  await visitor.press("Or as an organiser");
  await expect(visitor.page.getByText("Sample. Everyone here is invented.")).toBeVisible();
  for (const tab of [
    "Find people",
    "Requests",
    "Sessions",
    "Connections",
    "My skills and time",
    "People",
    "Organise",
  ]) {
    await visitor.go(tab);
    await expect(visitor.page.getByText("Loading…")).toHaveCount(0);
    await expect(visitor.page.getByRole("alert")).toHaveCount(0);
  }
  // The sample is in Asia/Kolkata. The browser gives that zone another name, and still offers a time.
  await visitor.signsOut();
  await visitor.press("Enter the sample space as a member");
  // It opens at once, and the way back to the list of spaces works.
  await expect(visitor.page.getByRole("heading", { level: 1 })).toBeVisible();
  await visitor.page.getByRole("button", { name: /^Change community/ }).click();
  await visitor.page.getByRole("link", { name: "Join or start a community" }).click();
  await expect(visitor.page.getByRole("heading", { name: "Your spaces" })).toBeVisible();
  await visitor.page.getByRole("link", { name: /Riverside/ }).click();
  await visitor.go("Find people");
  await visitor.press("Ask Ben to teach me Figma");
  await expect(visitor.page.getByLabel("When to learn Figma").first()).toHaveValue(/T18:30$/);

  await visitor.page.goto(`/#/space/${crypto.randomUUID()}`);
  await expect(visitor.page.getByRole("alert")).toContainText("There is nothing at this address");
  expect(faults).toEqual([]);
});
