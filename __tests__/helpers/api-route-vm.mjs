/**
 * Dependency-free loader for executing a real Pages API handler (or a real
 * src/lib module) in a node:vm context with every import supplied by the
 * test. No transpiler, no node_modules, no network. Needs
 * `node --experimental-vm-modules`.
 *
 * `dependencies` maps the LAST path segment of an import specifier, with any
 * .js/.mjs extension removed, to either a plain object of exports or a module
 * already loaded by loadModule() in the same context.
 */
import { readFile } from 'node:fs/promises';
import * as pacedRouteBudget from '../../src/lib/requestPace/pacedRouteBudget.mjs';
import * as realIsProductionRuntime from '../../src/lib/isProductionRuntime.mjs';
import * as realVideoLibraryCatalogCache from '../../src/lib/videoLibraryCatalogCache.mjs';
import * as realPokerNewsCache from '../../src/lib/news/pokerNewsCache.mjs';
import * as realClubMetadataCache from '../../src/lib/messenger/clubMetadataCache.mjs';
import * as realExactEmailPattern from '../../src/lib/security/exactEmailPattern.mjs';
import * as realListedPlayers from '../../src/lib/server/listedPlayers.mjs';
import * as realImportServer from '../../src/lib/home-games/importServer.mjs';
import * as realPublicCharityListings from '../../src/lib/growth/publicCharityListings.mjs';
import * as realCityWelcome from '../../src/lib/growth/cityWelcome.mjs';
import * as realNoticeVisits from '../../src/lib/promoCampaigns/noticeVisits.mjs';
import * as realCommanderDemoRequest from '../../src/lib/growth/commanderDemoRequest.mjs';
import * as realCommanderDemoRequestServer from '../../src/lib/growth/commanderDemoRequest.server.mjs';
import * as realAntiAbuseShadow from '../../src/lib/security/antiAbuseShadow.mjs';
import vm from 'node:vm';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serviceRoleKeyDoubleFor } from './service-role-key-double.mjs';

// API_ROUTE_VM_ROOT points the loader at another copy of the tree (for example
// files written from `git show origin/main:<path>`), to show a test failing
// on the code before a fix.
const ROOT = process.env.API_ROUTE_VM_ROOT
    ? pathToFileURL(resolve(process.env.API_ROUTE_VM_ROOT) + '/')
    : new URL('../../', import.meta.url);

export function createRouteContext(globals = {}) {
    return vm.createContext({
        URL, URLSearchParams, Buffer, AbortSignal, setTimeout, clearTimeout,
        console: { warn() {}, log() {}, error() {} },
        process: { env: {} },
        fetch: () => { throw new Error('Network is prohibited in this test'); },
        ...globals,
    });
}

// 2026-12-11 (security wave 2): server code resolves its database key through
// src/lib/server/serviceRoleKey.js. Unless a test supplies its own double, the
// suite runs as a configured server (helpers/service-role-key-double.mjs).
function serviceRoleKeyFor(context) {
    return serviceRoleKeyDoubleFor(() => (context && context.process && context.process.env) || process.env);
}

export async function loadModule(path, dependencies, context) {
    const module = new vm.SourceTextModule(await readFile(new URL(path, ROOT), 'utf8'), {
        context,
        identifier: path,
        importModuleDynamically: specifier => { throw new Error(`Unexpected dynamic import: ${specifier}`); },
    });
    const keyDouble = dependencies.serviceRoleKey ? null : serviceRoleKeyFor(context);
    await module.link(specifier => {
        const name = specifier.split('/').at(-1).replace(/\.(mjs|js)$/, '');
        // The limiter's refusal counter reports to the database; under test it
        // counts nothing unless a suite supplies its own double.
        const dep = dependencies[name] || (name === 'serviceRoleKey' ? keyDouble : undefined)
            || (name === 'rateLimitRefusals' ? { noteRefusal: () => {} } : undefined)
            // Paced route budgets are plain numbers shared by pages and routes; a route under test gets the real ones.
            || (name === 'pacedRouteBudget' ? pacedRouteBudget : undefined)
            // The live-site check is a pure function of the env a route passes it; a route under test gets the real one.
            || (name === 'isProductionRuntime' ? realIsProductionRuntime : undefined)
            // Pure in-memory L1 cache invalidators/coalescers with zero network or Node dependencies.
            || (name === 'videoLibraryCatalogCache' ? realVideoLibraryCatalogCache : undefined)
            || (name === 'pokerNewsCache' ? realPokerNewsCache : undefined)
            // Exact email matching is a pure string rule; a route under test gets the real one.
            || (name === 'exactEmailPattern' ? realExactEmailPattern : undefined)
            // The demo request rules and their store take the database client as an argument.
            || (name === 'commanderDemoRequest' ? realCommanderDemoRequest : undefined)
            || (name === 'commanderDemoRequest.server' ? realCommanderDemoRequestServer : undefined)
            // Takes the database client as an argument; it only records that a link was followed.
            || (name === 'noticeVisits' ? realNoticeVisits : undefined)
            // Both take the database client as an argument, or are plain rules about a name.
            || (name === 'importServer' ? realImportServer : undefined)
            // Which charity events a person may see is one rule; a route under test gets the real one.
            || (name === 'publicCharityListings' ? realPublicCharityListings : undefined)
            || (name === 'cityWelcome' ? realCityWelcome : undefined)
            || (name === 'listedPlayers' ? realListedPlayers : undefined)
            || (name === 'clubMetadataCache' ? realClubMetadataCache : undefined)
            || (name === 'antiAbuseShadow' ? realAntiAbuseShadow : undefined);
        if (!dep) throw new Error(`Unexpected import in ${path}: ${specifier}`);
        if (dep instanceof vm.Module) return dep;
        return new vm.SyntheticModule(Object.keys(dep), function () {
            for (const [key, value] of Object.entries(dep)) this.setExport(key, value);
        }, { context });
    });
    await module.evaluate();
    return module;
}

