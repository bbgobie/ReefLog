import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createDatabase } from './db.js';
import { createReefLogMcpServer } from './mcp.js';

const store = createDatabase();
const server = createReefLogMcpServer(store);
const transport = new StdioServerTransport();

await server.connect(transport);
