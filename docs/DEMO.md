# Demonstration

Five minutes with the sample space. Every step was tried with a script in Chromium on 28 December 2026. Windows itself was not tested.

## Start it on Windows

1. Start **Docker Desktop**, and wait until its engine is running.
2. Open **PowerShell**, and run these one at a time. The first start takes a few minutes and needs the internet.

```powershell
cd $HOME\Documents
```

```powershell
git clone --branch design/peerloom-frontend https://github.com/dhanushgowdars/skill-sync---graph-based-recommendation-for-study-pals.git peerloom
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

To stop, run `docker compose down`. The sample is renewed at every start, and your own accounts are kept.

## Show it

Use a normal window for Asha, and a private window for Olu.

| Step | Do this | What it shows |
| --- | --- | --- |
| 1 | On the first page, press **Amara**, then **Ben** | It is honest when nobody teaches Java, and finds a swap for Ben. This is worked out from the people on the page. |
| 2 | Press **Enter the sample space as a member** | You are Asha. Home says what matters most now: Ben could teach you Figma. |
| 3 | Open **Find people** | Six people, each with reasons that can be checked, and no percentage |
| 4 | Open **Connections**. Under **How am I connected to…**, choose Olu. | A chain of four true sentences, from Asha to Olu |
| 5 | Under **What if I learned…**, choose Figma and Advanced | Whom she could then help, and that a swap would end. Nothing is saved. |
| 6 | In **Find people**, choose **Presenting**, and ask Olu for a time two days from now | A request, drawn as a dashed thread |
| 7 | In the private window, press **Or as an organiser** | Olu's home asks for an answer. Press **Accept**. |
| 8 | Open the session, press **Cancel this session**, and read the question | It names Asha before anything happens. Then cancel it. |
| 9 | As Asha, open **Sessions**, then the cancelled session | Other people who can teach Presenting, and whether the time changes |
| 10 | As Olu, open **Organise** | Which skills are wanted and not offered. It shows counts, never who asked. |

## For the owner: accept or change the design

The [walkthrough for Phase 4](OWNER_WALKTHROUGH.md) is separate and comes first. It uses the plain interface and decides criteria 4.5 and 4.6. This list is for the design.

- [ ] Do the ten steps above, on a computer and on a phone or a narrow window
- [ ] Look at [both directions](design/directions/README.md), and confirm "Warp and weft", or choose "Lines" (D67)
- [ ] Is it clear, without explanation, that saffron is offered and petrol is wanted?
- [ ] Do the woven pictures for people help, or would you leave them out (D68)?
- [ ] Is there a page where you did not know what to do next?
- [ ] Is anything written in a way that you would not say to a member of your club?

Write down the step, what you expected and what happened. A screenshot helps.
