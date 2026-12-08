# AGENTS.md — ReefLog Project Guide

ReefLog is a self-hosted reef tank monitoring app packaged as a single `node:24-alpine` Docker container for Synology NAS (`linux/amd64` and `linux/arm64`).

## Architecture & Key Files

- **Database (`server/db.js`)**: Uses Node.js 24 built-in `node:sqlite` (`DatabaseSync`). Zero native C++ dependencies so Docker builds work cleanly across x86_64 and ARM64 Synology NAS models.
  - Default DB path: `REEFLOG_DB_PATH` env var or `./data/reeflog.db`.
  - Default tracked parameters on fresh DB: `alkalinity`, `calcium`, `phosphate`, `nitrate`, `magnesium`.
- **REST API (`server/app.js`)**: Express 5 router + Zod request validation + `/api/openapi.json` + `/api/export`.
- **MCP Server (`server/mcp.js`, `server/mcp-stdio.js`)**: `@modelcontextprotocol/sdk` server mounted on `POST /mcp` (Streamable HTTP, stateless mode), `GET /mcp/sse` + `POST /mcp/messages` (legacy SSE), and stdio (`server/mcp-stdio.js`).
- **Server Entry (`server/index.js`)**: Mounts API + MCP + CORS + optional `REEFLOG_API_KEY` auth + serves built Vite frontend (`dist/`). Uses Express 5 wildcard `/{*splat}`.
- **Frontend (`src/`)**: React 19 + Vite + Tailwind CSS v4 + Lucide icons + custom responsive SVG time-series chart (`src/components/ParameterChart.jsx`).
- **Docker (`Dockerfile`, `docker-compose.yml`)**: Multi-stage build compiling `dist/` and running `node server/index.js` with `/data` volume persistence.

## Engineering Rules

1. **No native C++ npm packages**: Never replace `node:sqlite` with `better-sqlite3` or native modules that break cross-arch Alpine builds on Synology.
2. **SQLite string literals**: Always use single quotes (`'...'`) in SQLite SQL statements — never double quotes (`"..."`) for string literals.
3. **Partial logging**: Water test entries must never require all parameters; only submitted parameters create rows in `readings`.
4. **Automated doser model**: `dosing_channels` stores current daily settings; updating `daily_amount` must automatically insert a `previous_amount -> new_amount` row in `dosing_logs`.
5. **Keep API, MCP, and UI in sync**: Any new data model or action should be exposed in `server/db.js`, `server/app.js`, `server/mcp.js`, and covered by tests in `tests/`.

## Verification Commands

Always run both after code edits:
```bash
npm run build
npm test
```
