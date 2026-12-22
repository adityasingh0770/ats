# ApnaITS (MathMentor): Intelligent Tutoring System for Grade 8 Mensuration

> An adaptive tutoring system that thinks, teaches and responds like a real tutor, built for the ET605 course portal.

**ApnaITS** is a full-stack Intelligent Tutoring System (ITS) for Grade 8 **Mensuration**: perimeter, area, surface area and volume. It is not a plain quiz app. It keeps a learner model per student, picks question difficulty from mastery, diagnoses the specific mistake behind a wrong answer, gives progressively stronger personalised hints, and switches to remedial teaching when a student is stuck.

It runs as one chapter inside the **ET605 Merge portal**: students launch it from the portal, are signed in automatically, and their session is reported back to the portal's recommendation API when they leave.

---

## Features

| | |
|---|---|
| **Adaptive quiz engine** | 72 authored questions (12 topic × shape units × 3 difficulty levels). Difficulty starts from the student's mastery and steps up or down based on performance. |
| **Learner model** | Per-student mastery per concept, accuracy, confidence, hints used, time taken and detected error patterns. |
| **Mastery formula** | `M = 0.40·A + 0.20·(1−H) + 0.15·(1−PA) + 0.15·C + 0.10·T` (accuracy, hint rate, attempt penalty, confidence, time efficiency). |
| **Pedagogical rule engine** | Rules R1–R7 plus frustration detection decide when to teach, encourage, hint or remediate. |
| **Error diagnosis** | Recognises misconceptions such as using the diameter as the radius, formula swaps, unit errors, partial formulas, surface-area vs volume confusion and arithmetic slips, and gives targeted feedback instead of a bare "Wrong". |
| **Personalised hints** | Two hint levels built from the student's actual wrong answer, plus remedial lessons with visuals and worked steps. |
| **Linear curriculum** | Perimeter → Area → Surface Area → Volume. The next topic unlocks at **50% mastery in every shape** of the current one. |
| **Dashboard and session summaries** | Mastery per topic and shape, accuracy, hints, time and recent sessions. Each session ends with a summary showing the change in mastery. |
| **Merge portal integration** | Signs in automatically from the portal handoff, then posts the session to the portal's recommendation API on exit or tab close. |

### Curriculum

| Topic | Shapes |
|---|---|
| Perimeter | Square, Rectangle, Circle |
| Area | Square, Rectangle, Circle |
| Surface Area | Cube, Cuboid, Cylinder |
| Volume | Cube, Cuboid, Cylinder |

---

## How the tutor decides what to do

### Pedagogical rules (`server/services/pedagogyEngine.js`)

| Rule | Trigger | Action |
|---|---|---|
| R1 | Student opens a topic | Show concept material first |
| R2 | After the concept | Present the first question |
| R3 | Correct answer | Praise, raise difficulty |
| R4 | 1st wrong attempt | Encouragement, retry |
| R5 | 2nd wrong attempt | Personalised hint, level 1 |
| R6 | 3rd wrong attempt | Personalised hint, level 2 |
| R7 | 4th or later wrong attempt | Remedial lesson, lower difficulty |
| R_FRUSTRATION | Time on question > 2× expected (attempts 2–3) | Hint ladder with supportive wording |

A hint button is suggested once a student has spent more than 1.5× the expected time on a question.

### Mastery (`server/services/masteryService.js`)

| Variable | Meaning |
|---|---|
| A | Accuracy: correct / total attempts |
| H | Hint rate: hints used / questions answered |
| PA | Attempt penalty: extra attempts / total attempts |
| C | Confidence: rises on clean first-try answers, falls on repeated misses |
| T | Time efficiency: expected time / actual time, capped at 1 |

| Score | Level | Starting difficulty |
|---|---|---|
| M < 0.40 | Explorer | beginner |
| 0.40 ≤ M ≤ 0.70 | Scholar | intermediate |
| M > 0.70 | Legend | advanced |

### Error diagnosis (`server/services/errorDetectionService.js`, `itsAnalyzer.js`)

Each question lists its known wrong answers (for example, a circle-area answer 4× too large means the diameter was used as the radius). Generic detectors cover formula swaps, unit errors, radius/diameter mix-ups, partial formulas, surface-area vs volume confusion and arithmetic slips. The diagnosis drives the feedback text, the personalised hint and the remedial lesson.

---

## Architecture

```text
            ET605 Merge portal ──(student_id, session_id, token)──┐
                                                                   ▼
┌──────────────── client/ (React 19 + Vite + Tailwind + Zustand) ────────────────┐
│ Landing / Chapter entry → Dashboard → Topics → Quiz → Result → Session summary │
└───────────────────────────────┬────────────────────────────────────────────────┘
                                │  /api/*  (JWT)
┌───────────────────────────────▼──── server/ (Node + Express) ──────────────────┐
│ auth · merge · quiz · session · user routes                                    │
│ pedagogyEngine · masteryService · errorDetection · itsAnalyzer                 │
│ personalizedHint · remedialService · conceptLessonBuilder                      │
│ store/fileStore.js  ── users, learners, sessions → JSON file                   │
│ data/*.json         ── questions, concept content, remedial media (static)     │
└───────────────────────────────┬────────────────────────────────────────────────┘
                                ▼
              Portal recommendation API (proxied: POST /api/merge/recommend)
```

