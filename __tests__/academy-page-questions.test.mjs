/**
 * Ask About This Page question log and the admin Top Questions By Page report
 * (2026-12-11). The log keeps no personal data: lesson, page, a scrubbed and
 * shortened question, whether it was answered, and the time.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  PAGE_QUESTION_RETENTION_DAYS, QUESTION_MAX_CHARS, buildTopQuestionsByPage, logPageQuestion,
  pageQuestionRow, pruneOldPageQuestions, queuePageQuestionLog, scrubQuestionText,
} from '../src/lib/academy/pageQuestionLog.server.mjs';
import { answerKindFor, buildBeginnerAnswer } from '../src/lib/academy/academyEngine.server.js';
import { describeReaderPage } from '../src/lib/academy/academyFunnelReport.server.mjs';

test('question text loses emails, @handles, phone numbers and links, and keeps poker numbers', () => {
  assert.equal(scrubQuestionText('email me at jo.smith+poker@example.co.uk please'), 'email me at [email] please');
  assert.equal(scrubQuestionText('ask @phil_ivey or @john.doe about river bets.'), 'ask [handle] or [handle] about river bets.');
  assert.equal(scrubQuestionText('dm (@alex-99) or mail foo@bar.com and see https://x.com/@coach'), 'dm ([handle]) or mail [email] and see [link]');
  assert.equal(scrubQuestionText('call 555-123-4567 or (555) 123 4567'), 'call [number] or [number]');
  assert.equal(scrubQuestionText('my number is +44 20 7946 0958'), 'my number is [number]');
  assert.equal(scrubQuestionText('text 5551234567'), 'text [number]');
  assert.equal(scrubQuestionText('see https://example.com/x and www.example.org'), 'see [link] and [link]');
  assert.equal(scrubQuestionText('Is 3,000 / 200 = 15 buy-ins at 1/2 or 2/5?'), 'Is 3,000 / 200 = 15 buy-ins at 1/2 or 2/5?');
  assert.equal(scrubQuestionText('play $1/$2 @ 100bb with AKs'), 'play $1/$2 @ 100bb with AKs');
  assert.equal(scrubQuestionText('why 2000 100 and 60 chips'), 'why 2000 100 and 60 chips');
  assert.equal(scrubQuestionText('  two\n\tlines  '), 'two lines');
  const long = scrubQuestionText('why '.repeat(100));
  assert.ok(long.length <= QUESTION_MAX_CHARS && long.endsWith('…'));
});

test('pruneOldPageQuestions deletes only rows older than the retention window in bounded chunks', async () => {
  assert.equal(PAGE_QUESTION_RETENTION_DAYS, 90);
  const now = Date.parse('2026-12-12T00:00:00Z');
  const rows = [
    { id: 1, created_at: '2026-08-01T00:00:00Z' },
    { id: 2, created_at: '2026-09-12T23:59:59Z' },
    { id: 3, created_at: '2026-09-13T00:00:00Z' },
    { id: 4, created_at: '2026-12-11T00:00:00Z' },
  ];
  const deletedIds = [];
  const fakeSb = {
    from(table) {
      assert.equal(table, 'academy_page_questions');
      let op = 'select';
      let cutoff = null;
      let limitN = null;
      let inIds = null;
      const run = async () => {
        if (op === 'select') {
          const matched = rows.filter((r) => r.created_at < cutoff).slice(0, limitN);
          return { data: matched.map((r) => ({ id: r.id })), error: null };
        }
        const removed = [];
        for (let i = rows.length - 1; i >= 0; i -= 1) {
          if (inIds.includes(rows[i].id)) {
            removed.push({ id: rows[i].id });
            deletedIds.push(rows[i].id);
            rows.splice(i, 1);
          }
        }
        return { data: removed, error: null };
      };
      const api = {
        select: () => api,
        delete: () => { op = 'delete'; return api; },
        lt: (_col, val) => { cutoff = val; return api; },
        order: () => api,
        limit: (n) => { limitN = n; return api; },
        in: (_col, list) => { inIds = list; return api; },
        then: (res, rej) => run().then(res, rej),
      };
      return api;
    },
  };
  const result = await pruneOldPageQuestions(fakeSb, { now });
  assert.equal(result.ok, true);
  assert.equal(result.deleted, 2);
  assert.deepEqual(deletedIds.sort(), [1, 2]);
  assert.deepEqual(rows.map((r) => r.id), [3, 4]);
});

test('a stored row has only the page, the scrubbed question and the answer kind', () => {
  const row = pageQuestionRow({ question: 'What is a kicker? mail a@b.co', lessonId: 'lesson-1-1-1', pageIndex: 2, answerKind: 'specific' });
  assert.deepEqual(Object.keys(row).sort(), ['answer_kind', 'answered', 'lesson_id', 'page_index', 'question']);
  assert.equal(row.question, 'What is a kicker? mail [email]');
  assert.equal(row.answered, true);
  assert.equal(pageQuestionRow({ question: 'x?', lessonId: 'lesson-1-1-1', pageIndex: 0, answerKind: 'none' }).answered, false);
  assert.equal(pageQuestionRow({ question: 'x?', lessonId: 'lesson-1-1-1', pageIndex: 0, answerKind: 'lesson_summary' }).answered, false);
  assert.equal(pageQuestionRow({ question: 'x?', lessonId: 'lesson-c2-a-1', pageIndex: 0, answerKind: 'page' }).answered, true);
  for (const bad of [
    { lessonId: 'lesson-9-9-9', pageIndex: 0 }, { lessonId: '<script>', pageIndex: 0 },
    { lessonId: 'lesson-1-1-1', pageIndex: '0' }, { lessonId: 'lesson-1-1-1', pageIndex: -1 },
    { lessonId: 'lesson-1-1-1', pageIndex: 201 }, { lessonId: 'lesson-1-1-1' },
  ]) assert.equal(pageQuestionRow({ question: 'what?', answerKind: 'page', ...bad }), null, JSON.stringify(bad));
  assert.equal(pageQuestionRow({ question: ' ', lessonId: 'lesson-1-1-1', pageIndex: 0 }), null);
});

test('the tutor says what kind of answer it gave', () => {
  assert.equal(answerKindFor(buildBeginnerAnswer({ question: 'Explain this page like I am brand new', lessonId: 'lesson-1-1-1', pageIndex: 0 })), 'page');
  assert.equal(answerKindFor(buildBeginnerAnswer({ question: 'what is a kicker', lessonId: 'lesson-1-1-1', pageIndex: 0 })), 'specific');
  assert.equal(answerKindFor(buildBeginnerAnswer({ question: 'hmm zzz qqq', phaseNumber: 1 })), 'none');
  assert.equal(answerKindFor(buildBeginnerAnswer({ question: 'hmm zzz qqq', lessonId: 'lesson-1-1-1' })), 'lesson_summary');
});

test('logging never throws and never waits long', async () => {
  const inserted = [];
  const ok = { from: (table) => ({ insert: async (row) => { inserted.push([table, row]); return { error: null }; } }) };
  assert.equal(await logPageQuestion(ok, { lesson_id: 'lesson-1-1-1' }), true);
  assert.deepEqual(inserted, [['academy_page_questions', { lesson_id: 'lesson-1-1-1' }]]);
  const missing = { from: () => ({ insert: async () => ({ error: { code: '42P01' } }) }) };
  assert.equal(await logPageQuestion(missing, { a: 1 }), false);
  const throwing = { from: () => { throw new Error('down'); } };
  assert.equal(await logPageQuestion(throwing, { a: 1 }), false);
  const slow = { from: () => ({ insert: () => new Promise(() => {}) }) };
  const started = Date.now();
  assert.equal(await logPageQuestion(slow, { a: 1 }, { timeoutMs: 50 }), false);
  assert.ok(Date.now() - started < 1000);
  assert.equal(await logPageQuestion(null, { a: 1 }), false);
});

test('queueing the log returns at once and swallows every failure', async () => {
  const row = { lesson_id: 'lesson-1-1-1' };
  const deferred = [];
  const slow = { from: () => ({ insert: () => new Promise(() => {}) }) };
  const started = Date.now();
  assert.equal(queuePageQuestionLog(slow, row, { defer: (p) => deferred.push(p), timeoutMs: 30 }), true);
  assert.ok(Date.now() - started < 25, 'a slow insert does not hold the caller');
  assert.equal(deferred.length, 1, 'the pending insert is handed to waitUntil');
  assert.equal(await deferred[0], false);
  assert.equal(queuePageQuestionLog(() => { throw new Error('no service key'); }, row), false);
  assert.equal(queuePageQuestionLog(() => null, row), false);
  assert.equal(queuePageQuestionLog(slow, null), false);
  const throwingDefer = () => { throw new Error('no request context'); };
  const inserted = [];
  const ok = { from: () => ({ insert: async (r) => { inserted.push(r); return { error: null }; } }) };
  assert.equal(queuePageQuestionLog(() => ok, row, { defer: throwingDefer }), true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(inserted, [row]);
});

test('Top Questions By Page ranks pages and folds repeated questions', () => {
  const rows = [
    { lesson_id: 'lesson-1-1-2', page_index: 1, question: 'What is the pot?', answered: true },
    { lesson_id: 'lesson-1-1-2', page_index: 1, question: 'what is the POT', answered: false },
    { lesson_id: 'lesson-1-1-2', page_index: 1, question: 'Who wins?', answered: true },
    { lesson_id: 'lesson-1-1-1', page_index: 0, question: 'What is a suit?', answered: true },
    { lesson_id: 'lesson-1-1-1', page_index: 'x', question: 'bad row', answered: true },
  ];
  const report = buildTopQuestionsByPage(rows, { describe: describeReaderPage });
  assert.equal(report.totalQuestions, 4);
  assert.equal(report.pageCount, 2);
  const [first, second] = report.pages;
  assert.equal(first.lessonId, 'lesson-1-1-2');
  assert.equal(first.page, 2, 'pages are numbered from 1, as the reader shows them');
  assert.equal(first.asked, 3);
  assert.equal(first.unanswered, 1);
  assert.equal(first.questions[0].count, 2);
  assert.equal(first.questions[0].unanswered, 1);
  assert.ok(first.lessonTitle && first.pageTitle, 'pages are described for the owner');
  assert.equal(second.lessonId, 'lesson-1-1-1');
  assert.ok(!JSON.stringify(report).match(/user|email/i));
});

test('the tutor route logs Ask About This Page questions and the admin page shows them', () => {
  const api = fs.readFileSync('pages/api/training/academy/tutor.js', 'utf8');
  assert.match(api, /pageQuestionRow\(\{ question, lessonId, pageIndex, answerKind: answerKindFor\(answer\) \}\)/);
  assert.match(api, /queuePageQuestionLog\(/);
  assert.doesNotMatch(api, /await (?:logPageQuestion|queuePageQuestionLog)\(/, 'the reply never waits on the log');
  assert.match(api, /defer: deps\.defer \|\| waitUntil/);
  const code = api.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
  assert.doesNotMatch(code, /user_id|getServerUser|getUser|email|x-forwarded-for|remoteAddress/i, 'the log path reads no identity');
  const report = fs.readFileSync('src/lib/academy/academyFunnelReport.server.mjs', 'utf8');
  assert.match(report, /from\('academy_page_questions'\)\s*\n?\s*\.select\('lesson_id, page_index, question, answered'\)/);
  assert.match(report, /topQuestions:/);
  const admin = fs.readFileSync('pages/admin/academy-analytics.js', 'utf8');
  assert.match(admin, /aria-label="Top Questions By Page"/);
  assert.match(admin, /Top Questions By Page \(/);
});

test('the migration keeps the table private and free of personal data', () => {
  const dir = 'supabase/migrations';
  const file = fs.readdirSync(dir).find((name) => /^\d{14}_academy_page_questions\.sql$/.test(name));
  assert.ok(file, 'migration exists');
  const sql = fs.readFileSync(`${dir}/${file}`, 'utf8');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE ALL ON TABLE public\.academy_page_questions FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /GRANT SELECT, INSERT ON TABLE public\.academy_page_questions TO service_role;/);
  assert.match(sql, /lock_timeout/);
  assert.doesNotMatch(sql, /REFERENCES/);
  const create = /CREATE TABLE public\.academy_page_questions \(([\s\S]*?)\n\);/.exec(sql)[1];
  assert.doesNotMatch(create, /user_id|email|ip_address|session/);
  assert.match(create, /question text NOT NULL CHECK \(char_length\(question\) BETWEEN 1 AND 200\)/);
});
