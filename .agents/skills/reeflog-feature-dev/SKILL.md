---
name: reeflog-feature-dev
description: >-
  Use this skill when modifying or extending the ReefLog codebase itself
  (adding database tables/fields, REST endpoints, MCP tools, React UI views,
  chart features, or Docker/Synology deployment changes) and verifying builds
  and tests.
---

# ReefLog Feature Development Workflow

Follow this checklist whenever making code changes to ReefLog so backend storage, API, MCP, frontend UI, Docker packaging, and tests stay synchronized.

## 1. Database Layer (`server/db.js`)
- Add new tables or columns using `CREATE TABLE IF NOT EXISTS` (or safe `ALTER TABLE` / migration checks for existing `/data/reeflog.db` files).
- Use `node:sqlite` (`DatabaseSync`) only — do not introduce native C++ SQLite packages.
- Always use single quotes (`'...'`) for SQL string literals.
- Wrap multi-row mutations in `BEGIN ... COMMIT` / `ROLLBACK`.
- If the feature creates timeline-relevant events, include them in `getEvents()`.

## 2. REST API (`server/app.js`)
- Define Zod schemas for request validation and return `400` with `details` on validation errors.
- Follow existing endpoint naming (`/api/<resource>`, `/api/<resource>/:id`).
- Update `buildOpenApiSpec()` and `/api/export` JSON output when adding new collections.

## 3. MCP Server (`server/mcp.js`)
- Register corresponding tools on `createReefLogMcpServer(store)` with clear Zod `.describe(...)` annotations so AI clients understand every field.
- Set `source: 'mcp'` on logged readings, maintenance completions, and dosing changes.

## 4. Frontend UI (`src/`)
- Add fetch helpers in `src/api.js`.
- Keep the dashboard responsive and mobile-friendly for tank-side use.
- Preserve custom SVG chart reliability in `src/components/ParameterChart.jsx` (ensure target range bands and event markers stay visible even with 0 or 1 reading).

## 5. Documentation & Verification
- Update [README.md](../../../README.md) and [docs/API_AND_MCP.md](../../../docs/API_AND_MCP.md) if endpoints, tools, or defaults changed.
- Add or update unit/integration tests in `tests/`.
- Verify production build and all tests pass:
  ```bash
  npm run build
  npm test
  ```
