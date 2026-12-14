# Database Schema

PostgreSQL in deployment, SQLite for local development and tests. Schema
changes are managed by Alembic (`alembic/versions/`); never by hand-written
`ALTER TABLE` at startup.

```bash
alembic upgrade head      # apply
alembic downgrade -1      # roll back one revision
alembic revision --autogenerate -m "describe the change"
```

### Revisions

| Revision | Purpose |
|---|---|
| `8db187d5ede7` | Baseline. Creates all four tables from nothing. |
| `9c2f4a1b7e30` | Upgrades a legacy pre-JWT database in place. |
| `a4d9c3e1b2f0` | Adds `water_logs`. |
| `b7e2d1a9c405` | Adds `weight_logs`. |
| `c3f8a1e7d912` | Adds `food_items.user_id` for user-created foods. |
| `d5a7c2b8e104` | Adds `wearable_devices` and `activity_samples`. |

A **fresh** database runs them all in order; each one after the baseline
inspects the live schema first and is a no-op where its change is already
present.

A database created **before 2026-09-16** already has the four tables but lacks
`meal_logs.log_date`, `meal_logs.fiber` and `profiles.updated_at`. Running the
baseline against it would fail on `CREATE TABLE`, so stamp it as already
applied first:

```bash
alembic stamp 8db187d5ede7
alembic upgrade head
```

`9c2f4a1b7e30` inspects the live schema before each step, so it is safe to
re-run and safe against a partially-upgraded database. `log_date` is backfilled
from `logged_at` (`logged_at::date` on PostgreSQL, `date(logged_at)` on SQLite)
so historical meals keep the day they were recorded rather than collapsing onto
today.

---

## Entity relationships

```mermaid
erDiagram
    USERS ||--o| PROFILES : "has one"
    USERS ||--o{ MEAL_LOGS : "records"
    USERS ||--o{ WATER_LOGS : "tracks"
    USERS ||--o{ WEARABLE_DEVICES : "pairs"
    WEARABLE_DEVICES ||--o{ ACTIVITY_SAMPLES : "streams"
    FOOD_ITEMS ||..o{ MEAL_LOGS : "copied into"

    USERS {
        int id PK
        string username UK "nullable"
        string first_name
        string middle_name "nullable"
        string last_name
        string email UK
        string password_hash
        timestamptz created_at
    }

    PROFILES {
        int id PK
        int user_id FK_UK
        int age
        string gender
        float height "cm"
        float weight "kg"
        string activity_level
        string fitness_goal
        string dietary_preference
        string profile_image_url
        float bmi "derived"
        float bmr "derived"
        float target_calories "derived"
        float target_protein "derived"
        float target_carbs "derived"
        float target_fat "derived"
        timestamptz updated_at
    }

    MEAL_LOGS {
        int id PK
        int user_id FK
        string name
        float quantity
        string meal_type
        float calories
        float protein
        float carbs
        float fat
        float fiber
        date log_date
        timestamptz logged_at
    }

    WATER_LOGS {
        int id PK
        int user_id FK
        float amount_ml
        date log_date
        timestamptz logged_at
    }

    WEARABLE_DEVICES {
        int id PK
        int user_id FK
        string preset_key
        string vendor
        string model_name
        bool is_mock
        bool is_active
        int battery_pct
        timestamptz last_synced_at
        timestamptz connected_at
    }

    ACTIVITY_SAMPLES {
        int id PK
        int user_id FK
        int device_id FK
        date log_date
        int minute_of_day
        timestamp recorded_at
        string activity_state
        int heart_rate_bpm
        int steps
        float calories_burned
        float distance_km
        float spo2_pct
    }

    FOOD_ITEMS {
        int id PK
        string name
        string serving_size
        string region
        float calories
        float fat
        float saturated_fats
        float monounsaturated_fats
        float polyunsaturated_fats
        float carbohydrates
        float sugars
        float protein
        float fiber
        bool is_vegetarian
        bool is_vegan
    }
```

`FOOD_ITEMS` and `MEAL_LOGS` are linked with a dashed line because there is no
foreign key between them: logging a meal **copies** the nutrition figures onto
the log row. A later correction to the catalogue must not silently rewrite what
someone recorded eating last month.

---

## Tables

### `users`

| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | primary key |
| `username` | `VARCHAR(64)` | unique, indexed, nullable |
| `first_name` | `VARCHAR(100)` | nullable |
| `middle_name` | `VARCHAR(100)` | nullable |
| `last_name` | `VARCHAR(100)` | nullable |
| `email` | `VARCHAR(255)` | unique, indexed, not null |
| `password_hash` | `VARCHAR(255)` | not null |
| `created_at` | `TIMESTAMPTZ` | defaults to now |

`password_hash` holds a bcrypt digest (cost 12). Rows created before that
change hold an unsalted SHA-256 hex digest; those still verify and are
rewritten as bcrypt on the user's next successful login.

### `profiles`

One row per user (`user_id` is unique). `bmi`, `bmr` and the four `target_*`
columns are **derived**: the API recomputes them from age, gender, height,
weight, activity level and goal on every write, so a client cannot store
arbitrary values.

