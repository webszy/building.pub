import { spawnSync } from 'node:child_process'

const clerkUserId = process.argv[2]
const remote = process.argv.includes('--remote')

if (!clerkUserId || clerkUserId === '--remote' || process.argv.includes('--help')) {
  console.error('Usage: pnpm admin:set-role <clerkUserId> [--remote]')
  console.error('Sets users.role to admin for one Clerk user id. Defaults to the local D1 database.')
  process.exit(1)
}

if (!/^user_[A-Za-z0-9]+$/.test(clerkUserId) || clerkUserId.length > 200) {
  console.error('Clerk user id must look like user_abc123 and contain no quotes.')
  process.exit(1)
}

const target = remote ? '--remote' : '--local'
if (remote) {
  console.error('Writing role=admin to the remote D1 database.')
}

function execute(sql) {
  const result = spawnSync('pnpm', ['exec', 'wrangler', 'd1', 'execute', 'DB', target, '--command', sql], {
    stdio: 'inherit',
  })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

execute(`UPDATE users SET role = 'admin', updated_at = unixepoch() WHERE clerk_user_id = '${clerkUserId}'`)
execute(`SELECT clerk_user_id, role FROM users WHERE clerk_user_id = '${clerkUserId}'`)
