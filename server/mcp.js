import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { z } from 'zod';

export function createReefLogMcpServer(store) {
  const server = new McpServer({
    name: 'reeflog',
    version: '1.0.0',
  });

  server.resource(
    'tank-summary',
    'reeflog://summary',
    {
      description: 'Current reef tank summary, latest parameter values, target ranges, and status',
      mimeType: 'application/json',
    },
    async () => ({
      contents: [
        {
          uri: 'reeflog://summary',
          mimeType: 'application/json',
          text: JSON.stringify(store.getSummary({ includeUntracked: false }), null, 2),
        },
      ],
    })
  );

  server.resource(
    'parameters',
    'reeflog://parameters',
    {
      description: 'All configured reef tank parameters, units, target ranges, and tracking status',
      mimeType: 'application/json',
    },
    async () => ({
      contents: [
        {
          uri: 'reeflog://parameters',
          mimeType: 'application/json',
          text: JSON.stringify(store.listParameters({ trackedOnly: false }), null, 2),
        },
      ],
    })
  );

  server.tool(
    'get_tank_summary',
    'Get current reef tank overview with the latest reading, date, delta, target range, and in-range status for each tracked parameter.',
    {
      include_untracked: z
        .boolean()
        .optional()
        .describe('Set true to include disabled/untracked parameters as well'),
    },
    async ({ include_untracked }) => {
      const summary = store.getSummary({ includeUntracked: Boolean(include_untracked) });
      return {
        content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
      };
    }
  );

  server.tool(
    'list_parameters',
    'List all reef tank parameters (keys, names, units, target ranges, and whether each is currently tracked).',
    {
      tracked_only: z.boolean().optional().describe('Only return tracked parameters'),
    },
    async ({ tracked_only }) => {
      const parameters = store.listParameters({ trackedOnly: Boolean(tracked_only) });
      return {
        content: [{ type: 'text', text: JSON.stringify({ parameters }, null, 2) }],
      };
    }
  );

  server.tool(
    'log_parameters',
    'Log one or more reef tank parameter readings. You do NOT need to supply every parameter — only include the parameters measured in this test session.',
    {
      values: z
        .record(z.number())
        .optional()
        .describe(
          'Map of parameter key (e.g. "alkalinity", "calcium", "nitrate", "phosphate", "salinity", "temperature", "ph", "magnesium") to numeric reading value.'
        ),
      measured_at: z
        .string()
        .optional()
        .describe('Optional ISO-8601 timestamp of the test (defaults to current time).'),
      note: z
        .string()
        .optional()
        .describe('Optional note about the test kit, water change, dosing, etc.'),
    },
    async ({ values, measured_at, note }) => {
      if (!values || Object.keys(values).length === 0) {
        return {
          isError: true,
          content: [{ type: 'text', text: 'Provide at least one parameter in "values".' }],
        };
      }
      try {
        const inserted = store.logReadings({
          values,
          measured_at,
          note,
          source: 'mcp',
        });
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  logged_count: inserted.length,
                  readings: inserted,
                },
                null,
                2
              ),
            },
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to log parameters: ${err.message}` }],
        };
      }
    }
  );

  server.tool(
    'get_parameter_history',
    'Pull historical readings and statistics (min, max, avg, % in target range) for one or all tracked reef parameters.',
    {
      parameter: z
        .string()
        .optional()
        .describe('Parameter key or name (e.g. "alkalinity", "nitrate"). Omit for all tracked parameters.'),
      days: z
        .number()
        .int()
        .positive()
        .optional()
        .describe('Number of past days to return (e.g. 7, 30, 90).'),
      start_date: z
        .string()
        .optional()
        .describe('Optional ISO-8601 start date filter.'),
      end_date: z
        .string()
        .optional()
        .describe('Optional ISO-8601 end date filter.'),
      limit: z
        .number()
        .int()
        .positive()
        .max(2000)
        .optional()
        .describe('Max readings per parameter (default 200).'),
    },
    async ({ parameter, days, start_date, end_date, limit }) => {
      try {
        const history = store.getHistory({
          parameter,
          days,
          start: start_date,
          end: end_date,
          limit: limit ?? 200,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(history, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to fetch history: ${err.message}` }],
        };
      }
    }
  );

  server.tool(
    'configure_parameter',
    'Update target range, tracking status, or unit for a reef parameter, or create a new custom parameter.',
    {
      parameter: z
        .string()
        .describe('Parameter key or name (e.g. "alkalinity", or new name if create=true).'),
      create: z
        .boolean()
        .optional()
        .describe('Set true to create a new custom parameter if it does not exist.'),
      name: z.string().optional().describe('Display name'),
      unit: z.string().optional().describe('Measurement unit (e.g. dKH, ppm, SG, °F)'),
      target_min: z.number().nullable().optional().describe('Lower bound of target range'),
      target_max: z.number().nullable().optional().describe('Upper bound of target range'),
      tracked: z.boolean().optional().describe('Whether to actively track and show on dashboard'),
      decimals: z.number().int().min(0).max(4).optional().describe('Display decimal places'),
    },
    async ({ parameter, create, name, unit, target_min, target_max, tracked, decimals }) => {
      try {
        const existing = store.getParameter(parameter);
        if (!existing) {
          if (!create) {
            return {
              isError: true,
              content: [
                {
                  type: 'text',
                  text: `Parameter "${parameter}" not found. Pass create=true to add a custom parameter.`,
                },
              ],
            };
          }
          const created = store.createParameter({
            key: parameter,
            name: name || parameter,
            unit: unit || '',
            target_min: target_min ?? null,
            target_max: target_max ?? null,
            tracked: tracked ?? true,
            decimals: decimals ?? 2,
          });
          return {
            content: [{ type: 'text', text: JSON.stringify({ created }, null, 2) }],
          };
        }

        const nextMin = target_min !== undefined ? target_min : existing.target_min;
        const nextMax = target_max !== undefined ? target_max : existing.target_max;
        if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
          return {
            isError: true,
            content: [{ type: 'text', text: 'target_min cannot exceed target_max' }],
          };
        }

        const updated = store.updateParameter(existing.id, {
          name,
          unit,
          target_min,
          target_max,
          tracked,
          decimals,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify({ updated }, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to configure parameter: ${err.message}` }],
        };
      }
    }
  );

  server.tool(
    'update_reading',
    'Update an existing parameter reading value, timestamp, or note by reading ID.',
    {
      reading_id: z.number().int().describe('ID of the reading to update'),
      value: z.number().optional().describe('New numeric value'),
      measured_at: z.string().optional().describe('New ISO-8601 timestamp'),
      note: z.string().nullable().optional().describe('Updated note (or null to clear)'),
    },
    async ({ reading_id, value, measured_at, note }) => {
      try {
        const updated = store.updateReading(reading_id, { value, measured_at, note });
        if (!updated) {
          return {
            isError: true,
            content: [{ type: 'text', text: `Reading ${reading_id} not found` }],
          };
        }
        return {
          content: [{ type: 'text', text: JSON.stringify({ updated }, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to update reading: ${err.message}` }],
        };
      }
    }
  );

  server.tool(
    'delete_reading',
    'Delete an erroneous reading by ID.',
    {
      reading_id: z.number().int().describe('ID of the reading to delete'),
    },
    async ({ reading_id }) => {
      const deleted = store.deleteReading(reading_id);
      if (!deleted) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Reading ${reading_id} not found` }],
        };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify({ deleted: true, reading_id }) }],
      };
    }
  );

  server.tool(
    'list_maintenance_tasks',
    'List scheduled maintenance tasks with due dates, intervals, and overdue/due_soon status.',
    {
      active_only: z.boolean().optional().describe('Only show active tasks (default true)'),
    },
    async ({ active_only }) => {
      const tasks = store.listMaintenanceTasks({ activeOnly: active_only ?? true });
      const recent_logs = store.listMaintenanceLogs({ limit: 15 });
      return {
        content: [{ type: 'text', text: JSON.stringify({ tasks, recent_logs }, null, 2) }],
      };
    }
  );

  server.tool(
    'complete_maintenance_task',
    'Record a completed maintenance event (by task_id or custom title) and advance recurring due date.',
    {
      task_id: z.number().int().optional().describe('Existing maintenance task ID'),
      title: z.string().optional().describe('Title if logging an ad-hoc maintenance event without task_id'),
      completed_at: z.string().optional().describe('Optional ISO-8601 timestamp (defaults to now)'),
      details: z.string().optional().describe('Optional concise details e.g. "15% (15 gal)"'),
      notes: z.string().optional().describe('Optional notes'),
    },
    async ({ task_id, title, completed_at, details, notes }) => {
      try {
        const result = store.completeMaintenanceTask(task_id || null, {
          title,
          completed_at,
          details,
          notes,
          source: 'mcp',
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `Failed to log maintenance: ${err.message}` }],
        };
      }
    }
  );

  server.tool(
    'list_dosing_channels',
    'List automated doser channels, current daily amounts, and recent doser setting changes.',
    {
      active_only: z.boolean().optional().describe('Only active channels'),
    },
    async ({ active_only }) => {
      const channels = store.listDosingChannels({ activeOnly: Boolean(active_only) });
      const recent_changes = store.listDosingLogs({ limit: 20 });
      return {
        content: [{ type: 'text', text: JSON.stringify({ channels, recent_changes }, null, 2) }],
      };
    }
  );

  server.tool(
    'set_dosing_channel',
    'Create an automated doser channel or update its daily_amount setting (automatically records a dosing change log when the setting changes).',
    {
      channel_id: z.number().int().optional().describe('Existing channel ID to update; omit to create new channel'),
      name: z.string().optional().describe('Channel name (e.g. "Alkalinity Doser")'),
      supplement: z.string().optional().describe('Supplement name (e.g. "BRS Soda Ash")'),
      parameter_key: z.string().nullable().optional().describe('Linked parameter key (e.g. "alkalinity", "calcium", "nitrate", "magnesium")'),
      product_id: z.union([z.number().int(), z.string()]).nullable().optional().describe('Catalog product ID or key (e.g. "esv_b_ionic_alk")'),
      daily_amount: z.number().min(0).describe('Automated daily dosing amount'),
      unit: z.string().optional().describe('Unit (default "mL/day")'),
      schedule_note: z.string().nullable().optional().describe('Schedule details e.g. "24 hourly doses"'),
      changed_at: z.string().optional().describe('Optional ISO-8601 effective timestamp'),
      note: z.string().optional().describe('Reason for change'),
    },
    async ({
      channel_id,
      name,
      supplement,
      parameter_key,
      product_id,
      daily_amount,
      unit,
      schedule_note,
      changed_at,
      note,
    }) => {
      try {
        if (channel_id) {
          const result = store.updateDosingChannel(
            channel_id,
            {
              name,
              supplement,
              parameter_key,
              product_id,
              daily_amount,
              unit,
              schedule_note,
              changed_at,
              note,
            },
            { source: 'mcp' }
          );
          if (!result) {
            return { isError: true, content: [{ type: 'text', text: `Dosing channel ${channel_id} not found` }] };
          }
          return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
        }
        if (!name) {
          return { isError: true, content: [{ type: 'text', text: 'name is required when creating a dosing channel' }] };
        }
        const channel = store.createDosingChannel(
          {
            name,
            supplement,
            parameter_key,
            product_id,
            daily_amount,
            unit,
            schedule_note,
            changed_at,
            note,
          },
          { source: 'mcp' }
        );
        return { content: [{ type: 'text', text: JSON.stringify({ channel }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: `Failed to set doser channel: ${err.message}` }] };
      }
    }
  );

  server.tool(
    'set_tank_volume',
    'Set total system water volume (in gal or L) directly or from display, sump with fill %, and rock/sand displacement % for dosing math.',
    {
      volume_unit: z.enum(['gal', 'L']).optional().describe('Unit ("gal" or "L")'),
      volume_mode: z.enum(['total', 'breakdown']).optional().describe('"total" for direct net volume, or "breakdown" to compute from display + sump - displacement'),
      volume_total: z.number().min(0).optional().describe('Direct total net water volume (when volume_mode="total")'),
      volume_display: z.number().min(0).optional().describe('Display tank gross volume (when volume_mode="breakdown")'),
      volume_sump: z.number().min(0).optional().describe('Sump gross volume (when volume_mode="breakdown")'),
      volume_sump_fill_percent: z.number().min(0).max(100).optional().describe('Sump fill percentage (0-100)'),
      volume_displacement_percent: z.number().min(0).max(90).optional().describe('Rock/sand displacement deduction percentage (0-90)'),
    },
    async (args) => {
      const updates = {};
      for (const [k, v] of Object.entries(args)) {
        if (v !== undefined) updates[k] = String(v);
      }
      store.updateSettings(updates);
      const system_volume = store.getSystemVolume();
      if (system_volume.net_volume > 0) {
        store.updateSettings({ tank_volume: `${system_volume.net_volume} ${system_volume.unit}` });
      }
      return {
        content: [{ type: 'text', text: JSON.stringify({ system_volume }, null, 2) }],
      };
    }
  );

  server.tool(
    'list_dosing_products',
    'List dosing supplement catalog entries with parameter, potency per mL per gal, and label maximum dose.',
    {
      parameter: z.string().optional().describe('Optional parameter key filter (e.g. "alkalinity", "calcium", "nitrate")'),
    },
    async ({ parameter }) => {
      const products = store.listDosingProducts({ parameter });
      return { content: [{ type: 'text', text: JSON.stringify({ products }, null, 2) }] };
    }
  );

  server.tool(
    'get_dosing_recommendations',
    'Calculate drift-based dosing recommendations (with test-kit uncertainty range, label max, and above-target safety guards) for active doser channels.',
    {
      recover_to_target: z.boolean().optional().describe('If true, adds correction over recovery_days to reach target range midpoint'),
      recovery_days: z.number().int().min(1).max(60).optional().describe('Days over which to recover to target midpoint (default 7)'),
    },
    async ({ recover_to_target, recovery_days }) => {
      const result = store.getDosingRecommendations({
        recoverToTarget: Boolean(recover_to_target),
        recoveryDays: recovery_days ?? 7,
      });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }
  );

  server.tool(
    'list_livestock',
    'List corals, fish, and invertebrates tracked in the tank.',
    {
      category: z.enum(['coral', 'fish', 'invert', 'anemone', 'macroalgae', 'other']).optional(),
      status: z.enum(['active', 'quarantine', 'passed', 'rehomed']).optional(),
    },
    async ({ category, status }) => {
      const livestock = store.listLivestock({ category, status });
      return { content: [{ type: 'text', text: JSON.stringify({ livestock }, null, 2) }] };
    }
  );

  server.tool(
    'add_livestock',
    'Add a new fish, coral, or invertebrate to the tank inventory.',
    {
      name: z.string().trim().min(1).max(120).describe('Common name (e.g. "Green Hammer Coral", "Ocellaris Clownfish")'),
      species: z.string().optional().describe('Optional species / morph'),
      category: z.enum(['coral', 'fish', 'invert', 'anemone', 'macroalgae', 'other']).optional(),
      quantity: z.number().int().min(1).optional(),
      acquired_at: z.string().optional().describe('ISO-8601 date added (defaults to now)'),
      source_vendor: z.string().optional(),
      placement: z.string().optional(),
      status: z.enum(['active', 'quarantine', 'passed', 'rehomed']).optional(),
      notes: z.string().optional(),
    },
    async (args) => {
      try {
        const item = store.createLivestock(args);
        return { content: [{ type: 'text', text: JSON.stringify({ item }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: `Failed to add livestock: ${err.message}` }] };
      }
    }
  );

  server.tool(
    'update_livestock',
    'Update an existing livestock item (name, species/description, category, quantity, placement, vendor, status, or notes).',
    {
      livestock_id: z.number().int().describe('ID of the livestock item to update'),
      name: z.string().trim().min(1).max(120).optional().describe('Updated common name'),
      species: z.string().nullable().optional().describe('Updated species / morph (or null to clear)'),
      category: z.enum(['coral', 'fish', 'invert', 'anemone', 'macroalgae', 'other']).optional(),
      quantity: z.number().int().min(1).optional(),
      acquired_at: z.string().optional().describe('Updated ISO-8601 acquisition date'),
      source_vendor: z.string().nullable().optional(),
      placement: z.string().nullable().optional(),
      status: z.enum(['active', 'quarantine', 'passed', 'rehomed']).optional(),
      notes: z.string().nullable().optional().describe('Updated general description / notes'),
    },
    async ({ livestock_id, ...patch }) => {
      try {
        const item = store.updateLivestock(livestock_id, patch);
        if (!item) {
          return { isError: true, content: [{ type: 'text', text: `Livestock item ${livestock_id} not found` }] };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ item }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: `Failed to update livestock: ${err.message}` }] };
      }
    }
  );

  server.tool(
    'list_livestock_notes',
    'List dated progression notes for a specific livestock item.',
    {
      livestock_id: z.number().int().describe('Livestock item ID'),
      order: z.enum(['asc', 'desc']).optional().describe('Chronological order (default "desc")'),
    },
    async ({ livestock_id, order }) => {
      const item = store.getLivestock(livestock_id);
      if (!item) {
        return { isError: true, content: [{ type: 'text', text: `Livestock item ${livestock_id} not found` }] };
      }
      const notes = store.listLivestockNotes(livestock_id, { order: order || 'desc' });
      return { content: [{ type: 'text', text: JSON.stringify({ livestock: item, notes }, null, 2) }] };
    }
  );

  server.tool(
    'add_livestock_note',
    'Add a dated progression note to a livestock item to track observations, placement moves, growth, or treatments over time.',
    {
      livestock_id: z.number().int().describe('Livestock item ID'),
      note: z.string().trim().min(1).max(2000).describe('Observation or progression note'),
      noted_at: z.string().optional().describe('Optional ISO-8601 date/time (defaults to now)'),
    },
    async ({ livestock_id, note, noted_at }) => {
      try {
        const created = store.addLivestockNote(livestock_id, { note, noted_at, source: 'mcp' });
        return { content: [{ type: 'text', text: JSON.stringify({ note: created }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: `Failed to add livestock note: ${err.message}` }] };
      }
    }
  );

  server.tool(
    'delete_livestock_note',
    'Delete a dated livestock note by note ID.',
    {
      note_id: z.number().int().describe('ID of the livestock note to delete'),
    },
    async ({ note_id }) => {
      const deleted = store.deleteLivestockNote(note_id);
      if (!deleted) {
        return { isError: true, content: [{ type: 'text', text: `Livestock note ${note_id} not found` }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify({ deleted: true, note_id }) }] };
    }
  );

  server.tool(
    'list_photos',
    'List full tank shots (scope="tank") or livestock progression photos (scope="livestock") with dates, titles, notes, and image URLs.',
    {
      scope: z.enum(['tank', 'livestock']).optional().describe('Filter by "tank" (full tank shots) or "livestock" (specimen progression)'),
      livestock_id: z.number().int().optional().describe('Filter photos for a specific livestock item ID'),
      order: z.enum(['asc', 'desc']).optional().describe('Chronological order ("asc" oldest-first, "desc" newest-first, default "desc")'),
      limit: z.number().int().positive().max(500).optional().describe('Max photos to return (default 100)'),
    },
    async ({ scope, livestock_id, order, limit }) => {
      const photos = store.listPhotos({
        scope,
        livestock_id,
        order: order || 'desc',
        limit: limit ?? 100,
      });
      return { content: [{ type: 'text', text: JSON.stringify({ photos }, null, 2) }] };
    }
  );

  server.tool(
    'update_photo',
    'Update the date, title, or progression notes of an existing tank or livestock photo.',
    {
      photo_id: z.number().int().describe('Photo ID to update'),
      taken_at: z.string().optional().describe('Updated ISO-8601 date/time the photo was taken'),
      title: z.string().nullable().optional().describe('Short label or milestone title (or null to clear)'),
      notes: z.string().nullable().optional().describe('Progression notes (or null to clear)'),
    },
    async ({ photo_id, taken_at, title, notes }) => {
      try {
        const photo = store.updatePhoto(photo_id, { taken_at, title, notes });
        if (!photo) {
          return { isError: true, content: [{ type: 'text', text: `Photo ${photo_id} not found` }] };
        }
        return { content: [{ type: 'text', text: JSON.stringify({ photo }, null, 2) }] };
      } catch (err) {
        return { isError: true, content: [{ type: 'text', text: `Failed to update photo: ${err.message}` }] };
      }
    }
  );

  server.tool(
    'delete_photo',
    'Delete a tank or livestock photo and its stored image files by photo ID.',
    {
      photo_id: z.number().int().describe('Photo ID to delete'),
    },
    async ({ photo_id }) => {
      const deleted = store.deletePhoto(photo_id);
      if (!deleted) {
        return { isError: true, content: [{ type: 'text', text: `Photo ${photo_id} not found` }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify({ deleted: true, photo_id }) }] };
    }
  );

  return server;
}

export function mountMcpRoutes(app, store, authMiddleware) {
  const sseTransports = new Map();

  // Streamable HTTP MCP transport (stateless mode — resilient across Synology container restarts)
  app.post('/mcp', authMiddleware, async (req, res) => {
    const server = createReefLogMcpServer(store);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: err.message || 'Internal MCP server error' },
          id: null,
        });
      }
    }
  });

  app.get('/mcp', authMiddleware, (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method Not Allowed. Use POST /mcp for Streamable HTTP MCP, or GET /mcp/sse for SSE transport.',
      },
      id: null,
    });
  });

  // Legacy SSE MCP transport for clients that require SSE
  app.get('/mcp/sse', authMiddleware, async (req, res) => {
    const server = createReefLogMcpServer(store);
    const transport = new SSEServerTransport('/mcp/messages', res);
    sseTransports.set(transport.sessionId, { transport, server });

    res.on('close', () => {
      sseTransports.delete(transport.sessionId);
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    await server.connect(transport);
  });

  app.post('/mcp/messages', authMiddleware, async (req, res) => {
    const sessionId = String(req.query.sessionId || '');
    const entry = sseTransports.get(sessionId);
    if (!entry) {
      return res.status(404).json({ error: 'Unknown or expired SSE sessionId' });
    }
    await entry.transport.handlePostMessage(req, res, req.body);
  });
}
