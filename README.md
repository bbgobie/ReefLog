# ReefLog

Self-hosted reef tank parameter, maintenance, automated dosing, and livestock logbook designed to run in a single Docker container on a **Synology NAS** (`linux/amd64` or `linux/arm64`). Includes a dark oceanic web dashboard, time-series graphs with shaded target ranges and event markers, a REST API, and a built-in **Model Context Protocol (MCP)** server for AI assistants.

## Features

- **Water Parameter Monitoring & Graphs**
  - Starts tracking **Alkalinity**, **Calcium**, **Phosphate**, **Nitrate**, and **Magnesium** by default.
  - Pre-configured built-ins (**Salinity**, **Temperature**, **pH**, **Ammonia**, **Nitrite**, **Potassium**, **ORP**) can be toggled on/off anytime in **Settings & AI**, or you can create custom parameters.
  - **Partial Logging**: Enter only the parameters you measured during a test session — blank fields are skipped.
  - **Target Range Graphing**: Plots readings by actual test date/time with shaded target bands, min/max reference lines, status badges, and hover tooltips.
- **Maintenance & Task Reminders**
  - Recurring interval reminders (e.g., Water Change, Clean Skimmer Cup, Replace Carbon/Media) with `Overdue` / `Due Soon` / `Scheduled` tracking.
  - One-click task completion logs the event and advances the next due date.
- **Automated Doser Settings, Product Catalog & Recommendations**
  - Configure total net system water volume (`gal` or `L`) directly or from display + sump fill level − rock/sand displacement in **Settings**.
  - Link each doser channel to a supplement from the **Dosing Product Catalog** (pre-seeded with ESV B-Ionic 2-Part Alk/Ca and B-Ionic Nitrate) storing potency per mL/gal and label max limits.
  - Calculates parameter drift since the last dose or water-change event (requiring >= 3 readings over 3+ days), displays a test-kit uncertainty range, supports an optional **Recover over 7 days** toggle, caps at label maximums while blocking increases when a parameter is already above target, annotates trends with water changes/dose changes/livestock additions, and provides a one-click **Apply Recommendation** action.
- **Livestock Inventory & Progression Photos**
  - Track corals, fish, invertebrates, anemones, and macroalgae with acquisition date, placement, vendor, status (`active`, `quarantine`, `rehomed`, `passed`), editable details, and dated observation notes over time.
  - Upload dated photos for each specimen (with live upload progress) to track growth and coloration over time. Photos are organized under `/data/photos/` (`originals/livestock/<id>-<name>/` and `originals/tank/YYYY-MM/`), preserve original EXIF camera metadata, auto-detect EXIF capture dates, and embed ReefLog XMP metadata (tank name, livestock name, species, category, placement, and notes) directly into JPEG/PNG/VP8X files alongside optimized thumbnails and large display views.
- **Full Tank Shots (FTS) & Tank Progression**
  - Dedicated **Tank Photos** gallery and chronological timeline (`Day 0` -> `Day N`) with side-by-side Before & After comparison, metadata editing, and full-original download.
- **Automated SQLite Backups**
  - Consistent hot snapshots use SQLite `VACUUM INTO`, with a daily schedule and 14-day retention by default.
  - Configure frequency and retention, create a backup immediately, download snapshots, or restore them from **Settings**. Backups are stored under `/data/backups/`.
- **Chart Event Markers**
  - Overlays maintenance completions, linked doser setting changes, livestock additions, and full tank shots directly onto parameter charts with filter controls (`All`, `Maintenance`, `Dosing`, `Livestock`, `Tank Shots`, `Off`).
- **Built-in AI MCP Server & REST API**
  - Streamable HTTP MCP at `http://<nas-ip>:3000/mcp`
  - Legacy SSE MCP at `http://<nas-ip>:3000/mcp/sse`
  - Stdio MCP entry point at `server/mcp-stdio.js`
  - Full REST API under `/api/*`, OpenAPI spec at `/api/openapi.json`, and CSV/JSON exports.
  - See [docs/API_AND_MCP.md](./docs/API_AND_MCP.md) for complete endpoint and MCP tool payloads.

---

