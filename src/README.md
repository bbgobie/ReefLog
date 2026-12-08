# ReefLog Frontend (`src/`)

React 19 + Vite + Tailwind CSS v4 web dashboard for monitoring reef tank parameters, logging partial tests, managing maintenance reminders, adjusting automated dosers, and tracking livestock.

## Structure

- `App.jsx`: Top-level layout, navigation tabs (`Dashboard`, `History`, `Maintenance`, `Dosing`, `Livestock`, `Settings & AI`), API key unlock screen, and dashboard overview.
- `api.js`: Fetch client wrapping `/api/*` endpoints and optional `localStorage` API key header injection.
- `utils/format.js`: Value decimal rounding, target range string formatting, date/relative time formatting, and status badge metadata.
- `components/`:
  - `ParameterChart.jsx`: Custom responsive SVG time-series chart plotting readings by date with shaded target range bands, min/max reference lines, hover tooltips, and timeline event markers (maintenance, dosing changes, livestock).
  - `LogModal.jsx`: Partial parameter entry modal with custom date/time, optional notes, and live target-range validation.
  - `HistoryTab.jsx`: Filterable reading log with inline edit/delete and CSV/JSON export links.
  - `MaintenanceTab.jsx`: Recurring maintenance tasks, due/overdue status badges, one-click completion, and history log.
  - `DosingTab.jsx`: Automated doser channels (`mL/day`, linked parameter) and automatic setting change history.
  - `LivestockTab.jsx`: Coral, fish, and invertebrate inventory with category/status filters.
  - `SettingsTab.jsx`: Tank profile, parameter tracking toggles, target min/max range editor, custom parameter creator, and copy-pasteable MCP/REST snippets.

## Development & Build

```bash
npm run dev:client   # Vite dev server on :5173 (proxies /api and /mcp to :3000)
npm run build        # Outputs production bundle to ../dist/
```
