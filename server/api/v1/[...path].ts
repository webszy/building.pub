import { tools, type Tool } from '../../../shared/agent-contract'
import { REVIEW_BODY_MAX } from '../../../shared/submissions'
import { IntakeError } from '../../services/agent/access'
import { agentContext, executeTool } from '../../services/agent/execute'
import { DirectoryError, sendDirectoryError } from '../../utils/directory-error'
import { readLimitedJson } from '../../utils/request-guards'

function route(method: string, path: string) {
  for (const name of Object.keys(tools) as Tool[]) {
    const tool = tools[name]
    if (tool.method !== method) continue
    const match = new RegExp('^/api/v1' + tool.path.replace(/:(\w+)/, '(?<$1>[^/]+)') + '$').exec(path)
    if (match) return { name, params: match.groups ?? {} }
  }
  throw new IntakeError(404, 'NOT_FOUND')
}

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'cache-control', 'private, no-store')
  try {
    const { name, params } = route(event.method, getRequestURL(event).pathname)
    const context = await agentContext(event)
    const write = event.method === 'POST'
    const query: Record<string, unknown> = { ...getQuery(event) }
    if (Object.keys(query).some(key => key in params || write)) throw new IntakeError(400, 'INVALID_QUERY')
    for (const k of ['page', 'pageSize']) {
      if (typeof query[k] === 'string' && /^\d+$/.test(query[k])) query[k] = Number(query[k])
    }
    let raw = query
    if (write) {
      if (getRequestHeader(event, 'origin') || getRequestHeader(event, 'sec-fetch-site')) throw new IntakeError(403, 'NON_BROWSER_ONLY')
      if (getRequestHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') throw new IntakeError(415, 'JSON_REQUIRED')
      const value = await readLimitedJson(event, name === 'subscribe_submission_email' ? 4096 : REVIEW_BODY_MAX)
      if (!value || typeof value !== 'object' || Array.isArray(value) || 'receiptId' in value || 'idempotencyKey' in value) throw new IntakeError(400, 'INVALID_BODY')
      raw = name === 'subscribe_submission_email' ? { ...value } : { ...value, idempotencyKey: getRequestHeader(event, 'idempotency-key') }
    }
    for (const [k, v] of Object.entries(params)) raw[k] = decodeURIComponent(v)
    const result = await executeTool(context, name, raw)
    if ('status' in result && result.status === 'accepted') setResponseStatus(event, 202)
    return { success: true, data: result }
  } catch (error) {
    if (error instanceof IntakeError) {
      setResponseStatus(event, error.status)
      if (error.retryAfter) setResponseHeader(event, 'retry-after', error.retryAfter)
      return { success: false, code: error.message, fields: error.fields, retryAfterSeconds: error.retryAfter }
    }
    if (error instanceof DirectoryError) return sendDirectoryError(event, error.code)
    if (error instanceof URIError) return sendDirectoryError(event, 'INVALID_BODY')
    return sendDirectoryError(event, 'SERVICE_UNAVAILABLE')
  }
})
