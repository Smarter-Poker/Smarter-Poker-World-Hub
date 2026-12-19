/**
 * Law: the digest's BBJ rake and horse cash report plans with known dates and
 * never reads a whole hand table.
 *
 * The 7 AM digest had neither figure from the 2026-12-13 report on.
 * fn_sp_digest_house_figures kept its dates in a materialized `win` CTE, which
 * hides them from the planner: it expected 2,045,784 seats where there were
 * 12,909, read all 20.6 million rake_attributions rows and was cancelled at its
 * 30 s limit. Literal dates alone were not enough either: for a full month the
 * planner still chose the whole-table read (2026-11, over 29 s; 4.3 s now).
 *
 * This judges the newest definition in supabase/migrations, so a later
 * migration that brings the CTE back fails here. The figures themselves and the
 * reads are proven on PostgreSQL 17 by scripts/verify-digest-player-report-postgres.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const FIX = 'supabase/migrations/20261219002145_digest_house_figures_plans_with_known_dates.sql';
const BROKEN = 'supabase/migrations/20261111220642_digest_bbj_rake_and_horse_cash_chips.sql';
const INSTALLED = '__tests__/digest-house-figures-installed.sql';

/** The last definition of the function in a file, without comments, or null. */
function definition(sql) {
    if (!sql.includes('fn_sp_digest_house_figures')) return null;
    const code = sql.replace(/--[^\n]*/g, '');
    const starts = [...code.matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?fn_sp_digest_house_figures"?\s*\(/gi)];
    if (!starts.length) return null;
    const text = code.slice(starts.at(-1).index);
    const tag = /\bAS\s+(\$\w*\$)/i.exec(text);
    assert.ok(tag, 'the function body is readable');
    const from = tag.index + tag[0].length;
    const to = text.indexOf(tag[1], from);
    assert.ok(to > from, 'the function body is closed');
    return { header: text.slice(0, tag.index), body: text.slice(from, to) };
}

function problems({ header, body }) {
    const found = [];
    const need = (ok, what) => { if (!ok) found.push(what); };
    need(/LANGUAGE\s+plpgsql/i.test(header), 'is not plpgsql');
    need(/SET\s+plan_cache_mode\s*(?:TO|=)\s*'?force_custom_plan/i.test(header), 'does not force a plan per run');
    need(/SET\s+random_page_cost\s*(?:TO|=)\s*'?4\b/i.test(header), 'does not read the rake rows in bulk');
    need(/SET\s+statement_timeout\s*(?:TO|=)\s*'?30s/i.test(header), 'changes the 30 s limit');
    // A CTE whose first column is a date of the report carries the dates, whatever it is called.
    for (const cte of body.matchAll(/(\w+)\s+AS\s+(?:(?:NOT\s+)?MATERIALIZED\s*)?\(\s*(?:SELECT|VALUES)\s*\(?\s*(?:p_day|v_\w+|date_trunc)\b/gi)) {
        found.push(`carries its dates in the "${cte[1]}" CTE`);
    }
    const declared = body.slice(0, Math.max(0, body.search(/\bBEGIN\b/i)));
    need(/v_from\s+timestamptz\s*:=/i.test(declared) && /v_to\s+timestamptz\s*:=/i.test(declared), 'does not work its bounds out first');
    for (const [table, key] of [['ca_hand_facts', 'user_id'], ['rake_attributions', 'player_id']]) {
        const mentions = (text) => text.split(new RegExp(`\\b${table}\\b`, 'i')).length - 1;
        const perAccount = [...body.matchAll(/LATERAL\s*\(([^()]*?)OFFSET\s+0\s*\)/gi)].map((m) => m[1])
            .filter((q) => mentions(q) === 1 && new RegExp(`\\w\\.${key}\\s*=\\s*\\w+\\.\\w+`, 'i').test(q) && />=\s*v_from\b/i.test(q));
        need(perAccount.length === 1 && mentions(body) === 1, `does not read ${table} one account at a time from a known date`);
    }
    return found;
}

test('the newest house figures report plans with known dates and reads account by account', () => {
    const files = readdirSync(new URL('supabase/migrations/', root))
        .filter((file) => /^\d{14}_.+\.sql$/.test(file)).sort().map((file) => `supabase/migrations/${file}`);
    assert.ok(files.length >= 1000, `only ${files.length} migrations were found`);
    const defining = files.filter((file) => definition(read(file)));
    assert.ok(defining.includes(FIX) && defining.includes(BROKEN), 'both known definitions are found');
    const newest = defining.at(-1);
    assert.deepEqual(problems(definition(read(newest))), [],
        `${newest} would take the digest's BBJ rake and horse cash rows away again`);
});

test('the law refuses the bodies that broke the digest', () => {
    for (const file of [BROKEN, INSTALLED]) {
        const found = problems(definition(read(file)));
        for (const reason of ['is not plpgsql', 'does not force a plan per run', 'carries its dates in the "win" CTE',
            'does not read rake_attributions one account at a time from a known date']) {
            assert.ok(found.includes(reason), `${file} is not refused because it ${reason}: ${found.join('; ')}`);
        }
    }
});

test('the law refuses the repair with any one part taken out', () => {
    const fixed = read(FIX);
    const without = (from, to) => {
        assert.ok(fixed.includes(from), `the migration contains ${from}`);
        return problems(definition(fixed.replaceAll(from, to)));
    };
    assert.deepEqual(without("SET plan_cache_mode TO 'force_custom_plan'", ''), ['does not force a plan per run']);
    assert.deepEqual(without("SET random_page_cost TO '4'", ''), ['does not read the rake rows in bulk']);
    assert.deepEqual(without("SET statement_timeout TO '30s'", "SET statement_timeout TO '90s'"), ['changes the 30 s limit']);
    assert.deepEqual(without('OFFSET 0) f', ') f'), ['does not read ca_hand_facts one account at a time from a known date']);
    assert.deepEqual(without('OFFSET 0) a', ') a'), ['does not read rake_attributions one account at a time from a known date']);
    assert.deepEqual(without('WITH days AS MATERIALIZED (', 'WITH bounds AS MATERIALIZED (SELECT p_day d, p_day-6 wk), days AS MATERIALIZED ('),
        ['carries its dates in the "bounds" CTE']);
});

test('the native proof installs the replaced body, compares the reports and counts whole-table reads', () => {
    const runner = read('scripts/verify-digest-player-report-postgres.mjs');
    const order = [INSTALLED, '__tests__/digest-house-figures-bounds-before.sql', FIX, '__tests__/digest-house-figures-bounds-after.sql']
        .map((file) => runner.indexOf(`'${file}'`));
    assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), 'the proof runs in order');
    const after = read('__tests__/digest-house-figures-bounds-after.sql');
    assert.match(after, /a\.report IS DISTINCT FROM b\.report/);
    assert.match(after, /seq_scan<>0/);
});
