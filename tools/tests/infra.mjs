import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import worker from '../../infra/telemetry/src/index.ts'

const migrations = new URL('../../infra/catalog/migrations/', import.meta.url)
const telemetry = new URL('../../infra/telemetry/', import.meta.url)

test('the catalog migrates from an empty database', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL(file, migrations), 'utf8'))
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
  db.prepare('SELECT * FROM v_timeline LIMIT 1').all()
})

test('the telemetry service excludes a visitor without deleting raw events', async t => {
  const health = await worker.fetch(new Request('https://example.invalid/api/health'), {})
  assert.equal(health.status, 200)
  assert.equal((await health.json()).service, 'weg-telemetry')

  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  for (const file of ['schema.sql', 'traffic.sql']) db.exec(readFileSync(new URL(file, telemetry), 'utf8'))
  db.exec(`INSERT INTO weg_events (visitor_id,session_id,event_type,event_ts,received_at)
           VALUES ('sample','example','page_boot',0,'2026-01-01')`)
  const reports = db.prepare('SELECT visitor_id FROM weg_report_sessions')
  assert.equal(reports.get().visitor_id, 'sample')
  db.exec("INSERT INTO weg_opt_out VALUES ('sample', 1)")
  assert.equal(reports.get(), undefined)
  assert.equal(db.prepare('SELECT count(*) AS total FROM weg_events').get().total, 1)
  db.exec("DELETE FROM weg_opt_out WHERE visitor_id = 'sample'")
  assert.equal(reports.get().visitor_id, 'sample')
})
