import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createTestDatabase } from './test-database.ts'
import { purgeClosedReviews } from '../server/services/review-retention.ts'
import { accept, deliver, limits } from '../server/services/agent/intake.ts'
import { activeClaim, getPublishedProjectBySlug } from '../server/services/projects.ts'
import { followReceipt } from '../server/services/web-progress.ts'
import { submitWeb } from '../server/services/web-submissions.ts'

const month = 30 * 86400
const start = 1800000000

function setup(t) {
  const { database: db, sqlite, binding, close } = createTestDatabase()
  t.after(close)
  let now = start
  sqlite.function('unixepoch', () => now)
  sqlite.exec(`insert into users(id,clerk_user_id,role,created_at,updated_at,last_seen_at)
    values ('a','one','user',1,1,1), ('r','two','admin',1,1,1);
    insert into projects(id,slug,name,website_url,normalized_url,category,stage,published_at,created_at,updated_at)
    values ('p','project','Project','https://work.example','https://work.example/','Design','Building',1,1,1);
    insert into builders(id,name,type,slug,published_at,created_at) values ('b','Author','Person','author',1,1);
    insert into project_builders(project_id,builder_id,verified_at,verified_by,credit_id,public_source,public_name,evidence)
    values ('p','b',unixepoch(),'r','byline','https://public.example','Author','private evidence')`)
  const row = query => ({ ...sqlite.prepare(query).get() })
  return { db, sqlite, binding, row, advance: seconds => { now += seconds }, purge: () => purgeClosedReviews(db) }
}

test('joint web receipts keep their own closure time, withdrawal status, lookup and retry identity', async t => {
  const { db, sqlite, row, purge, advance } = setup(t)
  const codes = [crypto.randomUUID().replaceAll('-', '').repeat(2), crypto.randomUUID().replaceAll('-', '').repeat(2)]
  const input = {
    codes, batchId: crypto.randomUUID(), relationship: 'creator', adultTermsAccepted: true, contact: 'private@example.org',
    project: { name: 'New', category: 'Design', stage: 'Building', projectUrl: 'https://new.example' },
    author: { profile: { name: 'Team', type: 'Team', headline: 'Team', slug: 'team' },
      sourceUrl: 'https://team.example', evidenceUrl: 'https://team.example/work', evidence: 'Proof' },
  }
  const { receipts } = await submitWeb(db, null, input, 'test')
  const read = (i, action = 'read') => followReceipt(db, null, { id: receipts[i].id, code: codes[i], action, revision: 0 })
  sqlite.exec(`update submissions set follow_up='{"feedback":"question","reply":"private"}', submitted_at=1;
    update builder_submissions set follow_up='{"feedback":"another"}', submitted_at=1`)
  assert.equal((await read(0, 'withdraw')).status, 'withdrawn')
  assert.equal(row('select reviewed_at from submissions').reviewed_at, start)
  advance(month - 1)
  await purge()
  assert.match(row('select follow_up from submissions').follow_up, /private/)
  advance(1)
  await purge()
  assert.deepEqual(row('select follow_up,review_note from submissions'), { follow_up: '{"withdrawn":true}', review_note: null })
  assert.equal(row("select contact from web_receipts where kind='project'").contact, null)
  assert.equal((await read(0)).status, 'withdrawn')
  assert.equal((await read(1)).feedback, 'another')
  assert.equal(row("select contact from web_receipts where kind='builder'").contact, input.contact)
  assert.equal((await read(1, 'withdraw')).status, 'withdrawn')
  advance(month)
  await purge()
  assert.equal((await read(1)).status, 'withdrawn')
  assert.deepEqual(row('select evidence, source_url, follow_up from builder_submissions'),
    { evidence: null, source_url: '', follow_up: '{"withdrawn":true}' })
  assert.equal(row('select count(contact) n from web_receipts').n, 0)
  assert.equal((await submitWeb(db, null, input, 'test')).replay, true)
  const before = row('select total_changes()')
  await purge()
  assert.deepEqual(row('select total_changes()'), before)
})

