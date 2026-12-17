# ChefMate.AI (Chefora)

AI-powered cooking and nutrition application. Users upload a photo of kitchen ingredients, confirm or edit detected ingredients, and generate relevant recipes with step-by-step instructions and structured nutrition estimates.

## Stack

- **Frontend:** Next.js (App Router) + TypeScript (`frontend/`)
- **Backend:** Python 3.12 + FastAPI (`backend/`)
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth + Supabase Storage (Phase 1+)
- **AI:** Google Gemini for vision, structured recipe generation, and embeddings (Phase 2+)
- **Vector Store / RAG:** Qdrant with a custom Python retriever (Phase 3+)
- **Nutrition Data:** USDA FoodData Central + PostgreSQL cache (Phase 4+)

## Local Development (Phase 0)

### 1. Backend (FastAPI)

```powershell
cd backend
Copy-Item .env.example .env
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

Run backend tests & linter:

```powershell
cd backend
.\.venv\Scripts\pytest
.\.venv\Scripts\ruff check .
```

### 2. Frontend (Next.js)

```powershell
cd frontend
Copy-Item .env.example .env.local
npm run dev
```

Verify frontend types, lint, and production build:

```powershell
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```
