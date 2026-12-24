# STRUCTURA — Saved-Project Persistence Guide

## 1. Storage Architecture

The application uses a **file-backed JSON store** for user-saved structures. No external database is required, keeping the deployment simple.

### 1.1 Default Data Path

- `default_store_path()` returns `<repo_root>/data/structures.json` when `STRUCTURA_DATA_FILE` is not set.
- The path is determined at `StructureStore` initialization:
  ```python
  override = os.environ.get("STRUCTURA_DATA_FILE")
  if override:
      return Path(override)
  return Path(__file__).resolve().parents[2] / "data" / "structures.json"
  ```

### 1.2 Store Initialization

```python
class StructureStore:
    def __init__(self, path=None):
        self.path = Path(path) if path is not None else default_store_path()
        self._lock = threading.RLock()
```

The store path is writable if the parent directory exists and is writable.

### 1.3 Atomic Writes

Writes use a safe pattern: write to a `.tmp` file, then `os.replace()` to the final path. This prevents corruption if the process crashes during a write.

```python
def _save(self, records):
    self.path.parent.mkdir(parents=True, exist_ok=True)  # create parent if needed
    payload = {"version": 1, "updatedAt": _now(), "structures": list(records.values())}
    temporary = self.path.with_suffix(self.path.suffix + ".tmp")
    temporary.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(temporary, self.path)
```

## 2. Environment Variable Configuration

### 2.1 `STRUCTURA_DATA_FILE`

- **Purpose**: Override the default JSON store path.
- **Format**: Absolute or relative path.
- **Default**: `backend/data/structures.json` (relative to the repository root).

#### Examples

| Scenario | `STRUCTURA_DATA_FILE` Value |
|---|---|
| Local development (default) | (unset, uses `backend/data/structures.json`) |
| Render free tier (ephemeral) | (unset or `backend/data/structures.json`) — data lost on redeploy |
| Render paid with persistent disk | `/opt/render/project/data/structures.json` or `/data/structures.json` |
| Custom deployment | `/path/on/host/structures.json` |

### 2.2 Creating the Data Directory

The application does NOT require the `backend/data/` directory to exist at startup. The `_save()` method creates the parent directory automatically:

```python
self.path.parent.mkdir(parents=True, exist_ok=True)
```

However, for production deployments, it's recommended to pre-create the directory and initialize `structures.json` with an empty array `[]` to avoid a brief period where the store is empty on first write.

### 2.2.1 Initializing the Data File

```powershell
# From the repository root
mkdir backend\data
"[]" | Out-File -Encoding utf8 backend\data\structures.json
```

This creates a starter store that can be populated via the API or the UI.

## 3. Persistence Behavior by Deployment Type

### 3.1 Local Development

- The `backend/data/structures.json` file is stored alongside the code.
- Data persists across browser sessions and backend restarts.
- **No special configuration needed.**

### 3.2 Render Free Tier (Ephemeral Filesystem)

- The container filesystem is rebuilt on each redeploy.
- Structures created via the UI or API are **lost** after redeploy.
- To maximize data survival:
  - Do NOT rely on the JSON store for permanent data on the free tier.
  - Use the API to export structures before redeploy: `GET /api/structures` → save the JSON response.
  - Re-import after redeploy via `POST /api/structures`.

### 3.3 Render Paid Plans with Persistent Disks

- Attach a persistent disk via the Render dashboard.
- Set `STRUCTURA_DATA_FILE` to the path on the disk (e.g., `/opt/render/project/data/structures.json` or `/data/structures.json`).
- Data **survives redeploys** because the disk persists across container restarts.
- Back up data periodically using the API or by downloading the JSON file from the disk.

### 3.4 Other Hosting Platforms

- **Heroku**: Set `STRUCTURA_DATA_FILE` to a path on the dyno's filesystem or an external storage service. Note: dyno filesystem is ephemeral.
- **Fly.io**: Set `STRUCTURA_DATA_FILE` to a path on attached storage or in the `/data` volume.
- **Render Static Sites**: The JSON store is not applicable; use an external database or API-backed storage.

## 4. Backup and Recovery

### 4.1 Export Existing Structures

```powershell
# Export all structures from a running backend
curl -o structures_backup.json http://127.0.0.1:8000/api/structures
```

### 4.2 Import Structures

```powershell
# Import a structure from a JSON file
$json = Get-Content structures_backup.json -Raw
Invoke-RestMethod -Uri http://127.0.0.1:8000/api/structures -Method Post -Body $json -ContentType "application/json"
```

### 4.3 Point-in-Time Recovery

If the `structures.json` file is lost or corrupted:

1. Restore from a backup (`structures_backup.json`).
2. Or re-create the data file and re-populate structures via the UI or API.
3. If the file is corrupt, the `StructureStore._load()` method will move it to a `.corrupt` suffix and return an empty store — no data loss if a backup exists.

## 4. Migration to External Database

**Do not migrate unless absolutely necessary.** The JSON store is designed for simplicity and offline use. If a migration is required:

1. Back up existing `structures.json`.
2. Choose an external database (PostgreSQL, SQLite, etc.).
3. Modify `services/store.py` to use the new storage backend.
4. Migrate data: export from JSON, import to the new database.
5. Update `STRUCTURA_DATA_FILE` if the new storage uses a different path configuration.
6. Test all CRUD operations after migration.

**No migration is required for the current JSON store architecture.**

## 5. Testing Persistence

### 5.1 Local Persistence Test

```powershell
# 1. Start the backend
cd backend
uvicorn app.main:app --port 8000

# 2. Create a structure via the API or UI
# (or use the test client)
python -c "
from app.main import app
from fastapi.testclient import TestClient
client = TestClient(app)
r = client.post('/api/structures', json={...})
print(f'Created: {r.status_code}')
"

# 3. Verify the structure survives a restart
# (stop and restart uvicorn, then check the structure still exists)
```

### 5.2 Render Persistence Test (requires persistent disk)

1. Attach a persistent disk on Render.
2. Set `STRUCTURA_DATA_FILE=/opt/render/project/data/structures.json` in the Render dashboard.
3. Redeploy the backend service.
4. Create a structure via the UI.
5. Redeploy again.
6. Verify the structure still exists via `GET /api/structures`.

## 6. Known Issues and Workarounds

### 6.1 Ephemeral Filesystem on Render Free Tier

- **Issue**: Structures lost on redeploy.
- **Workaround**: Export structures before redeploy; re-import after. For persistent data, upgrade to a paid plan with a persistent disk.

### 6.2 Missing `backend/data/` Directory

- **Issue**: On fresh deploy, the directory may not exist immediately.
- **Workaround**: The `_save()` method creates it automatically. Pre-create it with `structures.json` `[]` if desired.

### 6.3 Corrupt Data File

- **Issue**: If `structures.json` is malformed, the store falls back to an empty store and moves the corrupt file to `structures.json.corrupt`.
- **Workback**: Replace the corrupt file with a known-good backup and restart the backend.

## 7. Summary

| Deployment type | Data persistence | `STRUCTURA_DATA_FILE` setting |
|---|---|---|
| Local development | ✓ Persists | Default (unset, `backend/data/structures.json`) |
| Render free tier | ✗ Lost on redeploy | Default or any path (ephemeral) |
| Render paid + persistent disk | ✓ Persists | Path on disk (e.g., `/opt/render/project/data/structures.json`) |
| Other platforms | Varies | Configure per platform docs |