test('approval clears private evidence without changing consent, management rights or public sources', async t => {
  const { db, sqlite, row, advance, purge } = setup(t)
  sqlite.exec(`insert into claim_requests(id,user_id,builder_id,status,reviewed,identity_verified_by,profile_consented_at,
    evidence,source_url,feedback,note) values ('claim','a','b','approved',unixepoch(),'r',1,'proof','link','reply','internal');
    insert into submissions(id,status,project_id,url,normalized_url,reviewed_at,submitted_at,evidence,review_note,source_url,follow_up)
    values ('alias','approved','p','https://alias.example','https://alias.example/',unixepoch(),1,'proof','note','link','{"feedback":"reply"}')`)
  const before = await getPublishedProjectBySlug(db, 'project')
  advance(month)
  await purge()
  assert.deepEqual(row('select evidence,source_url,feedback,note,identity_verified_by,profile_consented_at from claim_requests'),
    { evidence: null, source_url: null, feedback: null, note: null, identity_verified_by: 'r', profile_consented_at: 1 })
  assert.equal((await activeClaim(db, 'builder', 'b', 'a').get()).id, 'claim')
  assert.deepEqual(row('select evidence,review_note,source_url,follow_up,url from submissions'),
    { evidence: null, review_note: null, source_url: null, follow_up: null, url: 'https://alias.example' })
  assert.deepEqual(row('select evidence, public_source, verified_by from project_builders'),
    { evidence: null, public_source: 'https://public.example', verified_by: 'r' })
  assert.deepEqual(await getPublishedProjectBySlug(db, 'project'), before)
  assert.deepEqual(sqlite.prepare('pragma foreign_key_check').all(), [])
})

test('open credit removal, claim and privacy reviews hold related records only, then release them', async t => {
  const { sqlite, row, advance, purge } = setup(t)
  sqlite.exec(`insert into claim_requests(id,user_id,project_id,builder_id,status,reviewed,evidence)
    values ('old','a','p',null,'rejected',1,'proof'), ('person','a',null,'b','rejected',1,'proof');
    insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,created_at,relationship,contact,target_type,target_id,decision,reason,source_url,feedback)
    values ('remove','removal','batch',0,'hash','a',1,'creator','mail','credit','byline','pending','reason','link','reply');
    insert into submissions(id,url,normalized_url,status,submitted_at,reviewed_at,evidence)
    values ('other','https://other.example','https://other.example/','rejected',1,1,'proof')`)
  advance(month)
  await purge()
  assert.equal(row('select count(evidence) n from claim_requests').n, 2)
  assert.equal(row('select evidence from submissions').evidence, null)
  assert.equal(row('select contact from web_receipts').contact, 'mail')
  sqlite.exec(`update web_receipts set decision='rejected',decided_at=unixepoch();
    insert into builder_privacy_reviews(id,builder_id,created) values ('privacy','b',1);
    insert into claim_requests(id,user_id,project_id,status,reviewed,evidence) values ('open','a','p','needs_info',1,'new')`)
  advance(month)
  await purge()
  assert.equal(row('select reason from web_receipts').reason, 'reason')
  assert.equal(row('select count(evidence) n from claim_requests').n, 3)
  assert.ok(row('select evidence from project_builders').evidence)
  sqlite.exec(`update builder_privacy_reviews set reviewed=unixepoch();
    update claim_requests set status='rejected',reviewed=unixepoch() where id='open'`)
  await purge()
  assert.equal(row('select count(evidence) n from claim_requests').n, 1)
  assert.equal(row('select evidence from project_builders').evidence, null)
  assert.deepEqual(row('select reason,source_url,contact,feedback,decision from web_receipts'),
    { reason: null, source_url: null, contact: null, feedback: null, decision: 'rejected' })
})

