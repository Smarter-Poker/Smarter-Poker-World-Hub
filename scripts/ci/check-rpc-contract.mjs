#!/usr/bin/env node
/**
 * check-rpc-contract.mjs - CHECK 26b (2026-12-25, Club Arena issue #13720)
 *
 * Fails a pull request whose server code calls a database function in a way the
 * live database refuses. CHECK 26 asks whether the NAME exists. PostgREST also
 * matches the parameter names, and then PostgreSQL asks whether the role may
 * execute it, so a call can be refused every time with its name spelled right:
 * two routes were, for a week, and only a check in Club Arena that runs after
 * release could see it.
 *
 *   missing_function        nothing of that name exists in public
 *   closed_door             Club Arena's money register closed it
 *   not_executable_by_<r>   the role the route calls as has no EXECUTE
 *   signature_mismatch      no overload takes exactly these names
 *
 * The calls are read from the syntax tree (lib/rpc-contract.mjs) and judged by
 * the function Club Arena's own audit asks, public.fn_ca_second_writer_check,
 * so the two repositories cannot come to different answers. It is read only.
 *
 * A call this cannot read is counted and named, never passed as fine. A call
 * whose role cannot be read passes if either server role may execute it.
 *
 * Findings carry no line number and the totals go to the job summary, because
 * only-new-problems.mjs compares this output line by line with main's.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... NEXT_PUBLIC_SUPABASE_URL=... node scripts/ci/check-rpc-contract.mjs [--list]
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { load, rpcContractCalls } from './lib/rpc-contract.mjs';
import { emitCheckFindings } from './lib/check-findings.mjs';

const SCAN_DIRS = ['pages/api', 'src/lib', 'lib'];
const FATAL = /^(missing_function|closed_door|signature_mismatch|unreadable_call|not_executable_by_)/;
const ROLES = ['service_role', 'authenticated'];

function walk(dir, out = []) {
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(p, out); }
    else if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(e.name) && !/\.(test|spec)\./.test(e.name)) out.push(p);
  }
  return out;
}

/** Every call under the scanned directories. */
export function collectCalls(root = process.cwd()) {
  const calls = [];
  for (const file of SCAN_DIRS.flatMap((d) => walk(path.join(root, d))).sort()) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    for (const c of rpcContractCalls(load(file))) calls.push({ file: rel, ...c });
  }
  return calls;
}

/** One question per variant, and per role when the source does not say which. */
export function questions(calls) {
  const asked = [];
  calls.forEach((c, call) => {
    if (!c.fn || c.exempt) return;
    for (const role of c.role ? [c.role] : ROLES) {
      for (const keys of c.variants ?? [null]) asked.push({ call, file: c.file, line: asked.length, fn: c.fn, keys, role });
    }
  });
  return asked; // `line` is the question's own number, so the answer can be matched to it
}

/** The findings that hold a change, one stable line each. */
export function judge(calls, asked, answer) {
  if (answer?.calls !== asked.length || !Array.isArray(answer.findings)) throw new Error('the database did not answer every question');
  const refused = new Map();
  const wrong = new Map();
  const variantsAsked = (call) => asked.filter((q) => q.call === call).length;
  const lines = new Set();
  for (const f of answer.findings) {
    if (!FATAL.test(f.kind)) continue;
    const q = asked[f.line];
    if (f.kind.startsWith('not_executable_by_') && !calls[q.call].role) {
      const roles = refused.get(q.call) ?? new Set();
      refused.set(q.call, roles.add(q.role));
      if (roles.size < ROLES.length) continue;
      lines.add(`${q.file}  ${q.fn}  not_executable_by_any_server_role`);
      continue;
    }
    if (f.kind === 'signature_mismatch' && calls[q.call].anyOf) {
      wrong.set(q.call, (wrong.get(q.call) ?? 0) + 1);
      if (wrong.get(q.call) === variantsAsked(q.call)) lines.add(`${q.file}  ${q.fn}  signature_mismatch  none of the payloads it can be sent fits  live ${f.live}`);
      continue;
    }
    lines.add(`${q.file}  ${q.fn}  ${f.kind}${f.sent ? `  sent (${f.sent.join(', ')})  live ${f.live}` : ''}`);
  }
  return [...lines].sort();
}

async function ask(asked) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required');
  let last;
  for (const wait of [0, 3000, 10000]) {
    await new Promise((r) => setTimeout(r, wait));
    try {
      const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/fn_ca_second_writer_check`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_calls: asked.map(({ file, line, fn, keys, role }) => ({ file, line, fn, keys, role })) }),
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return await res.json();
      last = `HTTP ${res.status}`;
      if (res.status < 500 && res.status !== 429) break;
    } catch (error) { last = error.name; }
  }
  throw new Error(`fn_ca_second_writer_check could not be asked (${last})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const calls = collectCalls();
    if (calls.length < 500) throw new Error(`only ${calls.length} calls were found: this is not the whole tree`);
    if (process.argv.includes('--list')) { console.log(JSON.stringify(calls)); process.exit(0); }
    const asked = questions(calls);
    const lines = judge(calls, asked, await ask(asked));
    const unreadable = calls.filter((c) => !c.fn || !c.variants);
    const summary = [
      `${calls.length} database calls: ${calls.length - unreadable.length} read in full, ${unreadable.length} not, ${calls.filter((c) => c.exempt).length} exempt with a written reason, ${calls.filter((c) => !c.role).length} whose role the source does not say.`,
      ...unreadable.map((c) => `  not read: ${c.file}:${c.line}  ${c.fn ?? 'name not a literal'}`),
    ].join('\n');
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
    if (!lines.length) {
      console.log(`check-rpc-contract: ${summary}\nOK - the live database accepts every one of them.`);
      emitCheckFindings('rpc-contract', []);
      process.exit(0);
    }
    console.error('check-rpc-contract: THE LIVE DATABASE REFUSES THESE CALLS, EVERY TIME:');
    for (const l of lines) console.error(`  ${l}`);
    console.error('Send the names the function takes, or install the function first. The client gets an `error` object, not a throw, so nothing else will tell you.');
    emitCheckFindings('rpc-contract', lines);
    process.exit(1);
  } catch (error) {
    console.error(`check-rpc-contract: could not tell: ${error.message}`);
    process.exit(2);
  }
}
