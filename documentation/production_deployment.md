# STRUCTURA — Production Deployment Guide

## 1. Architecture Overview

The application consists of two main components:

- **Backend**: FastAPI application (Python) running via Uvicorn. Handles all API requests, mathematical computations, and JSON-based project persistence.
- **Frontend**: React + Vite + Tailwind CSS application. Provides the user interface and communicates with the backend via the `/api` prefix.

### Intended Hosting Architecture

The application is designed to run as **separate backend and frontend services** on Render:

- **Backend service**: Defined in `render.yaml`, runs `uvicorn app.main:app` on Render's assigned `$PORT`.
- **Frontend service**: Built static site (via `vite build`), served from a Render static site or separate web service. Calls `GET /api/...` which is proxied to the backend during development, or uses `VITE_API_URL` in production.

### Environment Variable Flow

| Variable | Read by | When | Purpose |
|---|---|---|---|
| `PORT` | Backend (Render) | Always | Injected by Render; the port Uvicorn listens on. |
| `STRUCTURA_DATA_FILE` | Backend `default_store_path()` | At app start | Overrides the JSON store path. Default: `backend/data/structures.json`. |
| `VITE_PROXY_TARGET` | Frontend `vite.config.js` | `npm run dev` / `npm run preview` | Where Vite forwards `/api` requests. Default: `http://127.0.0.1:8000`. |
| `VITE_API_URL` | Frontend `api.js` `resolveApiBaseUrl()` | At build time (and dev if set) | Base URL for API calls in the browser bundle. Unset → relative `/api`. |

## 2. Backend Deployment

### 2.1 render.yaml

The `render.yaml` file configures the backend service. Key settings:

```yaml
services:
  - type: web
    name: structura-backend
    env: python
    buildCommand: "pip install -r backend/requirements.txt"
    startCommand: "cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT"
    envVars:
      - key: PYTHON_VERSION
        value: "3.11"
      - key: STRUCTURA_DATA_FILE
        value: "backend/data/structures.json"
```

- `startCommand` uses Render's injected `$PORT` variable.
- `STRUCTURA_DATA_FILE` defaults to `backend/data/structures.json` relative to the repo root.
- The `backend/data/` directory is gitignored (runtime data only).

### 2.2 Local Development

Run the backend from the repository root:

```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

Or with the exact Render start command:

```powershell
cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000
```

The API will be at `http://127.0.0.1:8000`. Vite dev server proxies `/api` to this URL (see `frontend/vite.config.js`).

### 2.3 Required Dependencies

All Python dependencies are declared in `backend/requirements.txt`:

```
fastapi>=0.115
uvicorn[standard]>=0.30
pydantic>=2.7
numpy>=1.26
scipy>=1.11
httpx>=0.27
```

The `uvicorn[standard]` extra includes `click`, `h11`, `hyper-h2`, and `ws4py`.

## 3. Frontend Deployment

### 3.1 Build

```powershell
cd frontend
npm ci
npm run build   # output in frontend/dist/
```

The production build is ~5.4 MB (uncompressed) with a gzipped CSS of 12.41 kB and JS of 1.63 MB. Vite emits the expected chunk-size warning (>500 kB) for the Plotly-heavy bundle — this does not break the build.

### 3.2 VITE_API_URL Configuration

- **Development**: Leave `VITE_API_URL` unset. Vite proxies `/api` to `VITE_PROXY_TARGET` (default `http://127.0.0.1:8000`).
- **Production**: Set `VITE_API_URL` to the deployed backend origin, e.g.:

```powershell
$env:VITE_API_URL = "https://structura-backend-xxxx.onrender.com"
npm run build
```

The `resolveApiBaseUrl()` function in `frontend/src/services/api.js` normalizes both `https://example.com` and `https://example.com/api` to the `/api` prefix.

### 3.3 Production CORS Configuration

The backend CORS middleware (`backend/app/main.py`) currently allows:

```
http://localhost:5173, http://127.0.0.1:5173, http://127.0.0.1:8000
```

For production, add the deployed frontend origin:

```python
allow_origins=[
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8000",
    "https://your-frontend-service.onrender.com",  # add production origin
],
```

## 4. Data Persistence (STRUCTURA_DATA_FILE)

### 4.1 Default Behavior

The `StructureStore` uses a JSON file at the path returned by `default_store_path()`:

- If `STRUCTURA_DATA_FILE` env var is set → use that path.
- Otherwise → `<repo_root>/data/structures.json`.

The `_save()` method creates the parent directory if it doesn't exist (`self.path.parent.mkdir(parents=True, exist_ok=True)`).

### 4.2 Render Persistence

- **Free tier**: Filesystem is ephemeral. Data will NOT survive redeployment. Set `STRUCTURA_DATA_FILE` to a path on a persistent disk if available.
- **Paid plans with persistent disks**: Attach a disk and set `STRUCTURA_DATA_FILE` to `/opt/render/project/data/structures.json` or the path on the attached disk. Data will survive redeploys.

### 4.3 Backing Up Existing Data

Before any redeploy or migration:

```powershell
# Save existing structures.json from the running backend
curl -o backup_structures.json http://127.0.0.1:8000/api/structures

# Or download via the API:
POST /api/structures → list all saved projects
```

### 4.4 JSON Store API

- `GET /api/structures` — list all saved projects
- `POST /api/structures` — create a new project (status 201)
- `GET /api/structures/{id}` — retrieve a specific project
- `PUT /api/structures/{id}` — update a project
- `DELETE /api/structures/{id}` — delete a project
- `POST /api/structures/{id}/analyze` — analyse a saved project

## 5. Verification Checklist

After deployment, verify:

- [ ] `GET https://<backend-host>/api/health` → 200, `status: "ok"`
- [ ] `GET https://<backend-host>/api/templates` → 200, list of 5 templates
- [ ] `GET https://<backend-host>/api/overview` → 200, overview data
- [ ] `GET https://<frontend-host>` → loads the dashboard
- [ ] Structure create/read/update/delete via the UI
- [ ] Saved projects persist across browser refresh (if persistent storage configured)
- [ ] No 500 errors from the API endpoints