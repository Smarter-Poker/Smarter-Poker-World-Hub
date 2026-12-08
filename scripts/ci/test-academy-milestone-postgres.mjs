// Exercise the deployed SQL contract on an isolated, disposable PostgreSQL cluster.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { makeScratchDir, postgresEnv } from '../../__tests__/helpers/postgres-scratch.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const dir = makeScratchDir('academy-shield-');
const data = path.join(dir, 'data');
const bin = process.env.PHASE6_POSTGRES_BIN || '/opt/homebrew/opt/postgresql@17/bin';
const env = postgresEnv();
const run = (name, args) => execFileSync(path.join(bin, name), args, { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const listener = net.createServer();
await new Promise((resolve, reject) => listener.once('error', reject).listen(0, '127.0.0.1', resolve));
const port = String(listener.address().port);
await new Promise(resolve => listener.close(resolve));
const psql = ['-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-XAtq'];
const query = sql => run('psql', [...psql, '-c', sql]);
const user = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const attempt = '00000000-0000-4000-8000-000000000003';
const award = (userId = user, key = 'academy_phase_1_complete') =>
  `SET ROLE service_role; SELECT public.record_academy_pass_milestone('${userId}', '${attempt}', '${key}', 'table-ready', 25, 'fixture');`;
let started = false;
try {
  run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
  run('pg_ctl', ['-D', data, '-l', path.join(dir, 'server.log'), '-o',
    `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, '-w', 'start']);
  started = true;
  query(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT NULL::uuid$$;
    INSERT INTO auth.users VALUES ('${user}'), ('${other}');`);
  for (const name of ['20261201120000_training_poker_academy_tables', '20261207222720_academy_atomic_milestone_shield',
    '20261208213000_academy_bonus_reward_milestones']) {
    run('psql', [...psql, '-f', path.join('supabase/migrations', name + '.sql')]);
  }
  const signature = 'public.record_academy_pass_milestone(uuid,uuid,text,text,integer,text)';
  assert.equal(query(`SELECT has_function_privilege('authenticated','${signature}','execute'),
    has_function_privilege('anon','${signature}','execute'),has_function_privilege('service_role','${signature}','execute');`), 'f|f|t');
  query(`INSERT INTO public.academy_assessment_attempts
    (id, user_id, assessment_type, target_id, correct_count, total_count, score_pct, passed)
    VALUES ('${attempt}', '${user}', 'phase_exam', 'phase-1', 8, 10, 80, true);`);
  // The badge insert occurs before this missing-enrollment failure inside the
  // procedure. An escaped badge here would permanently lose the first shield.
  assert.throws(() => query(award()), /enrollment required/i);
  assert.equal(query('SELECT count(*) FROM public.academy_milestones'), '0');
  query(`INSERT INTO public.academy_enrollments(user_id, streak_shields) VALUES ('${user}', 1), ('${other}', 5);`);
  assert.throws(() => query(award(other)), /recorded passing attempt/);
  assert.throws(() => query(award(user, 'academy_zero_to_hero_graduate')), /recorded passing attempt/);
  const submissions = await Promise.all(Array.from({ length: 8 }, () =>
    promisify(execFile)(path.join(bin, 'psql'), [...psql, '-c', award()], { cwd: root, env })));
  assert.equal(submissions.filter(result => result.stdout.trim() === 't').length, 1);
  assert.equal(query(`SELECT count(*),sum(diamonds_awarded) FROM public.academy_milestones WHERE user_id='${user}'`), '1|25');
  assert.equal(query(`SELECT streak_shields FROM public.academy_enrollments WHERE user_id='${user}'`), '2');
  assert.equal(query(award()), 'f');
  const last = '00000000-0000-4000-8000-000000000004';
  query(`INSERT INTO public.academy_assessment_attempts
    (id,user_id,assessment_type,target_id,correct_count,total_count,score_pct,passed)
    VALUES ('${last}', '${other}','capstone','capstone',20,20,100,true);`);
  assert.equal(query(award(other, 'academy_zero_to_hero_graduate').replace(attempt, last)), 't');
  assert.equal(query(`SELECT streak_shields FROM public.academy_enrollments WHERE user_id='${other}'`), '5');
  // Bonus reward receipts: a course quiz pass and a perfect exam, once each,
  // only for the matching attempt, and never through the client roles.
  const bonusSig = 'public.record_academy_reward_milestone(uuid,uuid,text,text,integer,text)';
  assert.equal(query(`SELECT has_function_privilege('authenticated','${bonusSig}','execute'),
    has_function_privilege('service_role','${bonusSig}','execute');`), 'f|t');
  const quiz = '00000000-0000-4000-8000-000000000005';
  query(`INSERT INTO public.academy_assessment_attempts
    (id,user_id,assessment_type,target_id,correct_count,total_count,score_pct,passed)
    VALUES ('${quiz}','${user}','course_quiz','course-1-1',8,10,80,true);`);
  const bonus = (attemptId, key, badge, userId = user) =>
    `SET ROLE service_role; SELECT public.record_academy_reward_milestone('${userId}','${attemptId}','${key}','${badge}',5,'fixture');`;
  assert.throws(() => query(bonus(quiz, 'academy_course_complete:course-1-2', 'course-complete')), /qualifying attempt/);
  assert.throws(() => query(bonus(quiz, 'academy_course_complete:course-1-1', 'course-complete', other)), /qualifying attempt/);
  assert.equal(query(bonus(quiz, 'academy_course_complete:course-1-1', 'course-complete')), 't');
  assert.equal(query(bonus(quiz, 'academy_course_complete:course-1-1', 'course-complete')), 'f');
  assert.throws(() => query(bonus(attempt, 'academy_perfect_score:phase-1', 'perfect-score')), /qualifying attempt/,
    'an 8 of 10 exam pass is not perfect');
  assert.equal(query(bonus(last, 'academy_perfect_score:capstone', 'perfect-score', other)), 't');
  assert.equal(query(`SELECT streak_shields FROM public.academy_enrollments WHERE user_id='${other}'`), '5');
  process.stdout.write('Academy milestone rollback, repeat, concurrent insert, owner, permissions, award receipt, five-shield cap and bonus reward receipts passed.\n');
} finally {
  if (started) run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
  rmSync(dir, { recursive: true, force: true });
}
