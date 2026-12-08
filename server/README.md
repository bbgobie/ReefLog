# ReefLog Backend (`server/`)

Node.js 24 backend serving the REST API, MCP server, SQLite database, and built Vite frontend.

## Files

- `index.js`: Express 5 app entrypoint, CORS, optional `REEFLOG_API_KEY` authentication middleware, static `dist/` hosting, and graceful shutdown.
- `db.js`: SQLite persistence via Node 24's built-in `node:sqlite` (`DatabaseSync`), seeding defaults (`alkalinity`, `calcium`, `phosphate`, `nitrate`, `magnesium` tracked; default maintenance reminders) and exposing CRUD/query helpers (`getSummary`, `getHistory`, `getEvents`, maintenance, automated dosing, and livestock).
- `app.js`: Express router with Zod request validation, `/api/openapi.json` generator, and JSON/CSV export (`/api/export`).
- `mcp.js`: Official `@modelcontextprotocol/sdk` server mounted on `POST /mcp` (Streamable HTTP, stateless mode) and `GET /mcp/sse` + `POST /mcp/messages` (legacy SSE).
- `mcp-stdio.js`: Stdio MCP entrypoint for local or `docker exec -i` clients.

## Running Locally

```bash
npm run dev:server
```

Environment variables:
- `PORT` (default `3000`)
- `HOST` (default `0.0.0.0`)
- `REEFLOG_DB_PATH` (default `./data/reeflog.db`)
- `REEFLOG_API_KEY` (optional bearer/`X-API-Key` secret)