test('revocation starts a new period, missing dates and pending rows never use creation time', async t => {
  const { sqlite, row, advance, purge } = setup(t)
  sqlite.exec(`insert into claim_requests(id,user_id,project_id,builder_id,status,reviewed,revoked,feedback)
    values ('released','a','p',null,'revoked',1,unixepoch(),'reason'), ('unknown','a','p',null,'rejected',null,null,'unknown'),
    ('pending','a',null,'b','pending',1,null,'pending');
    insert into submissions(id,url,normalized_url,status,submitted_at,reviewed_at,evidence)
    values ('old','https://old.example','https://old.example/','rejected',1,null,'proof')`)
  advance(month - 1)
  await purge()
  assert.equal(row('select count(feedback) n from claim_requests').n, 3)
  advance(1)
  await purge()
  assert.equal(row('select count(feedback) n from claim_requests').n, 2)
  assert.equal(row("select feedback from claim_requests where id='released'").feedback, null)
  assert.equal(row('select evidence from submissions').evidence, 'proof')
})

test('new and historical MCP deliveries retain exact replay checks without a second copy of evidence', async t => {
  const { db, sqlite, row, purge } = setup(t)
  const request = { batchId: 'test-batch', name: 'New', projectUrl: 'https://new.example', sourceUrl: 'https://new.example/source',
    confirmed: true, adultTermsAccepted: true, category: 'Design', stage: 'Building', idempotencyKey: 'new-work',
    builder: { name: 'New Team', slug: 'team', type: 'Team', sourceUrl: 'https://team.example' },
    evidenceUrl: 'https://team.example/source', evidence: 'Private proof' }
  let body
  const send = fields => accept(db, { send: async msg => { body = msg } }, 'ip', 'project', fields, limits({}), 'https://local.example')
  const accepted = await send(request)
  const original = row('select payload from agent_jobs').payload
  await purge()
  assert.equal(row('select payload from agent_jobs').payload, original)
  await deliver(db, { body, attempts: 1, ack() {}, retry: () => assert.fail() })
  const compact = row('select payload from agent_jobs').payload
  assert.deepEqual(Object.keys(JSON.parse(compact)), ['requestDigest'])
  assert.deepEqual(await send(request), accepted)
  sqlite.prepare('update agent_jobs set payload=?').run(original)
  sqlite.exec("update builder_submissions set status='rejected',reviewed_at=1")
  await purge()
  assert.equal(row('select payload from agent_jobs').payload, compact)
  assert.deepEqual(await send(request), accepted)
  await assert.rejects(send({ ...request, evidence: 'different' }), /IDEMPOTENCY_CONFLICT/)
  assert.equal(row('select status from submissions').status, 'pending')
})

test('scheduled cleanup rolls back on failure, keeps errors private and drains batches on retry', async t => {
  const { sqlite, row, binding } = setup(t)
  sqlite.exec(`insert into submissions(id,url,normalized_url,status,submitted_at,reviewed_at,evidence)
    values ('failed','https://failed.example','https://failed.example/','rejected',1,1,'proof');
    create trigger fail_cleanup before update of contact on web_receipts
      begin select raise(abort, 'sensitive failure'); end;
    insert into agent_jobs(id,operation,idem_key,payload,state,created) values ('stale','project','key','{}','queued',1)`)
  sqlite.exec(`with recursive n(i) as (values(1) union all select i+1 from n where i<65)
    insert into web_receipts(id,kind,batch_id,position,fingerprint,owner,created_at,relationship,contact,target_type,target_id,decision,decided_at)
    select i,'update','batch',i,'hash','a',1,'creator','mail','project','p','withdrawn',1 from n`)
  globalThis.defineNitroPlugin = plugin => plugin
  t.after(() => { delete globalThis.defineNitroPlugin })
  const { default: plugin } = await import('../server/plugins/agent-queue.ts')
  const hooks = {}
  plugin({ hooks: { hook(name, handler) { hooks[name] = handler } } })
  const run = () => hooks['cloudflare:scheduled']({ env: { DB: binding } })
  const errors = t.mock.method(console, 'error', () => {})
  await run()
  assert.deepEqual(errors.mock.calls.map(call => call.arguments), [['[review-retention] cleanup pending']])
  assert.equal(row('select evidence from submissions').evidence, 'proof')
  assert.equal(row('select state from agent_jobs').state, 'failed')
  sqlite.exec('drop trigger fail_cleanup')
  await run()
  assert.equal(row('select evidence from submissions').evidence, null)
  assert.equal(row('select count(contact) n from web_receipts').n, 1)
  await run()
  assert.equal(row('select count(contact) n from web_receipts').n, 0)
})
