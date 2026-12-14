# Changelog

This document tracks changes, documentation additions, and configuration updates made to the **AI-Based Personalized Diet Recommendation and Nutrition Management System** repository.

---

## Live activity tracker — day charts, interaction and mobile layout

### Added
- **Movement around the clock** — steps per hour as a 24-wedge radial dial.
  A day is cyclical, so 23:00 is adjacent to 00:00; a left-to-right bar chart
  is the one shape that cannot show that. Wedge length encodes steps, colour
  encodes the hour's dominant activity state.
- **Heart rate through the day** — gradient area over named heart-rate zone
  bands, with a dashed resting-rate reference line, a directly labelled peak,
  an activity-state ribbon, and pointer/touch scrubbing.
- Per-hour aggregates on the activity summary: `hourly_distance_km`,
  `hourly_active_calories` and `hourly_state`, so the dial can report an
  hour's real figures instead of estimating them client-side.
- `hr_zones` and `max_heart_rate_estimated` on the activity summary. Zone
  thresholds now have one definition, server-side.
- `useMediaQuery` hook, for layout changes CSS cannot express.
- `ChartDataTable`: the figures behind a chart, as real markup.
- 12 chart tests, covering keyboard navigation, the table fallback and the
  phone rendering.

### Fixed
- `WearerProfile.max_hr` only derived from age inside `from_profile()`; the
  plain constructor left a hardcoded 192, so `WearerProfile(age=55)` built a
  55-year-old carrying a 22-year-old's maximum and every heart-rate zone
  computed from it was wrong. It now derives in `__post_init__`. The
  production path always used `from_profile`, so no user-facing value was
  affected.
- The heart-rate zone named *Resting* and the activity state named *Resting*
  rendered as adjacent chips. The zone chip now reads "Resting zone".
- Ten grids were pinned to a fixed 3, 4, 5 or 6 equal columns and never
  collapsed; a six-column banner gave each column about 45px on a 375px
  phone. They now size on available width and need no breakpoint.
- Page content width is one shared `--content-max` token. The dashboard grid
  capped itself at 1200px while the date navigator and analytics bar above it
  ran full width, and the activity and profile pages had no cap at all.
- Removed a dead duplicate `.coach-tab-container` width rule.

### Changed
- Cards no longer respond to hover. A card is a container, not a control:
  lighting every one of them up implies the whole surface is clickable and
  leaves nothing to mark the parts that are. Hover feedback now belongs to
  buttons, chips, links and chart controls.
- Breakpoints consolidated from eight ad-hoc widths to two: 720px and 560px.

---

## [Unreleased]

### Added
- **Live activity tracking from a smart watch**: a new `Live Activity` tab and
  a dashboard card streaming minute-level heart rate, movement, training load,
  blood oxygen and sleep from a paired wearable.
  - New tables `wearable_devices` and `activity_samples` (migration
    `d5a7c2b8e104`); one row per device-minute, unique on
    `(device_id, log_date, minute_of_day)` so a re-sync tops a day up rather
    than duplicating it.
  - New endpoints under `/api/v1/activity`: `devices/available`, `devices`
    (list/pair/unpair), `sync`, `live`, `summary`, `samples`, `history` and
    `insights`.
  - `backend/wearables.py` holds the simulation and the formulae and knows
    nothing about the database; `backend/activity_service.py` owns persistence
    and sync. Swapping the mock for a vendor SDK is one call inside
    `sync_day`.
  - **The data is simulated.** No wearable SDK is integrated, so every paired
    device is generated — deterministically per wearer, device and day, and
    shaped by a schedule of sleep/rest/light/walking/workout states against the
    user's own body measurements. `is_mock` is carried through the API and
    rendered as a `MOCK` badge; nothing is presented as a measurement.
