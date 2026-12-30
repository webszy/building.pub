import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { setTimeout as wait } from 'node:timers/promises'

// Exercise the installed Codex client without loading user or project MCP servers.
// No model turns, credentials, repository cwd or persistent thread are needed.
export async function codexClient(t, url) {
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/api\/(?:v1|mcp)$/)
  const server = 'building-pub-local'
  const home = mkdtempSync(join(tmpdir(), 'building-pub-local-'))
  writeFileSync(join(home, 'config.toml'), `
[analytics]
enabled = false
[mcp_servers.${server}]
${url.endsWith('/mcp') ? `url = ${JSON.stringify(url)}` : `command = ${JSON.stringify(process.execPath)}
args = [${JSON.stringify(resolve('scripts/mcp/server.mjs'))}]
env = { BUILDING_PUB_API_BASE_URL = ${JSON.stringify(url)} }`}
`)
  const child = spawn('codex', ['app-server', '--listen', 'stdio://'], {
    cwd: home, env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: home }, stdio: ['pipe', 'pipe', 'ignore'],
  })
  const pending = new Map()
  const fail = (error) => {
    for (const finish of pending.values()) finish(error)
  }
  child.on('error', fail)
  child.stdin.on('error', fail)
  const closed = new Promise(resolve => child.once('close', (code) => {
    fail(new Error('Codex closed with code ' + code))
    resolve()
  }))
  t.after(async () => {
    child.stdin.end()
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000)
    await closed
    clearTimeout(timer)
    rmSync(home, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 })
  })
  createInterface({ input: child.stdout }).on('line', (line) => {
    const reply = JSON.parse(line)
    if (!reply.method) pending.get(reply.id)?.(reply.error, reply.result)
  })
  let counter = 0
  const send = data => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n')
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = ++counter
    const timer = setTimeout(() => finish(new Error(method + ' timeout')), 32000)
    function finish(error, result) {
      clearTimeout(timer)
      pending.delete(id)
      if (error) reject(new Error(method + ' ' + (error.code ?? error.message)))
      else resolve(result)
    }
    pending.set(id, finish)
    send({ id, method, params })
  })
  const info = await rpc('initialize', {
    clientInfo: { name: 'building-pub-validation', version: '0.5.0' }, capabilities: { experimentalApi: true },
  })
  send({ method: 'initialized' })
  const { thread } = await rpc('thread/start', { ephemeral: true, cwd: home, sandbox: 'read-only', approvalPolicy: 'never' })
  const threadId = thread.id
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data } = await rpc('mcpServerStatus/list', { threadId, serverName: server })
    const target = data.find(s => s.name === server)
    if (target?.runtimeStatus === 'connected') {
      t.diagnostic(info.userAgent.split(' ')[0] + ' connected ' + server)
      return {
        listTools: () => ({ tools: Object.values(target.tools) }),
        callTool: ({ name, arguments: args }) => rpc('mcpServer/tool/call', { threadId, server, tool: name, arguments: args }),
      }
    }
    if (target?.runtimeStatus === 'failed') break
    await wait(500)
  }
  throw new Error('Codex did not connect to ' + server)
}
