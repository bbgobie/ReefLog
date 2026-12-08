# ReefLog Tests (`tests/`)

Uses Node.js 24's built-in test runner (`node --test`) with in-memory SQLite (`:memory:`) databases and ephemeral HTTP servers.

## Test Files

- `reeflog.test.js`: Integration tests for REST endpoints (`/api/health`, `/api/summary`, `/api/readings`, `/api/parameters`, `/api/history`, `/api/export`), `REEFLOG_API_KEY` enforcement, Streamable HTTP MCP tools/resources, and maintenance/dosing/livestock chart event markers.
- `db-unit.test.js`: Unit tests for `evaluateStatus`, `slugifyKey`, partial `logReadings` validation, automated doser `daily_amount` change logging, and maintenance due-date advancement.
- `format-utils.test.js`: Unit tests for frontend numeric and target-range formatting helpers.

## Running Tests

```bash
npm test
```
