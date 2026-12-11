# CodeScan

Web platform for scanning Node.js projects with Semgrep, persisting scan history and findings in PostgreSQL, and generating plain-language AI explanations and suggested code diffs.

## Architecture

- **Frontend (`frontend/`)**: Next.js 15 (App Router, React, TypeScript, Tailwind CSS). Proxies `/api/*` requests to the Express backend.
- **Backend (`backend/`)**: Node.js + Express.js REST API, `multer` + `adm-zip` safe archive extractor, asynchronous Semgrep CLI worker, secret redactor, and Gemini / OpenRouter client.
- **Database (`backend/db/schema.sql`)**: PostgreSQL (`projects`, `scans`, `findings`, `ai_insights`).
- **Sample Target (`sample-app/`)**: Small vulnerable Express app containing SQLi, command injection, path traversal, `eval()`, weak PRNG, and hardcoded secrets for quick testing.

## Prerequisites

- Node.js 18+ (tested on Node 26)
- PostgreSQL 13+ (or Docker Compose via `docker-compose.yml`)
- [Semgrep CLI](https://semgrep.dev/docs/getting-started/) installed and accessible on `PATH` (or via `SEMGREP_BIN`)
- A free API key from either [Google AI Studio](https://aistudio.google.com/) (Gemini) or [OpenRouter](https://openrouter.ai/) (`:free` models)

## Setup

### 1. Environment Variables

Copy `.env.example` to `.env` in the repository root (or `backend/.env`):

```bash
cp .env.example .env
```

Key variables:

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@localhost:5432/codescan` |
| `PORT` | Express API port | `4000` |
| `CORS_ORIGIN` | Allowed frontend origin | `http://localhost:3000` |
| `SEMGREP_BIN` | Path or command name for Semgrep CLI | `semgrep` |
| `SEMGREP_CONFIG` | Semgrep ruleset (`p/javascript p/nodejs` or `./rules/nodejs-security.yml`) | `p/javascript p/nodejs` |
| `AI_PROVIDER` | `gemini` or `openrouter` | `gemini` |
| `AI_AUTO_ENRICH` | Auto-run AI enrichment after scan completes (`true`/`false`) | `true` |
| `GEMINI_API_KEY` | Google AI Studio key | — |
| `GEMINI_MODEL` | Gemini model ID | `gemini-2.0-flash` |
| `OPENROUTER_API_KEY` | OpenRouter API key | — |
| `OPENROUTER_MODEL` | OpenRouter `:free` model ID | `meta-llama/llama-3.3-70b-instruct:free` |

> **Offline / local rules note:** If running without internet access to the Semgrep Registry, set `SEMGREP_CONFIG=./rules/nodejs-security.yml` to use the bundled JavaScript/Node.js security ruleset.

### 2. Database

Start PostgreSQL (for example, using the included Compose file):

```bash
docker compose up -d postgres
```

If using an existing PostgreSQL instance, create a `codescan` database and apply the schema:

```bash
cd backend
npm install
npm run migrate
```

### 3. Run Backend & Frontend

Terminal 1 (API server on `:4000`):

```bash
cd backend
npm run dev
```

Terminal 2 (Next.js UI on `:3000`):

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`.

## Testing

Backend unit and API integration tests (uses `pg-mem` and mocked LLM responses, no external DB or API key needed):

```bash
cd backend
npm test
```

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/projects` | Create a project (`name`, `description`) |
| `GET` | `/api/projects` | List projects with scan counts and open findings |
| `GET` | `/api/projects/:id` | Project details and scan history |
| `POST` | `/api/projects/:id/scans` | Upload `.zip` (`file` field) and queue async scan (`202`) |
| `GET` | `/api/scans/:id` | Scan status and severity counts |
| `GET` | `/api/scans/:id/findings` | Scan findings (`?severity=&status=&file=`) |
| `PATCH` | `/api/findings/:id` | Update finding status (`Open`, `Resolved`, `Ignored`) |
| `POST` | `/api/findings/:id/ai/explain` | Generate or return cached AI explanation (`?force=true` to retry) |
| `POST` | `/api/findings/:id/ai/fix` | Generate or return cached AI-suggested fix |
| `GET` | `/api/findings/:id/ai` | Retrieve stored AI insight for a finding |
| `GET` | `/api/dashboard/stats` | Dashboard totals, severity breakdown, recent scans & findings |

## Deployment (Vercel + Render)

Because the backend executes the `semgrep` CLI and runs asynchronous background scans, deploy the frontend on Vercel and the Dockerized backend + PostgreSQL on Render (or Railway/Fly.io):

1. **Backend + PostgreSQL on Render** (using `render.yaml` Blueprint or manual Docker Web Service):
   - Point Render to this repository (`render.yaml` provisions a free PostgreSQL database and `backend/Dockerfile` with Node.js + Semgrep CLI).
   - Add `GEMINI_API_KEY` (or `OPENROUTER_API_KEY`) in Render environment variables.
   - Tables from `backend/db/schema.sql` are applied automatically on boot (`AUTO_MIGRATE=true`).
2. **Frontend on Vercel**:
   - Import the repository in Vercel with **Root Directory** set to `frontend`.
   - Set environment variable `NEXT_PUBLIC_API_URL` to your Render backend URL (e.g., `https://codescan-api.onrender.com`).
3. **Update CORS**:
   - Set `CORS_ORIGIN` on the Render backend to your Vercel URL (comma-separated if multiple origins).

## AI Design

See [docs/ai-design.md](docs/ai-design.md) for prompt templates, Zod output validation, caching, rate-limit handling, and secret redaction rules.
