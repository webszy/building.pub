import { agentInfo, mcpTools, tools, trustRule, type Tool } from '../../shared/agent-contract'
import { REVIEW_BODY_MAX } from '../../shared/submissions'
import { IntakeError } from '../services/agent/access'
import { agentContext, executeTool } from '../services/agent/execute'
import { DirectoryError } from '../utils/directory-error'
import { readLimitedJson } from '../utils/request-guards'
import { resolveTrustedAppOrigin } from '../utils/zBilling/application/create-checkout'

const modern = '2026-07-28'
const legacy = ['2025-11-25', '2025-06-18']
const supported = [modern, ...legacy]
const capabilities = { tools: {} }
const metaKey = 'io.modelcontextprotocol/'
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const client = (value: unknown) => object(value) && typeof value.name === 'string' && typeof value.version === 'string'

function toolResult(payload: Record<string, unknown>) {
  return {
    isError: payload.success !== true,
    structuredContent: payload,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  }
}

// Stateless Streamable HTTP with one JSON response per request. No server
// push, cookies, session store, arbitrary upstream URL or management methods.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  const header = (name: string) => getRequestHeader(event, name)
  let id: string | number | null = null
  const error = (status: number, code: number, message: string, data?: unknown) => {
    setResponseStatus(event, status)
    return { jsonrpc: '2.0', id, error: { code, message, data } }
  }
  try {
    const origin = header('origin')
    if ((origin != null && origin !== resolveTrustedAppOrigin(event)) || header('sec-fetch-site') === 'cross-site') {
      return error(403, -32600, 'Forbidden origin')
    }
    if (event.method !== 'POST') {
      setResponseHeader(event, 'allow', 'POST')
      return error(405, -32600, 'POST required')
    }
    if (getRequestURL(event).search) return error(400, -32600, 'Unexpected query')
    if (header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      return error(415, -32600, 'JSON required')
    }
    const accept = header('accept')?.toLowerCase().split(',').map(v => v.split(';')[0]?.trim())
    if (!accept?.includes('application/json') || !accept.includes('text/event-stream')) {
      return error(406, -32600, 'Accept application/json and text/event-stream')
    }
    const context = await agentContext(event)
    const message = await readLimitedJson(event, 20480)
    if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string'
      || ('params' in message && !object(message.params))
      || Object.keys(message).some(k => !['jsonrpc', 'id', 'method', 'params'].includes(k))) {
      return error(400, -32600, 'Invalid request')
    }
    const { method } = message
    const params = object(message.params) ? message.params : {}
    if (typeof message.id === 'string' || (typeof message.id === 'number' && Number.isSafeInteger(message.id))) id = message.id
    else if ('id' in message || !method.startsWith('notifications/')) return error(400, -32600, 'Invalid request ID')
    const version = header('mcp-protocol-version')
    const meta = object(params._meta) ? params._meta : {}
    const declared = meta[metaKey + 'protocolVersion']
    const current = version === modern
    if (version && !supported.includes(version)) {
      return error(400, -32022, 'Unsupported protocol version', { supported, requested: version })
    }
    const mirroredMethod = header('mcp-method')
    const mirroredName = header('mcp-name')
    if ((!version && method !== 'initialize') || ((current || declared !== undefined) && version !== declared)
      || ((current || mirroredMethod !== undefined) && mirroredMethod !== method)
      || ((mirroredName !== undefined || (current && method === 'tools/call')) && mirroredName !== params.name)) {
      return error(400, -32020, 'Header mismatch')
    }
    if (current && (!client(meta[metaKey + 'clientInfo']) || !object(meta[metaKey + 'clientCapabilities']))) {
      return error(400, -32602, 'Missing client metadata')
    }
    const reply = (result: object) => ({ jsonrpc: '2.0', id, result: current ? { resultType: 'complete', ...result } : result })
    if (id === null) {
      setResponseStatus(event, 202)
      return null
    }
    if (method === 'initialize' && !current) {
      const requested = params.protocolVersion
      if (typeof requested !== 'string' || !client(params.clientInfo) || !object(params.capabilities)) {
        return error(400, -32602, 'Invalid initialization parameters')
      }
      return reply({ protocolVersion: legacy.includes(requested) ? requested : legacy[0],
        capabilities, serverInfo: agentInfo, instructions: trustRule })
    }
    if (method === 'server/discover' && current) {
      return reply({ supportedVersions: supported, capabilities, instructions: trustRule, _meta: { [metaKey + 'serverInfo']: agentInfo } })
    }
    if (method === 'ping') return reply({})
    if (method === 'tools/list') {
      if (params.cursor != null) return error(400, -32602, 'Invalid cursor')
      return reply({ tools: mcpTools })
    }
    if (method !== 'tools/call') return error(404, -32601, 'Method not found')
    if (typeof params.name !== 'string' || !Object.hasOwn(tools, params.name)
      || (params.arguments !== undefined && !object(params.arguments))
      || Object.keys(params).some(key => !['name', 'arguments', '_meta'].includes(key))) {
      return error(400, -32602, 'Invalid tool or parameters')
    }
    const name = params.name as Tool
    const args = object(params.arguments) ? params.arguments : {}
    const limit = name === 'subscribe_submission_email' ? 4096 : REVIEW_BODY_MAX
    if (new TextEncoder().encode(JSON.stringify(args)).length > limit) return error(413, -32602, 'Arguments too large')
    try {
      const data = await executeTool(context, name, args)
      return reply(toolResult({ success: true, data }))
    } catch (cause) {
      if (cause instanceof IntakeError && cause.status !== 429) {
        return reply(toolResult({ success: false, code: cause.message, fields: cause.fields, retryAfterSeconds: cause.retryAfter }))
      }
      if (cause instanceof DirectoryError && cause.code !== 'RATE_LIMITED') {
        return reply(toolResult({ success: false, code: cause.code }))
      }
      throw cause
    }
  } catch (cause) {
    if ((cause instanceof DirectoryError && cause.code === 'RATE_LIMITED') || (cause instanceof IntakeError && cause.status === 429)) {
      setResponseHeader(event, 'retry-after', cause instanceof IntakeError ? cause.retryAfter ?? 60 : 60)
      return error(429, -32000, 'Rate limited')
    }
    if (cause instanceof DirectoryError && cause.code === 'PAYLOAD_TOO_LARGE') return error(413, -32600, 'Payload too large')
    if (cause instanceof DirectoryError && cause.code === 'INVALID_BODY') return error(400, -32700, 'Parse error')
    return error(503, -32603, 'Service unavailable')
  }
})