export function response() {
    return {
        statusCode: 200, headersSent: false, headers: {}, body: undefined,
        setHeader(name, value) { this.headers[name] = value; },
        status(code) { this.statusCode = code; return this; },
        json(value) { this.body = JSON.parse(JSON.stringify(value)); this.headersSent = true; return this; },
        send(value) { this.body = value; this.headersSent = true; return this; },
        redirect(code, location) { this.statusCode = code; this.redirectedTo = location; this.headersSent = true; return this; },
    };
}

/**
 * A recording stand-in for the Supabase service client. `tables[name]` is an
 * array of rows; filters (eq, neq, is, in, gte, lt) are applied for real, so
 * a handler that forgets a filter gets the wrong rows, as it would in Postgres.
 * `failures[name]` (or `failures['name:op']`) makes that table answer an error.
 */
export function fakeSupabase({ tables = {}, rpc = {}, authUsers = {}, failures = {}, authFactors = {} } = {}) {
    const calls = { rpc: [], writes: [] };
    let seq = 0;
    function builder(table) {
        const state = { op: 'select', filters: [], patch: null, rows: null, limit: null, order: null, count: false, head: false };
        const match = row => state.filters.every(([kind, col, val]) => {
            if (kind === 'eq') return row[col] === val;
            if (kind === 'neq') return row[col] !== val;
            if (kind === 'is') return (row[col] ?? null) === val;
            if (kind === 'in') return val.includes(row[col]);
            if (kind === 'gte') return row[col] >= val;
            if (kind === 'lt') return row[col] < val;
            if (kind === 'jsoneq') {
                const [base, key] = col.split('->>');
                const value = key === undefined ? row[base] : row[base]?.[key];
                return (value == null ? null : String(value)) === val;
            }
            return true;
        });
        function run() {
            const failure = failures[`${table}:${state.op}`] || failures[table];
            if (failure) return { data: null, error: { message: failure }, count: null };
            const all = tables[table] || (tables[table] = []);
            if (state.op === 'insert') {
                const added = state.rows.map(r => ({ id: `${table}-${++seq}`, created_at: new Date(Date.now() + seq).toISOString(), ...r }));
                all.push(...added);
                calls.writes.push({ table, op: 'insert', rows: added });
                return { data: added, error: null };
            }
            let hit = all.filter(match);
            if (state.op === 'update') {
                hit.forEach(r => Object.assign(r, state.patch));
                calls.writes.push({ table, op: 'update', patch: state.patch, ids: hit.map(r => r.id) });
                return { data: hit, error: null };
            }
            if (state.op === 'delete') {
                tables[table] = all.filter(r => !hit.includes(r));
                calls.writes.push({ table, op: 'delete', ids: hit.map(r => r.id) });
                return { data: hit, error: null };
            }
            if (state.order) hit = [...hit].sort((a, b) => (a[state.order.col] < b[state.order.col] ? 1 : -1) * (state.order.ascending ? -1 : 1));
            if (state.range) hit = hit.slice(state.range[0], state.range[1] + 1);
            if (state.limit != null) hit = hit.slice(0, state.limit);
            return { data: state.head ? null : hit, error: null, count: state.count ? hit.length : null };
        }
        const api = {
            select(_cols, opts) { if (state.op === 'select' && opts?.count) { state.count = true; state.head = !!opts.head; } return api; },
            insert(rows) { state.op = 'insert'; state.rows = Array.isArray(rows) ? rows : [rows]; return api; },
            update(patch) { state.op = 'update'; state.patch = patch; return api; },
            upsert(rows) { state.op = 'insert'; state.rows = Array.isArray(rows) ? rows : [rows]; return api; },
            delete() { state.op = 'delete'; return api; },
            eq(c, v) { state.filters.push(['eq', c, v]); return api; },
            neq(c, v) { state.filters.push(['neq', c, v]); return api; },
            is(c, v) { state.filters.push(['is', c, v]); return api; },
            in(c, v) { state.filters.push(['in', c, v]); return api; },
            gte(c, v) { state.filters.push(['gte', c, v]); return api; },
            lt(c, v) { state.filters.push(['lt', c, v]); return api; },
            // PostgREST .filter(col, 'eq', v), with col either a column or a
            // JSON text path such as data->>follower_id.
            filter(c, op, v) {
                if (op !== 'eq') throw new Error(`fakeSupabase.filter: unsupported operator ${op}`);
                state.filters.push(['jsoneq', c, v]); return api;
            },
            order(col, opts) { state.order = { col, ascending: opts?.ascending !== false }; return api; },
            range(start, end) { state.range = [start, end]; return api; },
            limit(n) { state.limit = n; return api; },
            async maybeSingle() { const r = run(); return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }; },
            then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
        };
        return api;
    }
    return {
        calls, tables,
        from: builder,
        async rpc(name, args) {
            calls.rpc.push({ name, args });
            const impl = rpc[name];
            if (!impl) return { data: null, error: { message: `function ${name} not stubbed` } };
            return impl(args);
        },
        auth: {
            admin: {
                async getUserById(id) {
                    if (failures['auth.admin']) return { data: null, error: { message: failures['auth.admin'] } };
                    return authUsers[id] ? { data: { user: authUsers[id] }, error: null } : { data: null, error: { message: 'not found' } };
                },
                // Supabase Auth MFA through the service role (2026-12-11):
                // `authFactors[userId]` is that account's factor list.
                mfa: {
                    async listFactors({ userId } = {}) {
                        if (failures['auth.admin.mfa']) return { data: null, error: { message: failures['auth.admin.mfa'] } };
                        return { data: { factors: [...(authFactors[userId] || [])] }, error: null };
                    },
                    async deleteFactor({ id, userId } = {}) {
                        calls.writes.push({ table: 'auth.mfa_factors', op: 'delete', id, userId });
                        if (failures['auth.admin.mfa.delete']) return { data: null, error: { message: failures['auth.admin.mfa.delete'] } };
                        authFactors[userId] = (authFactors[userId] || []).filter(f => f.id !== id);
                        return { data: { id }, error: null };
                    },
                },
                async updateUserById(id, patch) {
                    calls.writes.push({ table: 'auth.users', op: 'update', id, patch });
                    if (failures['auth.admin.update']) return { data: null, error: { message: failures['auth.admin.update'] } };
                    if (authUsers[id]) Object.assign(authUsers[id], patch);
                    return { data: { user: authUsers[id] }, error: null };
                },
            },
            async getUser() { const u = Object.values(authUsers)[0]; return u ? { data: { user: u }, error: null } : { data: null, error: { message: 'invalid' } }; },
        },
    };
}

