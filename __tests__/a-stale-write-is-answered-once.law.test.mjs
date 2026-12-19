// A STALE WRITE IS ANSWERED ONCE (2026-12-18)
//
// PostgREST 14 reruns a request that ends in SQLSTATE 40001 with no limit, so a
// refusal raised with that code never returns and keeps a database connection.
// Club Arena banned it in October, but its guard reads only its own migrations.
// Four Hub functions and five Commander functions brought it back; one of
// them was rerun 85,553 times on 2026-12-18.
// docs/changelog/2026-12-18-a-stale-write-is-answered-once.md
import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { executeClubWelcomeRequest } from '../src/lib/clubWelcomeMessages.mjs';

const DIR = 'supabase/migrations';
const RAISES = /ERRCODE\s*=\s*'(?:40001|serialization_failure)'|RAISE\s+(?:EXCEPTION\s+)?(?:SQLSTATE\s+'40001'|serialization_failure)/i;
const RULE_STARTS = '20261218';

test('no migration from 2026-12-18 on raises 40001', () => {
    const later = readdirSync(DIR).filter((f) => /^\d{8,}.*\.sql$/.test(f) && f >= RULE_STARTS);
    assert.deepEqual(later.filter((f) => RAISES.test(readFileSync(`${DIR}/${f}`, 'utf8'))), []);
    assert.ok(RAISES.test("RAISE EXCEPTION 'x' USING ERRCODE='40001';"));
    assert.ok(RAISES.test("RAISE SQLSTATE '40001';"));
    assert.ok(!RAISES.test("RAISE EXCEPTION 'x' USING ERRCODE='PT409';"));
});

test('the conflict code reaches the person as 409 with its own words', async () => {
    const save = { action: 'save', clubId: '10000000-0000-4000-8000-000000000001', requestId: '10000000-0000-4000-8000-000000000002', content: 'Hello', enabled: true, revision: 0 };
    const message = 'Your Welcome Message Changed In Another Window. Reload Before Saving.';
    await assert.rejects(
        executeClubWelcomeRequest(save, async () => ({ error: { code: 'PT409', message } })),
        (e) => e.status === 409 && e.message === message,
    );
    assert.match(readFileSync('pages/api/messenger/notice-board.js', 'utf8'), /PT409: 409/);
    assert.match(readFileSync('pages/api/messenger/receivables.js', 'utf8'), /'PT409'/);
});