- **Activity-aware nutrition targets**: part of the day's active energy is
  credited back to the calorie target, and the protein and hydration asks
  scale with it. Active calories below 150 kcal earn nothing (ordinary
  movement is already in the profile's activity multiplier) and the surplus is
  credited at 65%, because a wrist device over-reports expenditure and eating
  all of it back is the standard way a tracked deficit quietly closes.
  `GET /recommendations` and `POST /recommendations/daily-plan` take a new
  `use_activity` flag (default on), and the coach's context now carries one
  line of activity for the day.
- **Multi-day date navigation**: Dashboard date picker and previous/next day navigation allowing users to browse past meal logs, inspect daily summaries, and backfill meals for specific dates.
- **7-day nutrition analytics endpoint**: `GET /api/v1/meals/history` aggregating calories, targets, macros, and meal counts over customizable multi-day windows.
- **Interactive SVG 7-day trends chart**: Dependency-free SVG chart on the dashboard displaying daily calories vs target guidelines with hover tooltips and adherence metrics.
- **Dietary fiber tracking**: Added dietary fiber to the dashboard progress grid alongside protein, carbohydrates, and fats.
- **Food search cuisine & diet filtering**: `GET /api/v1/foods` now supports `region` (`South Asian`, `East Asian`, `Western`, `Global`) and `category` (`vegan`, `vegetarian`, `non-vegetarian`) filters with frontend filter chips.
- **Hierarchical dietary classification**: Fixed diet filtering so selecting `Vegetarian` properly includes all `Vegan` dishes (`is_vegan => is_vegetarian`), updated badge to `🌿 Vegan (Veg)` with descriptive tooltips, and resolved mutual exclusion bug.
- **Catalog dietary synchronization**: Added `sync_food_classifications()` to keep existing database rows synchronized with keyword heuristics; resolved Buff Chowmein, Buff Choila, and meat dishes incorrectly marked as vegan.
- **Oatmeal staple additions & serving size heuristics**: Added cooked oatmeal, oatmeal porridge, and rolled oats to the catalogue; refined household serving sizes so baked items (cookies, bread, bagels) receive discrete piece/slice portions.
- **Recommendations log prompt modal**: Removed slot selector from top filter bar; clicking `+ Log Meal` now prompts with a dedicated modal for meal slot (`Breakfast`, `Lunch`, `Dinner`, `Snack`), servings stepper, and live macro preview before saving.
- **Single root `.env`**: Backend and frontend now share one `.env` at the repository root (Vite `envDir: '..'`; only `VITE_*` reaches the browser). `backend/.env` is no longer loaded -- it was always shadowed by the root file -- and the three templates are merged into one root `.env.example`.
- **Network error surfacing & search UX**: Added search error banner when backend is unreachable, automatic filter reset on new search queries, and a clear filters button when active filters hide matching results.
- **[LLM provider](docs/llm_provider.md)**: Replaced Ollama with Gemini REST via failover chain across keys and models with time budgeting and model retirement.

---

## [Production Readiness] - 2026-09-16

A security, correctness and maintainability pass across the whole project.
Breaking API changes: every user-scoped endpoint now requires a bearer token
and no longer accepts an email parameter.

### Security
- **Removed hardcoded database credentials** from `backend/database.py`,
  `run_backend.ps1` and `run_backend.bat`. The credential is in the git history
  and **must be rotated in Supabase**. Configuration now comes exclusively from
  the environment via the new `backend/config.py`.
- **Added JWT authentication.** The API previously had none: every endpoint
  took an email and trusted it, so any client could read or modify any user's
  health data. `GET /api/v1/users`, which dumped every registered email
  address, is removed.
- **Enforced ownership on every mutation.** `DELETE /meals/{id}` had no check
  at all and returned the victim's full meal log in its response.
- **Replaced unsalted SHA-256 password hashing with bcrypt** (cost 12).
  Existing accounts still log in and are upgraded transparently.
- **Bounded all input** with Pydantic; capped profile images at 512 KB;
  escaped `LIKE` wildcards in food search.
- Startup no longer issues `DROP TABLE` on the live database.

### Fixed
- **Daily totals were lifetime totals.** Meals now carry a `log_date` and every
  query is scoped to a calendar day. The dashboard had been summing the user's
  entire history and labelling it "today".
- **Macro splits now vary by fitness goal** (30/40/30, 25/50/25, 35/45/20) as
  `docs/ml_model.md` always specified. The frontend hardcoded 25/50/25.
- **A rejected meal delete no longer removes the meal locally** — the failure
  branch was missing a `return` and fell through to the offline fallback.
- **Stale recommendation responses are discarded** instead of overwriting newer
  ones.
- Target calories are floored at 1200 kcal.
- `Keto` removed from dietary preferences; it was accepted and silently ignored.

### Machine learning
- **Dietary classifier rewritten** to match on word boundaries with a
  plant-based allow-list. Substring matching had labelled all 18 soy products,
  `peanut butter` and `honeydew melon` as non-vegan and `graham crackers` as
  non-vegetarian. Added composite dishes (`big mac`, `cold cuts`) and 16 South
  Asian meat terms (`buff`, `masu`, `mach`, `sukuti`), which moved 30 meat
  dishes out of the vegetarian set.
- **Cosine distance replaced with Euclidean.** Cosine is scale-invariant, so it
  matched macro ratios and ignored amounts entirely.
- **Added quality-aware re-ranking** (0.6 match + 0.4 nutrient density). The
  recommender had been returning hushpuppies and chocolate wafers to a user on
  a weight-loss goal.
- **LSTM is now seeded and evaluated** on a held-out split (validation MAE
  ±32 kcal), with weights fingerprinted by training configuration. Its
  docstring now states plainly that the synthetic targets are linear.
- The predicted fibre target is used instead of being discarded.
- The scaler and neighbour index are cached instead of refit per request.

### Added
- `POST /api/v1/chat` — the nutrition coach endpoint the docs had always
  described, backed by Ollama with a rule-based fallback.
- `GET /api/v1/meals/summary` — consumed, target and remaining for a day.
- **Alembic migrations**, replacing ad-hoc `ALTER TABLE` at startup.
- **GitHub Actions CI**: pytest with coverage, migration up/down, frontend
  typecheck/lint/test/build, and a job that fails if a credential is committed.
- `food_dataset/` is now tracked. It was gitignored while being required at
  runtime, so a fresh clone could never start.
- `torch` added to `requirements.txt`; it was imported but never declared.

### Changed
- **`App.tsx` split from 2,343 lines into `api/`, `hooks/`, `components/` and
  `lib/`.** It had held 46 `useState` hooks and every `fetch` call inline.
- **Test suite isolated from production.** It had run against the live Supabase
  database, creating and deleting real users. Coverage grew from 4 files to 121
  backend and 18 frontend tests.
- **All documentation rewritten to match the code.** The previous docs
  described JWT auth, an Ollama chatbot, React Router, Axios, Chart.js,
  Tailwind, K-Means and five database tables, none of which existed.
- Removed `passlib` (incompatible with the installed bcrypt 5.x), the unused
  `backend/data/` CSV, and the session "token tracker" that counted a
  hardcoded 120 tokens per message.

---

## [Profile Access, Clock, and Usage Tracking Update] - 2026-09-02

### Added
- **Social-style profile access**: A profile/avatar button was added to the top-right corner of the app so users can open a dedicated profile view from the main navigation.
- **Live clock display**: A real-time clock was added to the top-right area of the app to support daily activity awareness and give the interface a more polished social-style feel.
- **Usage/token tracker**: A lightweight usage monitor was added to estimate AI coaching consumption based on prompts and meal-tracking activity within the session.
- **Profile detail view**: A dedicated profile page displays key health metrics, goals, and app usage in a cleaner layout.

### Changed
- **[README.md](README.md)**: Updated to include the new profile access workflow, live time functionality, and usage tracking overview.
- **Frontend navigation flow**: The dashboard navigation now supports a profile toggle while preserving the existing nutrition dashboard and AI coach experience.

---

## [Initial Setup & Documentation Update] - 2026-08-10

### Added
- **[.gitignore](.gitignore)**: Roots Git ignore rules for ignoring frontend Node modules, Python venv, and local databases/.env secrets (allows tracking `.env.example`).
- **[.env.example](.env.example)**: Moved to root. Setup with environment templates for both FastAPI backend and React/Vite frontend.
- **[requirements.txt](requirements.txt)**: Python backend dependency definitions (FastAPI, SQLAlchemy, Scikit-learn, Pandas, Ollama).
- **[frontend/](frontend/)**: Initialized React frontend application scaffolded using Vite and configured with **TypeScript** and Bun.
- **[backend/](backend/)**: Initialized FastAPI backend scaffold containing `main.py` router skeleton, `database.py` configurations (SQLAlchemy setup), and `.env` template (configured for local Ollama service).
- **[System Architecture](docs/architecture.md)**: Detailed core stack components (React + FastAPI + PostgreSQL + ML Engine + Ollama Chatbot).
- **[Database Schema](docs/database_schema.md)**: Designed PostgreSQL ERD and table specifications (`users`, `health_profiles`, `food_items`, `daily_logs`, `log_items`, `chat_logs`).
- **[API Endpoints](docs/api_endpoints.md)**: Created FastAPI routing schemas for authentication, profile metrics, tracking logs, and chatbot queries.
- **[ML Engine Design](docs/ml_model.md)**: Documented Mifflin-St Jeor math targets and KNN Cosine Similarity recommendation algorithm with code snippets.

### Changed
- **[README.md](README.md)**: Rewritten in UTF-8 formatting and updated with quick links to all newly created design docs.
- **[System Workflow](docs/workflow.md)**: Redesigned the workflow diagram to shift from a linear structure to an onboarding (linear) and daily lifecycle (cyclical) tracking system.