/** A durable limiter stub: allows `limit` calls per key, then refuses. */
export function strictLimiter() {
    const counts = new Map();
    const impl = ({ p_key, p_limit }) => {
        const n = (counts.get(p_key) || 0) + 1;
        counts.set(p_key, n);
        return { data: n <= p_limit, error: null };
    };
    impl.counts = counts;
    return impl;
}

/**
 * The real SMS code library and MFA gate, loaded in one context with the
 * carrier, the mail sender and the clock-free pieces stubbed. `texts` and
 * `emails` record what would have been sent. Phone-verification codes come
 * from a fake Twilio Verify; second-factor codes are made by the real library
 * and "texted" through a fake Twilio Messages call.
 */
export async function loadSmsStack({ env = {} } = {}) {
    const nodeCrypto = (await import('node:crypto')).default;
    const texts = [];
    const emails = [];
    const twilioEnv = {
        TWILIO_ACCOUNT_SID: 'ACunit', TWILIO_AUTH_TOKEN: 'twilio-unit',
        TWILIO_PHONE_NUMBER: '+18885550100', TWILIO_VERIFY_SERVICE_SID: 'VAunit',
    };
    const context = createRouteContext({
        process: {
            env: {
                SUPABASE_SERVICE_ROLE_KEY: 'unit-test', MFA_SESSION_SECRET: 'unit-test-mfa-secret',
                ...twilioEnv,
                ...env,
            },
        },
    });
    // A fake Twilio (2026-12-19: Twilio is the only provider). Verify makes
    // the code, records the text it would send in `texts`, and checks a code
    // against the newest one sent to that number; the Messages call records
    // the second-factor text the library composed.
    const verifyCodes = new Map();
    const realPhoneVerification = await import('../../src/lib/phoneVerification.mjs');
    const phoneVerification = {
        ...realPhoneVerification,
        twilioCredentials: () => realPhoneVerification.twilioCredentials(context.process.env),
        sendTwilioVerification: async ({ phone, channel = 'sms' }) => {
            // A second request for a number with a code pending is a retry:
            // Verify resends the same code (as the real API does).
            const code = verifyCodes.get(phone) || String(nodeCrypto.randomInt(1000, 10000));
            verifyCodes.set(phone, code);
            texts.push({ to: phone, body: `Your Smarter.Poker code is: ${code}.`, channel });
            return { id: `VE${texts.length}`, status: 'pending', channel };
        },
        checkTwilioVerification: async ({ phone, code }) => {
            const want = verifyCodes.get(phone);
            if (!want) return { id: null, status: 'expired', approved: false, expired: true };
            const approved = String(code) === want;
            if (approved) verifyCodes.delete(phone);
            return { id: null, status: approved ? 'approved' : 'pending', approved, expired: false };
        },
        sendTwilioCodeText: async ({ phone, body }) => {
            texts.push({ to: phone, body });
            return { id: `SM${texts.length}`, status: 'queued' };
        },
    };
    const shared = {
        crypto: { default: nodeCrypto },
        delivery: {
            smsNumberSuppressed: async () => false,
            smsStatusCallbackUrl: () => undefined,
            sendSms: async (body, { to } = {}) => { texts.push({ to, body }); return { ok: true, id: `SM${texts.length}` }; },
        },
        phoneVerification,
        smsSendGuard: { ...(await import('../../src/lib/smsSendGuard.mjs')) },
        apiRateLimit: { durableCallerKey: () => 'a:unit-caller' },
        // The front door (2026-12-11): the SMS and MFA code routes ask Vercel
        // BotID first. These suites are about the send guard, so the browser is
        // a person here; front-door-bot-and-abuse-blocking.test.mjs drives the
        // bot verdicts.
        botGate: { botVerdictFor: async () => ({ verdict: 'human' }) },
        frontDoor: { ...(await import('../../src/lib/security/frontDoor.mjs')) },
        // The one signing-key resolver every mint and verifier uses (2026-12-10).
        adminMfaProof: { ...(await import('../../src/lib/adminMfaProof.js')) },
        // Auth & 2FA anomaly alerts (2026-12-12, wave 3).
        authAnomalyAlerts: {
            record2faFailureAndAlert: async () => ({ alerted: false, count: 0 }),
            recordSignOutEverywhereAndAlert: async () => ({ alerted: false, events: [] }),
            recordDeviceAccountSightingAndAlert: async () => ({ alerted: false, distinctAccounts: 0 }),
        },
        transactionalEmail: {
            sendTransactionalEmail: async message => { emails.push(message); return { ok: true, id: 'mail-1' }; },
            isDeliverableAddress: value => typeof value === 'string' && value.includes('@'),
        },
    };
    const mfaSmsCode = await loadModule('src/lib/mfaSmsCode.js', shared, context);
    // The proof epoch reader and raiser (2026-12-10, F2.12). Absent on a
    // tree before the epoch.
    try {
        shared.mfaProofEpoch = await loadModule('src/lib/mfaProofEpoch.js', {}, context);
    } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
    }
    const mfaGate = await loadModule('src/lib/mfaGate.js', shared, context);
    // The authenticator-app helpers (2026-12-11). Absent on a tree before them.
    try {
        shared.authenticatorFactor = await loadModule('src/lib/authenticatorFactor.js', shared, context);
    } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
    }
    /** A proof cookie. With `epoch` it is the current four-part form; without, the pre-epoch three-part form. */
    const signCookie = (name, userId, issuedAt = Date.now(), epoch = null) => {
        const payload = epoch === null ? `${userId}.${issuedAt}` : `${userId}.${issuedAt}.${epoch}`;
        const sig = nodeCrypto.createHmac('sha256', 'unit-test-mfa-secret').update(payload).digest('hex');
        return `${name}=${payload}.${sig}`;
    };
    /** The code in the most recent text to `to`. */
    const lastCodeTo = to => {
        const body = [...texts].reverse().find(t => t.to === to && /code is: \d+/.test(t.body || ''))?.body || '';
        return (body.match(/code is: (\d+)/) || [])[1] || null;
    };
    return { context, shared, mfaSmsCode, mfaGate, sms: mfaSmsCode.namespace, texts, emails, signCookie, lastCodeTo };
}
