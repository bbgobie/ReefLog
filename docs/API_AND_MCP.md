# ReefLog API & MCP Reference

Base URL: `http://<your-synology-ip>:3000`

If `REEFLOG_API_KEY` is configured, include either:
- `Authorization: Bearer <key>`
- `X-API-Key: <key>`

(`/api/health` remains unauthenticated for Docker `HEALTHCHECK`.)

---

## MCP Endpoints & Tools

- **Streamable HTTP**: `POST /mcp`
- **Legacy SSE**: `GET /mcp/sse` + `POST /mcp/messages`
- **Stdio**: `node server/mcp-stdio.js`

### Available MCP Tools

| Tool | Purpose | Key Arguments |
| --- | --- | --- |
| `get_tank_summary` | Current tank snapshot, latest readings, dates, deltas, and status | `include_untracked?` |
| `list_parameters` | All parameter keys, units, target ranges, and tracking flags | `tracked_only?` |
| `log_parameters` | Log 1 or more parameters (partial submissions supported) | `values` (`{ key: number }`), `measured_at?`, `note?` |
| `get_parameter_history` | Time-series readings, stats (`min`, `max`, `avg`, `% in range`), and events | `parameter?`, `days?`, `start_date?`, `end_date?`, `limit?` |
| `configure_parameter` | Update target min/max, unit, tracked toggle, or create custom parameter | `parameter`, `create?`, `target_min?`, `target_max?`, `tracked?`, `unit?` |
| `update_reading` | Edit an existing reading's value, date, or note | `reading_id`, `value?`, `measured_at?`, `note?` |
| `delete_reading` | Remove an erroneous reading | `reading_id` |
| `list_maintenance_tasks` | List scheduled maintenance tasks and recent completion logs | `active_only?` |
| `complete_maintenance_task` | Complete a task (or log ad-hoc maintenance) and advance next due date | `task_id?`, `title?`, `completed_at?`, `details?`, `notes?` |
| `list_dosing_channels` | List automated doser channels and recent dose change history | `active_only?` |
| `set_dosing_channel` | Create a doser channel or update `daily_amount` (auto-logs changes) | `channel_id?`, `name?`, `product_id?`, `parameter_key?`, `daily_amount`, `unit?`, `note?` |
| `set_tank_volume` | Configure net water volume or display/sump/displacement breakdown (`gal`/`L`) | `volume_unit?`, `volume_mode?`, `volume_total?`, `volume_display?`, `volume_sump?`, `volume_sump_fill_percent?`, `volume_displacement_percent?` |
| `list_dosing_products` | List supplement catalog entries with potency and label maximums | `parameter?` |
| `get_dosing_recommendations` | Calculate drift-based & recovery dosing recommendations with safety limits | `recover_to_target?`, `recovery_days?` |
| `list_livestock` | List corals, fish, and invertebrates | `category?`, `status?` |
| `add_livestock` | Add new livestock to the tank inventory | `name`, `category?`, `species?`, `quantity?`, `acquired_at?`, `placement?`, `status?`, `notes?` |
| `update_livestock` | Update livestock details (name, species, placement, status, notes) | `livestock_id`, `name?`, `species?`, `placement?`, `status?`, `notes?` |
| `list_livestock_notes` | List dated progression notes for a livestock item | `livestock_id`, `order?` |
| `add_livestock_note` | Add a dated progression note for a livestock item | `livestock_id`, `note`, `noted_at?` |
| `delete_livestock_note` | Delete a livestock note | `note_id` |
| `list_photos` | List full tank shots or livestock progression photos | `scope?`, `livestock_id?`, `order?`, `limit?` |
| `update_photo` | Update photo date, milestone label, or notes | `photo_id`, `taken_at?`, `title?`, `notes?` |
| `delete_photo` | Delete a photo and its stored image files | `photo_id` |

### Available MCP Resources

- `reeflog://summary` — Live JSON tank summary
- `reeflog://parameters` — Full parameter definitions and target ranges

---

## REST API Endpoints

### Parameters & Readings
- `GET /api/health`
- `GET /api/openapi.json`
- `GET /api/settings` / `PATCH /api/settings`
- `GET /api/summary?include_untracked=false`
- `GET /api/parameters?tracked=true`
- `POST /api/parameters`
- `PATCH /api/parameters/:idOrKey`
- `DELETE /api/parameters/:idOrKey`
- `GET /api/readings?parameter=alkalinity&start=...&end=...&limit=200`
- `POST /api/readings`
- `PATCH /api/readings/:id`
- `DELETE /api/readings/:id`
- `GET /api/history?parameter=alkalinity&days=30`
- `GET /api/events?parameter=alkalinity&start=...&end=...`
- `GET /api/export?format=json|csv`
- `GET /api/backups` — list snapshots and current schedule settings
- `POST /api/backups` — create a snapshot immediately
- `PATCH /api/backups/settings` — set `backup_interval_days` (1–365) and `backup_retention_days` (1–3650)
- `GET /api/backups/:filename/download` — download a managed snapshot
- `POST /api/backups/:filename/restore` — restore a managed snapshot