## Deploying on Synology NAS

Your SQLite database (`reeflog.db`, plus its `-wal` and `-shm` journal files), uploaded photos (`photos/`), and automated snapshots (`backups/`) live in `/data` inside the container, mapped to `./data` on your NAS. **All readings, target ranges, maintenance history, doser settings, livestock, and photos persist across container restarts, rebuilds, and image updates.**

### Option A: Pull Pre-Built Image from GitHub Container Registry (Fastest)

When you push to `main` (or tag a release like `v1.0.0`), the GitHub Actions workflow in `.github/workflows/ci-release.yml` automatically builds and publishes a multi-arch (`linux/amd64` + `linux/arm64`) image to `ghcr.io/<your-github-username>/reeflog`.

1. On your Synology NAS, create `/volume1/docker/reeflog` and `/volume1/docker/reeflog/data`.
2. Download `docker-compose.synology.yml` from your GitHub Release (or copy `docker-compose.ghcr.yml` and replace `YOUR_GITHUB_USERNAME` with your lowercase GitHub username) and save it as `docker-compose.yml` in `/volume1/docker/reeflog`.
   > Note: If your GitHub repo is **private**, either make the GHCR package visibility **Public** in GitHub Package Settings or log in to `ghcr.io` in Container Manager / SSH (`docker login ghcr.io`).
3. Open **Container Manager** on DSM -> **Project** -> **Create**, point to `/volume1/docker/reeflog`, and start the project.
4. Open `http://<your-synology-ip>:3000`.

### Option B: Build Directly on Your NAS from Source (Container Manager / SSH)

1. Copy this project folder onto your NAS (for example: `/volume1/docker/reeflog`).
2. Create an empty `data` directory inside it (`/volume1/docker/reeflog/data`).
3. Open **Container Manager** on DSM -> **Project** -> **Create**, set **Path** to `/volume1/docker/reeflog`, and select **Use existing `docker-compose.yml`**.
4. Or run via SSH:

```bash
cd /volume1/docker/reeflog
mkdir -p data
docker compose up -d --build
```

To upgrade later without losing data:

```bash
# If using Option A (GHCR image):
docker compose pull && docker compose up -d

# If using Option B (building from source):
git pull && docker compose up -d --build
```

---

## Connecting an AI Assistant (MCP)

Add ReefLog to any MCP-compatible AI client (Claude Desktop, Cursor, Antigravity, etc.):

```json
{
  "mcpServers": {
    "reeflog": {
      "url": "http://<your-synology-ip>:3000/mcp"
    }
  }
}
```

If you enable `REEFLOG_API_KEY` in `docker-compose.yml`, pass `Authorization: Bearer <your-key>` or `X-API-Key: <your-key>` on `/api/*` and `/mcp*` requests.

### Workspace AI Skills

This repository also includes built-in instructions and skills for AI assistants:
- [AGENTS.md](./AGENTS.md) — Architecture, conventions, and verification commands for AI coding agents working on this repo.
- [.agents/skills/reeflog-tank-assistant/SKILL.md](./.agents/skills/reeflog-tank-assistant/SKILL.md) — Workflow for AI assistants updating parameters, dosers, maintenance, and livestock via MCP or REST.
- [.agents/skills/reeflog-feature-dev/SKILL.md](./.agents/skills/reeflog-feature-dev/SKILL.md) — Workflow for AI coding agents extending ReefLog's database, API, MCP tools, and React UI.

---

## Local Development & Testing

```bash
npm install
npm run dev:server   # Terminal 1: Express API + MCP on :3000
npm run dev:client   # Terminal 2: Vite dev server on :5173
```

Build production frontend & run all tests:

```bash
npm run build
npm test
```

Test suites live in `tests/`:
- `tests/reeflog.test.js` — Integration tests for REST API, API key auth, Streamable HTTP MCP tools/resources, maintenance, automated dosing, livestock, and chart event markers.
- `tests/db-unit.test.js` — Unit tests for status evaluation, key normalization, partial logging validation, dosing change detection, and maintenance scheduling.
- `tests/format-utils.test.js` — Unit tests for value and target range formatting utilities.
