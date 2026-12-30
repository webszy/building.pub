import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { tools, invalidFields, agentInfo, mcpTools } from '../../shared/agent-contract.ts'

function endpoint() {
  const config = z.url().safeParse(process.env.BUILDING_PUB_API_BASE_URL)
  if (!config.success) return
  const url = new URL(config.data)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/api/v1') return
  if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return url.href
}

const base = endpoint()
const server = new Server(agentInfo, { capabilities: { tools: {} } })
server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: mcpTools,
}))

function result(payload) {
  const data = payload.data
  const failure = payload.success !== true
  const summary = failure ? [payload.code || 'REQUEST_FAILED', ...(payload.fields ?? []), payload.retryAfterSeconds ? 'retry in ' + payload.retryAfterSeconds + 's' : ''].join(' ')
    : data?.url && data.status ? [data.message, data.url, data.builderUrl].filter(Boolean).join('\n')
      : data?.items ? data.items.length + ' ' + data.match + ' matches' : data?.message || data?.name || 'Submission schema ' + data?.schemaVersion
  return { isError: failure, structuredContent: payload, content: [{ type: 'text', text: summary }, { type: 'text', text: JSON.stringify(payload) }] }
}

server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  if (!Object.hasOwn(tools, params.name)) throw new McpError(ErrorCode.InvalidParams, 'Unknown tool')
  const tool = tools[params.name]
  const args = { ...params.arguments }
  const fields = invalidFields(params.name, args)
  if (fields.length) return result({ success: false, code: 'INVALID_FIELDS', fields })
  const write = tool.method === 'POST'
  const keyed = 'idempotencyKey' in tool.inputSchema.properties
  const headers = {}
  if (base === 'https://building-pub-staging.cycceme.workers.dev/api/v1' && process.env.BUILDING_PUB_STAGING_KEY) {
    headers['X-Building-Staging'] = process.env.BUILDING_PUB_STAGING_KEY
  }
  const path = tool.path.replace(/:(\w+)/, (_, key) => {
    const value = args[key]
    delete args[key]
    return encodeURIComponent(value)
  })
  const url = new URL(base + path)
  if (write) {
    headers['Content-Type'] = 'application/json'
    if (keyed) {
      headers['Idempotency-Key'] = args.idempotencyKey
      delete args.idempotencyKey
    }
  } else {
    for (const [key, value] of Object.entries(args)) url.searchParams.set(key, value)
  }
  try {
    const response = await fetch(url, {
      method: tool.method, headers, body: write ? JSON.stringify(args) : undefined,
      redirect: 'error', signal: AbortSignal.timeout(15000),
    })
    const payload = await response.json()
    if (response.status === 429 && payload.success === false && !payload.retryAfterSeconds) {
      const header = response.headers.get('retry-after') ?? ''
      const delay = /^\d+$/.test(header) ? Number(header) : 0
      if (Number.isSafeInteger(delay) && delay > 0) payload.retryAfterSeconds = delay
    }
    if (!response.ok && payload.success !== false) return result({ success: false, code: 'HTTP_' + response.status })
    // Forward only the public acknowledgement. Never echo contact fields or request bodies.
    if (write) {
      if (payload.success !== true) {
        const { code, fields, retryAfterSeconds } = payload
        return result({ success: false, code, fields, retryAfterSeconds })
      }
      const { message, status, url, builderUrl } = payload.data
      return result({ success: true, data: keyed ? { message, status, url, ...(builderUrl ? { builderUrl } : {}) } : { message } })
    }
    return result(payload)
  } catch {
    return result({ success: false, code: keyed ? 'API_UNAVAILABLE_RETRY_SAME_KEY' : 'API_UNAVAILABLE' })
  }
})

if (!base) {
  console.error('Expected trusted BUILDING_PUB_API_BASE_URL ending in /api/v1.')
  process.exitCode = 1
} else {
  await server.connect(new StdioServerTransport())
}