#### Example: Log Partial Parameters
```bash
curl -X POST http://localhost:3000/api/readings \
  -H "Content-Type: application/json" \
  -d '{
    "measured_at": "2026-12-07T20:30:00Z",
    "note": "Hanna checker",
    "values": {
      "alkalinity": 8.5,
      "phosphate": 0.04
    }
  }'
```

Backups run daily and are retained for 14 days by default. Configure the schedule in **Settings** or with:
```bash
curl -X PATCH http://localhost:3000/api/backups/settings \
  -H "Content-Type: application/json" \
  -d '{"backup_interval_days":1,"backup_retention_days":14}'
```
Snapshots are written to `/data/backups/` (next to the database file). Restore replaces the current database contents; create and download a fresh backup first if you need to preserve the current state.

### Maintenance
- `GET /api/maintenance/tasks?active=true`
- `POST /api/maintenance/tasks`
- `PATCH /api/maintenance/tasks/:id`
- `DELETE /api/maintenance/tasks/:id`
- `POST /api/maintenance/tasks/:id/complete`
- `GET /api/maintenance/logs` / `POST /api/maintenance/logs` / `DELETE /api/maintenance/logs/:id`

#### Example: Complete Water Change
```bash
curl -X POST http://localhost:3000/api/maintenance/tasks/1/complete \
  -H "Content-Type: application/json" \
  -d '{"details":"15% (15 gal)","notes":"Matched 1.025 SG"}'
```

### Automated Dosing
- `GET /api/dosing/channels`
- `POST /api/dosing/channels` (accepts `product_id` from `/api/dosing/products`)
- `PATCH /api/dosing/channels/:id` (automatically records a change in `/api/dosing/logs` when `daily_amount` changes)
- `DELETE /api/dosing/channels/:id`
- `GET /api/dosing/logs?parameter=alkalinity` / `DELETE /api/dosing/logs/:id`
- `GET /api/dosing/products` / `POST /api/dosing/products` / `PATCH /api/dosing/products/:idOrKey` / `DELETE /api/dosing/products/:idOrKey`
- `GET /api/dosing/recommendations?recover_to_target=true&recovery_days=7`

#### Example: Adjust Automated Doser Channel
```bash
curl -X PATCH http://localhost:3000/api/dosing/channels/1 \
  -H "Content-Type: application/json" \
  -d '{"daily_amount":24,"note":"Alk trending down slightly"}'
```

### Livestock
- `GET /api/livestock?category=coral&status=active`
- `POST /api/livestock`
- `PATCH /api/livestock/:id`
- `DELETE /api/livestock/:id`
- `GET /api/livestock/:id/notes` / `POST /api/livestock/:id/notes`
- `PATCH /api/livestock/notes/:noteId` / `DELETE /api/livestock/notes/:noteId`

### Livestock & Full Tank Photos
- `GET /api/livestock/:id/photos?order=asc|desc` — list progression photos for a livestock item
- `POST /api/livestock/:id/photos` — upload `multipart/form-data` (`original`/`file`, optional `large` & `thumb`, `taken_at`, `title`, `notes`)
- `GET /api/tank-photos?order=asc|desc` — list Full Tank Shots (FTS)
- `POST /api/tank-photos` — upload `multipart/form-data` Full Tank Shot
- `GET /api/photos?scope=tank|livestock&livestock_id=...` — list photos across scopes
- `GET /api/photos/:id` / `PATCH /api/photos/:id` / `DELETE /api/photos/:id`
- `GET /api/photos/:id/thumb` — serve thumbnail variant (falls back to large/original)
- `GET /api/photos/:id/large` — serve large display variant (falls back to original)
- `GET /api/photos/:id/original` — serve untouched full-resolution original (`?download=1` to download)

Photos are stored on disk under `/data/photos/` organized into `originals/livestock/<id>-<name>/` and `originals/tank/YYYY-MM/` (with mirrored `large/` and `thumbs/` directories). Original camera EXIF metadata is preserved, EXIF `DateTimeOriginal` is used automatically when `taken_at` is omitted, and ReefLog XMP tags (`dc:title`, `dc:description`, `dc:subject`, `reeflog:*`) are embedded into JPEG, PNG, and VP8X WebP files.
