# ChefMate.AI (Chefora)

AI-powered cooking and nutrition assistant. Users upload a kitchen ingredient photo (or enter ingredients manually), edit and confirm their ingredient list, and generate personalized recipes with step-by-step instructions and USDA-backed nutritional estimates.

## Stack

- **Frontend:** Next.js 16 (App Router) + TypeScript + Tailwind CSS (`frontend/`)
- **Backend:** Python 3.12 + FastAPI (`backend/`)
- **Database, Auth & Storage:** Supabase PostgreSQL (with RLS), Supabase Auth, and private Supabase Storage (`supabase/migrations/`)
- **Recipe Reference Retrieval (RAG):** CulinaryDB reference tables in Supabase PostgreSQL (`backend/app/services/ingredient_normalizer.py` + `backend/app/services/culinary_retriever.py`)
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
6. `supabase/migrations/202612300001_culinarydb_tables.sql` (adds CulinaryDB shared reference tables and `match_culinarydb_recipes` RPC)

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

## CulinaryDB Hybrid Retrieval & Dataset Import

Chefora uses a hybrid retrieval + AI generation pipeline:

1. **Ingredient Normalization (`backend/app/services/ingredient_normalizer.py`):** Normalizes user-confirmed ingredient strings and maps aliases, synonyms, and compound ingredients (e.g., *Garam Masala*, *Ginger Garlic Paste*) to canonical CulinaryDB `entity_id` values while preserving unmatched ingredients.
2. **Candidate Retrieval (`backend/app/services/culinary_retriever.py`):** Invokes the read-only PostgreSQL RPC `match_culinarydb_recipes` to fetch a small set of matching CulinaryDB dish concepts (filtered against declared allergies). Candidates are deterministically ranked by:
   - Ingredient overlap count (`+2.5` per matched ingredient)
   - Proportion of recipe ingredients matched (`+4.0 * matched_count / ingredient_count`)
   - Cuisine preference match (`+1.5` when cuisine matches Food Profile preferences)
   - Missing ingredient penalty (`-0.25` per extra missing ingredient, capped)
3. **Grounded Groq Generation:** Compact CulinaryDB reference concepts (title, cuisine, matched/missing ingredient names) are passed as optional inspiration to Groq alongside strict allergy pre/post checks. Matched CulinaryDB IDs are recorded on `public.recipes.rag_source_ids`.
4. **Fail-Safe Fallback:** CulinaryDB contains recipe titles, cuisines, sources, and normalized/compound ingredient mappings—it does **not** include cooking instructions or ingredient quantities. Groq always generates original instructions, and if CulinaryDB has not been imported or is unavailable, recipe generation continues normally.

### Importing CulinaryDB

First apply `supabase/migrations/202612300001_culinarydb_tables.sql` in the Supabase SQL Editor, ensure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in `backend/.env`, and run:

```powershell
cd backend
# Optional dry-run check first (no database writes):
.\.venv\Scripts\python.exe scripts\import_culinarydb.py --zip path\to\CulinaryDB.zip --dry-run

# Live idempotent batch import:
.\.venv\Scripts\python.exe scripts\import_culinarydb.py --zip path\to\CulinaryDB.zip
```

*(You can also pass `--dir path\to\csv_folder` if the 4 CSV files are already extracted.)*

To verify successful ingestion in Supabase SQL Editor:

```sql
SELECT
  (SELECT count(*) FROM public.culinarydb_ingredients) AS ingredients,
  (SELECT count(*) FROM public.culinarydb_ingredient_aliases) AS aliases,
  (SELECT count(*) FROM public.culinarydb_recipes) AS recipes,
  (SELECT count(*) FROM public.culinarydb_recipe_ingredients) AS recipe_ingredients;
```

### Dataset Attribution & Licence

- **Source:** CulinaryDB
- **Licence:** **CC BY-NC-SA 3.0** (Creative Commons Attribution-NonCommercial-ShareAlike 3.0).
- **Non-Commercial Limitation:** CulinaryDB reference data may only be used for non-commercial / academic / portfolio purposes unless a separate commercial licence is obtained.
