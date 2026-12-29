# Searching YouTube: setting up the key

Peerloom can search YouTube through Google's official API. That needs a key, which only you can make. Everything else works without it.

**No real call has been made yet.** The tests use made-up answers in the form that Google's own description of the API gives. The check in step 6 is the first real one.

## 1. Make a project

1. Open <https://console.cloud.google.com/> and sign in with your Google account.
2. Press the project list at the top, then **New project**.
3. Name it, for example, `peerloom`, and press **Create**. Then choose it in the project list.

## 2. Switch the API on

1. Open **APIs & Services**, then **Library**.
2. Search for **YouTube Data API v3**, open it and press **Enable**.

## 3. Make the key

1. Open **APIs & Services**, then **Credentials**.
2. Press **Create credentials**, then **API key**.
3. Under **API restrictions**, choose **Restrict key** and select only **YouTube Data API v3**.
4. Leave **Application restrictions** at **None** while you run Peerloom on your own computer. On a server with an address of its own, choose **IP addresses** and enter that address. A free server at Render shares its addresses with others, so leave **None** there too. Do not choose **Websites**: the server uses the key, not the browser.
5. Save, and copy the key.

Google changes these pages now and then, so a button can have a slightly different name.

## 4. Give the key to Peerloom

Do **one** of these. Never put the key in `compose.yaml`, in the code, in a screenshot or in a message.

**In a file, for every start.** In PowerShell, in the folder of the project:

```powershell
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Put the key after the equals sign, without quotes or spaces, and save:

```text
PEERLOOM_YOUTUBE_API_KEY=your-key
```

Git ignores this file. Check it with `git check-ignore .env`, which should answer `.env`. Docker Compose reads it, and so does the server when you start it without Docker from `backend`.

**Or only for this PowerShell window.** This asks for the key without showing it or keeping it in the history (PowerShell 7):

```powershell
$env:PEERLOOM_YOUTUBE_API_KEY = Read-Host "Key" -MaskInput
```

A value in the window wins over the one in the file.

## 5. Start Peerloom

```powershell
docker compose up --build --wait
```

A server that is already running must be started again to see a new key. The same command does that.

`docker compose config` prints the key. Do not share what it shows.

## 6. Check that it works

1. Open <http://localhost:8000> and enter the sample or sign in.
2. Open **Resources**, type a subject that has no checked lessons, such as `bread baking`, and press **Search**.
3. You should see videos with pictures. The same search again uses nothing of your quota.

If you do not see them:

```powershell
docker compose logs api | Select-String "YouTube"
```

| What you see | What it means |
| --- | --- |
| The page says that this server has no key | The server did not get it. Repeat steps 4 and 5. |
| `400_badRequest` | Most often a wrong key. Copy it again. |
| `403_accessNotConfigured` | The API is not switched on in this project, or was a few minutes ago. See step 2. |
| `403_…` with another word | Most often a restriction of the key that does not fit. See step 3. |
| `403_quotaExceeded`, `429_…` | Today's searches are used up. |
| `no_answer` | The server cannot reach `youtube.googleapis.com`. |

The log never shows the key or what someone searched for.

## Quota and cost

- Google gives a project 100 searches a day. Other calls, such as reading the length of a video, share 10,000 a day. Both begin again at midnight in California. You can see your own numbers under **APIs & Services**, **YouTube Data API v3**, **Quotas**. Source: [Google's page on quota](https://developers.google.com/youtube/v3/determine_quota_cost), read on 29 December 2026.
- Peerloom uses at most 90 searches a day. To change that, set `PEERLOOM_YOUTUBE_DAILY_SEARCHES` to a number from 0 to 100. With Docker Compose, also add that line to `compose.yaml`. A person has 10 new searches a day, a guest 3, and all guests and sample accounts together 10.
- A search that anyone made in the last 7 days is answered again without asking YouTube.
- That page gives limits and names no price, so using the API within them should be free. None of the steps above asks for a billing account, but this was not tried yet. If Google asks you for a payment method, stop and do not add one: Peerloom works without the key. When the quota is used up, Google refuses the call, and Peerloom stops asking until the next day.

## Without a key, or when it is used up

The 76 checked lessons, both shared paths and everything people saved stay. The page says why there are no results, and gives a link to the same search on YouTube itself.

## What is kept

Google allows details of videos to be kept for 30 days. Peerloom reads them again after 20 days, when someone opens them, and clears them after 28. This happens when people use Peerloom and when it starts. For a server that runs for weeks with few visitors, run this every day:

```powershell
docker compose exec api python -m app.cli guests clean
```

What people search for is not stored. Google receives the words, the level, the language and the address of your server, and no name or account. The pictures of videos load from Google in the browser of the visitor, so Google sees the internet address of that visitor. [How the search works](YOUTUBE.md)

## If the key leaks

1. Open **APIs & Services**, **Credentials**, and delete the key at once. It stops working within minutes.
2. Make a new one (step 3), replace it in `backend/.env` (step 4), and start Peerloom again (step 5).
3. If the key was committed to Git, removing it in a later commit is not enough, because the history keeps it. Deleting the key at Google is what counts.
