# Demonstration

Five minutes as a guest. Nobody has to register, and everyone in the demonstration is invented.

**What was checked:** [an automated test](../frontend/tests/demo.spec.ts) does these steps in a browser, with these buttons and without typing. Windows itself was not tested.

## Start it on Windows

1. Start **Docker Desktop**, and wait until its engine is running.
2. Open **PowerShell**, and run these one at a time. The first start takes a few minutes and needs the internet.

```powershell
cd $HOME\Documents
```

```powershell
git clone --branch peerloom-complete https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals.git peerloom
```

```powershell
cd peerloom\backend
```

```powershell
docker compose up --build --wait
```

3. Open <http://localhost:8000>.

| It says | Do this |
| --- | --- |
| `docker` is not recognised, or it cannot connect | Docker Desktop is not running yet. Wait, and open a new PowerShell window. |
| Port 5432 is in use | Run `$env:PEERLOOM_DB_PORT="5433"`, then the last command again |
| Port 8000 is in use | Run `$env:PEERLOOM_API_PORT="8010"`, then the last command again, and open <http://localhost:8010> |
| Anything else | Run `docker compose logs --tail 100` |

If you also have the walkthrough of Phase 4 running, stop it first with `docker compose down` in its own folder. The two use the same ports and the same stored data.

To stop, run `docker compose down`. Your own accounts are kept. Guests who are still inside can go on after the next start, until their copy ends.

## Show it

| Step | Do this | What it shows |
| --- | --- | --- |
| 1 | On the first page, press **Try as guest** | Six situations. No form and no email. |
| 2 | Choose **Swapping skills**, read the profile that is filled in, and press **Enter as …** | A club of 65 people, made for you alone. It is as busy as a real one: sessions, a request that waits for you, and a board for this week. |
| 3 | Open **Discover** | "You and Carlos could swap", with reasons that can be checked, and no percentage. Carlos teaches SQL, wants Python, and is free when you are. |
| 4 | Press **Propose a swap**, keep or change the times, and send it | It waits for an answer. Nothing is booked yet. |
| 5 | Press **Demo: let Carlos answer** | Two sessions, one in each direction. The rule for accepting is the real one. Only the person is not. |
| 6 | Open **Sessions**, press **Answer**, choose **Yes** and save | It counts only when both people say that it took place |
| 7 | Open **Progress** | XP and a streak, which are kept apart from what you can do |
| 8 | Press **Reset demo** at the top | Everything starts again as it was |
| 9 | Go to <http://localhost:8000/#/demo> and enter with **Studying across borders**. In **Discover**, choose **Global discovery**, and press **Ask … to connect** | Someone in another country, with the difference in local time. A private space opens only after both agree. |

The name in step 3 is Jamal instead of Carlos for every second profile.

## The six situations

| Choose | Who should come first | Why |
| --- | --- | --- |
| Starting from zero | Chen for Python, or Jia for JavaScript | Knows it well, and is free on the same evenings |
| Looking for a mentor | Chen for algorithms, or Zain for statistics | Can take you to the level you want |
| Swapping skills | Carlos: SQL for Python. Jamal: linear algebra for React. | Each has what the other wants |
| Learning together | Yara for machine learning, or Nadia for React | Also new to it, with a language and times in common |
| Studying across borders | Lukas in Berlin for React, or Thiago in São Paulo for REST APIs | Found through discovery, not through the club |
| Helping others | Ibrahim for Java, or Mira for testing | Has already asked you, and waits for an answer |

**Someone else** changes the person and, every second time, the partner. Everything can be edited before entering, with **Change the profile**. If you change the skills or the free time, someone else may come first, because the real engine works it out.

## What to know about guests

- A copy is private. Other guests and real accounts cannot reach it, and it never reaches them.
- It ends after 2 hours without use, or after 8 hours, and is then deleted by the next guests who enter. To delete ended copies at once, run `docker compose exec api python -m app.cli guests clean`.
- Up to 200 people can be guests at once, and 20 can enter from one address in an hour. During a class behind one address, that may be too few.
- Guests cannot change a password or email, join or make other spaces, or invite anyone.
- The portraits are drawings, and were given to the invented people without regard to where they come from.
- A public demonstration on the internet is [prepared](DEPLOYMENT.md), and has not been approved.

## For the owner: accept or change the design

The first design was shown here, and was rejected (D71). Concept A, Portraits, replaced it, with the comparison table and weekly calendar of Concept B.

The [owner walkthrough](OWNER_WALKTHROUGH.md) is separate. It has not been done yet, and it decides criteria 4.5 and 4.6.
