# ChefMate.AI (Chefora)

AI-powered cooking and nutrition assistant. Users upload a kitchen ingredient photo (or enter ingredients manually), edit and confirm their ingredient list, and generate personalized recipes with step-by-step instructions and USDA-backed nutritional estimates.

## Stack

- **Frontend:** Next.js 16 (App Router) + TypeScript + Tailwind CSS (`frontend/`)
- **Backend:** Python 3.12 + FastAPI (`backend/`)
- **Database, Auth & Storage:** Supabase PostgreSQL (with RLS), Supabase Auth, and private Supabase Storage (`supabase/migrations/`)
- **AI (Vision & Recipe Generation):** Groq (`qwen/qwen3.8-27b`) via `groq` SDK
- **Nutrition Data:** USDA FoodData Central API + `nutrition_cache` table

## Core Sections

1. **My Food Profile** (`/onboarding`, `/settings`) — dietary preferences, allergies/exclusions, preferred cuisines, cooking skill, max time, and default servings.
2. **Cook with Chefora** (`/scan`) — ingredient photo recognition, manual comma/newline ingredient entry, editing/confirmation, and AI recipe generation.
3. **My Recipes** (`/recipes`, `/recipes/[id]`) — view previously generated recipes and pin/unpin favorites.

## Setup

### 1. Supabase Database Migrations

Apply the SQL files in `supabase/migrations/` in order via Supabase Dashboard **SQL Editor**:

1. `supabase/migrations/202612170001_initial_schema.sql`
2. `supabase/migrations/202612170002_rls_and_storage.sql`
3. `supabase/migrations/202612180001_table_grants.sql`
4. `supabase/migrations/202612180002_manual_ingredient_scans.sql`
5. `supabase/migrations/202612180003_recipe_generation_fields.sql`

Configure Supabase Auth **Site URL** (`http://localhost:3000`) and **Redirect URL** (`http://localhost:3000/auth/callback`).

### 2. Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
Copy-Item .env.example .env
```

Fill in `backend/.env`:
- Required: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `GROQ_API_KEY`
- Optional (recommended for higher USDA rate limits): `USDA_FDC_API_KEY` (falls back to `DEMO_KEY` with graceful unavailable/partial handling if unset)

Run the API server:

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Run backend tests & linter:

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
.\.venv\Scripts\ruff.exe check .
```

### 3. Frontend (Next.js)

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
```

Fill in `frontend/.env.local` (`NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`), then start the dev server:

```powershell
cd frontend
npm run dev
```

Verify frontend TypeScript, ESLint, and production build:

```powershell
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```
