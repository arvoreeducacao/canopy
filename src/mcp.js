import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { sessionFromHeaders } from './core.js'
import { tools } from './tools.js'

// MCP server over streamable HTTP (stateless): each request gets a fresh
// server wired to the shared controller. Connect from Claude Code with:
//   claude mcp add --transport http canopy http://127.0.0.1:4664/mcp

const COCKPIT = 'http://127.0.0.1:4664/'

function zodOf(property) {
  const base = property.enum ? z.enum(property.enum) : { string: z.string(), number: z.number(), boolean: z.boolean() }[property.type]
  return property.description ? base.describe(property.description) : base
}

function zodShape({ properties, required }) {
  const shape = {}
  for (const [key, property] of Object.entries(properties)) {
    shape[key] = required.includes(key) ? zodOf(property) : zodOf(property).optional()
  }
  return shape
}

function buildServer(controller, defaultSession) {
  const server = new McpServer({ name: 'canopy', version: '0.1.0' })
  const context = { defaultSession, cockpit: COCKPIT }
  for (const tool of tools) {
    server.registerTool(tool.name, {
      description: tool.description,
      inputSchema: zodShape(tool.inputSchema)
    }, args => tool.run(controller, args, context))
  }
  return server
}

export function mcpHandler(controller) {
  return async (req, res) => {
    const server = buildServer(controller, sessionFromHeaders(req.headers) || undefined)
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
    res.on('close', () => {
      transport.close()
      server.close()
    })
    await server.connect(transport)
    await transport.handleRequest(req, res)
  }
}
