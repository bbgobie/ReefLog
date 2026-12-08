---
name: reeflog-tank-assistant
description: >-
  Use this skill when the user wants an AI assistant to update or query their
  ReefLog reef tank tracker (log water test readings, adjust automated doser
  settings, mark maintenance tasks done, add livestock, update target ranges,
  or analyze parameter trends) via ReefLog's MCP tools or REST API.
---

# ReefLog Tank Assistant Workflow

Use this runbook when interacting with a running ReefLog instance to record updates or analyze tank history.

Reference documentation: [API & MCP Reference](../../../docs/API_AND_MCP.md)

## Transport Selection

- **Preferred**: Use connected ReefLog MCP tools (`get_tank_summary`, `log_parameters`, etc.).
- **Fallback (CLI / HTTP)**: Use `curl` or `fetch` against `REEFLOG_URL` (default `http://localhost:3000`, or the user's Synology NAS URL). If `REEFLOG_API_KEY` is enabled, include `-H "X-API-Key: $REEFLOG_API_KEY"`.

## Common Update Workflows

### 1. Log Water Test Results (Partial Entry)
Users often test only 1–3 parameters at a time. Never invent or zero-fill untested parameters.
- First check available keys if unsure: call `list_parameters` (or `GET /api/parameters`).
- Call `log_parameters` with only the measured keys in `values` (e.g. `{"alkalinity": 8.4, "phosphate": 0.05}`), plus optional `measured_at` (ISO-8601) and `note` (e.g., test kit used).
- Report each logged reading along with whether it is `in_range`, `low`, or `high` relative to the user's configured target range.

### 2. Update Automated Doser Settings
ReefLog tracks what automated dosers are currently set to and logs whenever a setting changes.
- Call `list_dosing_channels` (or `GET /api/dosing/channels`) to find the `channel_id` and current `daily_amount`.
- Call `set_dosing_channel` with `channel_id`, the new `daily_amount`, and a concise `note` explaining why (e.g., `"Alk drifted from 8.5 to 8.1"`).
- Note that changing `daily_amount` automatically creates a dosing change log and adds a chart marker on the linked parameter.

### 3. Complete Maintenance Tasks
- Call `list_maintenance_tasks` (or `GET /api/maintenance/tasks?active=true`) to inspect due/overdue tasks and IDs.
- Call `complete_maintenance_task` with `task_id`, optional `details` (e.g., `"15% (15 gal)"`), `completed_at`, and `notes`.
- Confirm the newly calculated `next_due_at` date back to the user.

### 4. Add or Update Livestock
- Call `add_livestock` (or `POST /api/livestock`) with `name`, `category` (`coral`, `fish`, `invert`, `anemone`, `macroalgae`, `other`), optional `species`, `quantity`, `placement`, `source_vendor`, `acquired_at`, and `status`.

### 5. Review History & Trends
- Call `get_tank_summary` for current snapshot, then `get_parameter_history` (with `days`, e.g., `30` or `90`, and optional `parameter`) to inspect readings, min/max/avg, `% in range`, and correlated chart events (maintenance, doser changes, livestock additions).
