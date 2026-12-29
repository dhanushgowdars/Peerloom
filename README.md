# SkillSync – Skill-Based Study Partner Matching

A full-stack prototype that suggests study partners from shared skills and draws the result as an interactive graph. It was built with React and Flask over two days in November 2025 and runs on generated sample data.

> **Status:** this is the original prototype. It is being rebuilt as a peer learning network under the provisional name **Peerloom**. Its [backend](backend/README.md) is complete: accounts, spaces, profiles, explained suggestions and sessions. A [plain interface](frontend/README.md) covers the whole journey, and its design comes next. See the [roadmap](docs/PEERLOOM_ROADMAP.md) and [current status](docs/HANDOFF.md).

---

## What it does

### Study partner suggestions
- Compares one sample student with 29 generated students and returns up to three matches.
- Scores each shared skill with fixed rules: 40 points if the other student is at least 25 levels higher, 30 if the two are within 15 levels, and 10 otherwise.
- Adds 10 points for each shared interest and up to 5 for the other student's average level.
- Labels a match "Mentor" when the other student is at least 25 levels higher in a shared skill, otherwise "Peer".
- Links to a beginner or advanced video for the matched skill, chosen from a fixed list.

The score is a points total capped at 99. The interface shows it with a percent sign, but it is not a probability or a measured compatibility.

### Match graph
- Shows the student, their matches, and the skills and interests they share.
- Offers people, skill and combined views, with zoom, drag and click to focus.

### Statistics page
- Shows skill count, average level, strongest skill, badges and a comparison with the sample class average.

### Teacher page
- Shows the number of students, the average level, and students whose average is below 40.
- Lets the viewer assign a mentor or peer group. The assignment is not saved.

---

## Known limitations

- **Your profile does not affect matching.** Skills and interests entered during onboarding stay in the browser. The server always compares its own sample student, who has only Python and React, so any other skill returns no matches. Statistics also describe that sample student.
- **All student data is generated** and held in memory. There is no database.
- **The study plan is not personalised.** It shows one of two fixed sets of values, one for mentors and one for peers. The interface calls this an "AI Recommended Schedule", but no AI is involved.
- **The teacher login is a demonstration only.** The credentials are in the page source and shown on screen, and the server does not check them.
- **Part of the teacher page is placeholder content,** including "Sessions Today" and the five students shown as healthy.
- **The remove-skill button in onboarding does nothing,** and the navigation links are hidden on small screens.
- **There are no automated tests.**

Run it on your own machine only. The server starts in debug mode, listens on all network interfaces and has no access control.

---

## Tech stack

| Part | Used |
| --- | --- |
| Frontend | React 19, Vite 7, Tailwind CSS 3, React Router, react-force-graph-2d, d3-force, Lucide icons |
| Backend | Python, Flask, Flask-CORS |
| Containers | Dockerfiles and a Compose file that run the development servers |

`requirements.txt` also installs NetworkX. The server imports it but does not use it.

---

## Running the project

The commands start from the repository root. The frontend expects the backend at `http://localhost:5000`.

### Backend

```bash
cd skill-sync/server
pip install -r requirements.txt
python server.py
```

### Frontend

In a second terminal:

```bash
cd skill-sync
npm install
npm run dev
```

Open http://localhost:5173.

### Docker

```bash
cd skill-sync
docker compose up --build
```

---

## API

| Method | Path | Returns |
| --- | --- | --- |
| GET | `/api/recommend/<user_id>?skill=React` | Up to three matches. `skill` is optional. |
| GET | `/api/graph-data?user_id=1&skill=React` | Nodes and links for the match graph |
| GET | `/api/user-stats/<user_id>` | Skill statistics for one student |
| GET | `/api/teacher/stats` | Class totals and students with an average below 40 |
| POST | `/api/refresh-data` | Regenerates the sample students |

---

## Project structure

```text
.
├── backend/                   New Peerloom API
├── docs/                      Plan and design documents for the rebuild
├── skill-sync/
│   ├── server/server.py       Flask API, matching rules and sample data
│   ├── src/pages/             Landing, Onboarding, Dashboard, Stats, Teacher
│   ├── src/components/        Navigation bar and some unused components
│   ├── src/context/           Profile stored in the browser
│   └── docker-compose.yml
└── *.png                      Screenshots of earlier builds
```

---

## Screenshots

These images show earlier builds. Some items in them, such as streaks, recent sessions and report export, are not in the current code.

### Home
![Home page with the heading "Find your perfect Study Pal based on Skills"](home.png)

### Study matches
![Study matches page with a skill graph and match cards](find_pals.png)

### Statistics
![Statistics page with skill badges](my_stats.png)

### Teacher view
![Teacher page with class totals and a student graph](dashboard.png)

---

## Author

Dhanush R S
GitHub: https://github.com/dhanushgowdars
