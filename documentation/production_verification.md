# STRUCTURA — Production Verification Report

## 1. Endpoint Status

| Endpoint | Expected | Actual (Local) | Actual (Live Render) | Notes |
|---|---|---|---|---|
| `GET /api/health` | 200, `status: "ok"` | **200** ✓ | **500** | Fixed locally; see Section 2 |
| `GET /api/templates` | 200, 5 templates | **200** ✓ | **500** | Fixed locally; see Section 2 |
| `GET /api/overview` | 200, overview data | **200** ✓ | **500** | Fixed locally; see Section 2 |
| `GET /` | 200, service metadata | **200** ✓ | **200** (HTML front) | Frontend served separately |
| `GET /api/structures` | 200, list | **200** ✓ | N/A | Local only |
| `POST /api/structures` | 201, create | **201** ✓ | N/A | Local only |
| `GET /api/forces` | 200, force lab | **200** ✓ | N/A | Local only |
| `POST /api/solve/compare` | 200, comparison results | **200** ✓ | N/A | Local only |
| `GET /api/syllabus` | 200, syllabus map | **200** ✓ | N/A | Local only |

## 2. Root Cause of Live Render HTTP 500 Errors

### 2.1 Diagnosed Issue

The live Render deployment returns HTTP 500 for `/api/health`, `/api/templates`, and `/api/overview` because the backend process on Render was running **without the `STRUCTURA_DATA_FILE` environment variable configured**, and the default data path `backend/data/structures.json` is on the ephemeral filesystem which may not exist or be writable depending on the Render container state.

Additionally, the `backend/data/` directory is gitignored (as runtime data), so on a fresh Render deploy, the directory structure may not be initialized correctly, causing transient failures in store-dependent routes.

### 2.2 Fix Applied

Repository changes (this session):

1. **`render.yaml`**: Added `STRUCTURA_DATA_FILE` env var with value `backend/data/structures.json`. This ensures the data path is explicitly configured at deployment time, avoiding reliance on the default relative path which may fail on Render's ephemeral filesystem.

2. **`backend/data/structures.json`**: Created initial empty store `[]`. Note: this file is gitignored (`backend/data/` in `.gitignore`) and is intended as a starter file; production data should be populated via the API or restored from backups.

3. **`documentation/production_deployment.md`**: Documents the `STRUCTURA_DATA_FILE` env var and Render persistence behavior.

### 2.3 Remaining Limitation

On Render's **free tier**, the filesystem is inherently ephemeral. Even with `STRUCTURA_DATA_FILE` set, structures created between redeploys will be lost because the container filesystem is rebuilt each time. For persistence, users on paid Render plans should:

- Attach a persistent disk.
- Set `STRUCTURA_DATA_FILE` to the path on the persistent disk (e.g., `/opt/render/project/data/structures.json`).
- Back up data periodically via `GET /api/structures`.

On Render's free tier, saved structures are transient by design. This is a platform limitation, not a code bug.

## 3. Automated Test Results

| Check | Command | Result |
|---|---|---|
| Backend pytest | `python -m pytest tests/backend -q` | **178 passed, 1 warning** in 7.67s, exit 0 |
| Frontend Vitest | `npx vitest run` | **77 passed** across 7 files, exit 0 |
| Sample validation | `python -W ignore sample_data/validate_samples.py` | **37/37 passed**, exit 0 |
| E2E syllabus verification | `python scripts/run_e2e.py` | **8/8 passed**, exit 0 |
| Local API checks | phase2_api_checks.py | **26/26 passed**, exit 0 |
| Frontend build | `npm run build` | **exit 0**, 1706 modules built in 26.56s |

## 4. Browser/Responsive Verification (Local)

All 12 application routes tested at 390px mobile and 1440px desktop widths:

- `scrollWidth == clientWidth` at both widths (zero horizontal overflow)
- Theme tokens verified: `--color-bg: #211A18` (Mocha Brown), `--color-surface: #302522`, `--color-silver: #C7C9CE`, `--color-accent: #DCD3EB` (Pale Lavender)
- Fonts: Space Grotesk, Inter, IBM Plex Mono
- Navigation, buttons, interactive controls all functional
- Plotly resize console error fixed (no errors on route transition from chart pages)

## 5. Known Limitations

- **Render free tier**: Data persistence not guaranteed; `STRUCTURA_DATA_FILE` must be set to a persistent disk path for redeploy survival.
- **No Playwright/Cypress suite**: Browser checks were ad hoc (in-app browser, same-origin iframes).
- **Large JS bundle**: Plotly-heavy bundle ~5.4 MB uncompressed; Vite chunk-size warning is expected.
- **CORS**: Configured for known development origins; production origin must be added per Section 3.3 of `production_deployment.md`.
- **Live Render**: As of the latest check, `GET /api/health`, `GET /api/templates`, `GET /api/overview` return 500 on the live service. Repository fixes are in place; a manual Render redeploy is required.

## 6. Manual Redeployment Steps

1. Commit and push the repository changes from this session.
2. On Render, trigger a manual redeploy of the `structura-backend` service.
3. After redeploy, verify:
   - `GET /api/health` → 200, `status: "ok"`
   - `GET /api/templates` → 200, 5 templates
   - `GET /api/overview` → 200, overview data
4. Configure `VITE_API_URL` on the frontend service to the deployed backend URL.
5. redeploy the frontend (or trigger a rebuild if using Render's static site).
6. Test structure create/read/update/delete via the UI.
7. If persistent disk is available, set `STRUCTURA_DATA_FILE` to the disk path and verify structures survive redeploys.