**Persistence.** Users, learner models and sessions are stored in a JSON file (`server/data/app-state.json` by default, or `DATA_FILE_PATH`). There is no database server to run. Questions and lesson content ship as static files in `server/data/`.

---

## API

All routes except auth, merge entry and health require `Authorization: Bearer <JWT>`.

| Method | Route | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a student |
| POST | `/api/auth/login` | Log in, returns a JWT |
| POST | `/api/auth/guest` | Guest session for local use without the portal |
| POST | `/api/merge/entry` | Portal handoff: `{ student_id }` + `X-Merge-Token`, finds or creates the learner, returns a JWT |
| POST | `/api/merge/recommend` | Proxies the session payload to the portal recommendation API |
| POST | `/api/quiz/start` | Start a session for `{ topic, shape }`; returns concept material + first question (or `TOPIC_LOCKED`) |
| POST | `/api/quiz/answer` | Submit an answer; returns diagnosis, the rule that fired, feedback and the next step |
| GET | `/api/quiz/hint` | Next personalised hint for the current question |
| GET | `/api/quiz/remedial` | Remedial lesson for the current concept |
| POST | `/api/session/complete` | Finish a session and save its summary |
| POST | `/api/session/terminate` | End a session early |
| GET | `/api/session/history` | Past sessions |
| GET | `/api/user/dashboard` | Mastery overview per topic and shape |
| GET / PUT | `/api/user/profile` | Learner model / profile update |
| GET | `/api/health` | Health check |

## Client routes

| Route | Page |
|---|---|
| `/mensuration-grade-8` | Landing page (`/` redirects here) |
| `/chapter` | Portal entry: reads `student_id`, `session_id`, `token` from the URL and signs in |
| `/dashboard` | Mastery overview |
| `/topics` | Topic and shape selection (locked topics show progress needed) |
| `/quiz/:topic/:shape` | Adaptive quiz with hints, feedback and remedial content |
| `/result/:sessionId`, `/session-summary` | Session results and change in mastery |
| `/profile` | Learner profile |

---

## Running locally

Prerequisites: **Node 20.19+ or 22.12+** (the Vite 8 client requires it; the server alone runs on Node 18+).

```bash
# 1. API (http://localhost:3016)
cd server
npm install
cp .env.example .env        # set JWT_SECRET
npm run dev

# 2. Frontend (http://localhost:5173, proxies /api -> :3016)
cd client
npm install
npm run dev
```

No database or seed step is needed: the question bank loads from `server/data/` at startup.

### Production build

```bash
cd client && npm run build   # -> client/dist
cd ../server && npm start    # serves the API and, when client/dist exists, the SPA
```

### Tests

```bash
cd server
npm test
```

The unit tests cover the mastery formula and thresholds, confidence updates, rules R3–R7 and frustration detection, the difficulty bounds, the completeness of the question bank, answer tolerance, and misconception detection.

### Environment

| `server/.env` | Purpose |
|---|---|
| `PORT` | API port (default `3016`) |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Token signing |
| `CLIENT_ORIGIN` | Comma-separated allowed origins (empty = reflect any origin) |
| `DATA_FILE_PATH` | Location of the JSON data file (point it at a persistent volume in production) |
| `POST_AUTH_REDIRECT` | Where legacy `/login` and `/register` redirect (default `/dashboard`) |

| `client/.env` | Purpose |
|---|---|
| `VITE_API_URL` | Deployed API origin (production) |
| `VITE_API_PROXY_TARGET` | Dev proxy target (default `http://localhost:3016`) |
| `VITE_DEV_PORT` | Dev server port (default `5173`) |

## Deployment

- **[DEPLOYMENT_ET605.md](DEPLOYMENT_ET605.md)**: the course container deployment (pm2 behind a Cloudflare tunnel, port 3016).
- **[DEPLOY_RENDER_VERCEL.md](DEPLOY_RENDER_VERCEL.md)**: alternative setup with the API on Render and the frontend on Vercel (`client/api/[...slug].js` is a same-origin proxy).

## Project structure

```text
ats/
├── client/                    React + Vite frontend
│   ├── api/[...slug].js       Vercel edge proxy for /api
│   └── src/
│       ├── pages/             Landing, ChapterEntry, Dashboard, TopicSelect, Quiz, Result, SessionSummary, Profile
│       ├── components/        quiz/ (QuestionCard, HintPanel, FeedbackBox, RemedialContent, ...), dashboard/, layout/, ui/
│       ├── store/             Zustand: auth, learner, quiz, merge
│       ├── services/          API clients
│       └── utils/             masteryCalc, topicProgression, mergeTokenParse, ...
├── server/                    Node + Express API
│   ├── controllers/           auth, merge, quiz, session, user
│   ├── services/              pedagogyEngine, masteryService, errorDetectionService, itsAnalyzer,
│   │                          personalizedHintService, remedialService, hint*
│   ├── data/                  questions.seed.json, content.seed.json, remedial media, lesson builder
│   ├── store/                 fileStore (JSON persistence), questionBank, contentCache
│   └── test/                  ITS engine unit tests
└── docs/ITS-Apnaats-Domain-Report.tex   domain knowledge report
```

## Roadmap

- Teacher dashboard with class-wide analytics
- Export a student progress report as PDF
- Read questions aloud for accessibility
- Badges and streaks
- Expand to more chapters (algebra, geometry)