`profile_image_url` stores a base64 `data:` URL, capped at 512 KB by the API.
A dedicated object store would be the right home for these; the cap exists
because an uncapped column is returned in full on every login.

### `meal_logs`

| Column | Type | Notes |
|---|---|---|
| `log_date` | `DATE` | the calendar day the meal counts towards |
| `logged_at` | `TIMESTAMPTZ` | when the row was written |

Both are kept deliberately. `log_date` is the client's local calendar day and
is what every query filters on; deriving it from a UTC timestamp puts evening
meals on the wrong day. Indexed on `(user_id, log_date)`, which is the access
pattern for every dashboard read.

### `water_logs`

| Column | Type | Notes |
|---|---|---|
| `id` | `SERIAL` | primary key |
| `user_id` | `INTEGER` | foreign key to `users.id` |
| `amount_ml` | `FLOAT` | fluid volume in milliliters (positive) |
| `log_date` | `DATE` | the calendar day the intake counts towards |
| `logged_at` | `TIMESTAMPTZ` | when the intake was recorded |

Indexed on `(user_id, log_date)` for fast daily hydration queries.

### `food_items`

Seeded from `food_dataset/FOOD-DATA-GROUP*.csv` on first startup (3,292 rows
after de-duplication). `is_vegetarian` and `is_vegan` are derived by the
keyword classifier in `backend/food_data.py` and are indexed, since dietary
preference filters every recommendation query.

`region` is a coarse cuisine tag (`South Asian`, `East Asian`, `Western`,
`Global`) from a name heuristic.

> `serving_size` is a **display label only**. The published dataset does not
> state a consistent portion basis, so the nutrition figures are stored exactly
> as published and are not rescaled to this label.

### `wearable_devices`

One row per watch or band a user has paired. At most one row per user has
`is_active = true`: two live devices streaming into the same day would
double-count every step, and nothing reconciles them.

| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | primary key |
| `user_id` | `INTEGER` | FK → `users.id`, `ON DELETE CASCADE`, indexed |
| `preset_key` | `VARCHAR(64)` | not null; selects the simulation profile |
| `vendor` | `VARCHAR(64)` | not null |
| `model_name` | `VARCHAR(96)` | not null |
| `is_mock` | `BOOLEAN` | not null, default `true` |
| `is_active` | `BOOLEAN` | not null, default `true`, indexed |
| `battery_pct` | `INTEGER` | nullable |
| `last_synced_at` | `TIMESTAMPTZ` | nullable |
| `connected_at` | `TIMESTAMPTZ` | default `now()` |

> **`is_mock` is load-bearing, not decoration.** No vendor SDK is integrated,
> so every device this application creates is a simulation produced by
> `backend/wearables.py`. The flag is carried through the API and rendered as
> a `MOCK` badge in the UI so synthetic telemetry is never read as a
> measurement of a real person.

### `activity_samples`

Minute-level telemetry: 1,440 rows per device per day.

| Column | Type | Constraints |
|---|---|---|
| `id` | `SERIAL` | primary key |
| `user_id` | `INTEGER` | FK → `users.id`, `ON DELETE CASCADE` |
| `device_id` | `INTEGER` | FK → `wearable_devices.id`, `ON DELETE CASCADE` |
| `log_date` | `DATE` | not null, indexed |
| `minute_of_day` | `INTEGER` | not null, `0`–`1439` |
| `recorded_at` | `TIMESTAMP` | not null |
| `activity_state` | `VARCHAR(16)` | `sleep` / `rest` / `light` / `walk` / `workout` |
| `heart_rate_bpm` | `INTEGER` | |
| `steps` | `INTEGER` | |
| `calories_burned` | `DOUBLE PRECISION` | total, including resting energy |
| `distance_km` | `DOUBLE PRECISION` | |
| `spo2_pct` | `DOUBLE PRECISION` | |

Two constraints carry the weight here:

- `ix_activity_samples_user_date` on `(user_id, log_date)`. The daily roll-up
  reads one day at a time; without the composite index that query scans a
  table growing by half a million rows a user a year.
- `uq_activity_sample_minute` on `(device_id, log_date, minute_of_day)`. A
  re-sync tops a day up rather than appending a second copy of it. Today is
  synced repeatedly as it elapses, so this is the normal path, not an edge
  case.

`log_date` is stored explicitly for the same reason `meal_logs.log_date` is:
the dashboard reports on the wearer's local day, and deriving it from a UTC
timestamp puts a late-evening workout on the wrong one.

---

## Cascades

`profiles`, `meal_logs`, `water_logs`, `weight_logs`, `wearable_devices` and
`activity_samples` declare `ON DELETE CASCADE` against `users.id`, and the ORM
relationships use `cascade="all, delete-orphan"`. Deleting a user removes
their profile, meal history, hydration, weight check-ins, paired devices and
activity telemetry rather than leaving orphaned rows behind a not-null
constraint.

`activity_samples` additionally cascades from `wearable_devices.id`: unpairing
a watch removes the telemetry it produced, so the dashboard cannot show a day
that no connected device accounts for.
