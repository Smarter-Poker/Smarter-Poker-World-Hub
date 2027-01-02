/**
 * Phase 20 World Hub End-To-End Forensic Hardening & Anti-Regression Suite (#219-#225)
 *
 * Covers:
 *  1. #219: `/embed/clock/[code]` SSR + `#SMARTERDESIGN` steel/cyan palette (zero green),
 *           `next.config.js` `/embed/blind-clock` & `/embed/charity-thermometer` rewrites,
 *           `public/embed/live-floor.js` (`data-clock` + `data-clock-code` + `/table-scan/<CODE>`),
 *           `CommanderEmbedBuilder.jsx` + `TvSpectatorClient.jsx` `/table-scan/<CODE>`,
 *           and `pages/join/[code].js` fail-safe redirect for growth table & 6-char clock codes.
 *  2. #220: Unified `/api/webhooks/twilio-inbound` & `/api/webhooks/growth-sms-inbound`
 *           (`CLOCK`/`HOME`/`CHARITY`/`BAR`/`DEMO` 6-char clock provisioning, `JOIN`/`OUT` 6-char
 *           codes, B2B keyword lead upsert, and `AUTO_REPLIES_APPROVED === false` governance gate).
 *  3. #221: Full Phase 14-19 producer-consumer ingest contract in `live-reminders.js`
 *           (`mode=growth-ingest`) & `upsertScrapedLeadAndEnqueueOutreach` (resolved org name,
 *           directory hygiene exclusion, DOM evidence snippets & tiers, ES/PT locale, multi-venue,
 *           peak crunch, nonprofit EIN/revenue, international E.164, multi-channel no-email persistence).
 *  4. #222: End-to-end Player-to-Host 4K Clock Bounty chain (`?ref_player=...` across Start clients,
 *           `capture.js`, `table-scan.js` auto-verification on 6th check-in, UUID + handle resolution,
 *           `limit(500)`, and idempotent `host_bounty_reward:<userId>:<tableCode>` receipt row).
 *  5. #223: Charity TV Sponsor `tier` & `id` preservation in `clock-sync.js`, initial table sponsors
 *           input on `/start/charity-poker` -> `/tv/[code]`, and `+18h` `dispatchPostGalaSaveTheDateRecaps`.
 *  6. #224 & #225: Cron telemetry parity (`jaqk-demo-heartbeat` & `growth-watchdog` alias resolution),
 *           `resolveBookedSetupCallTargetMs` explicit `HH:MM AM/PM` clock-time parser,
 *           `/preview/:slug` `sp_jaqk_outreach` cookie + surface link propagation, and 2027 CT rollover.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as pokerLeadEngine from '../src/lib/growth/pokerLeadEngine.mjs';
import * as lifecycle from '../src/lib/growth/growthEventLifecycle.server.mjs';
import * as scraper from '../src/lib/growth/autonomousLeadScraper.server.mjs';
import * as outreachIdentity from '../src/lib/growth/outreachIdentity.mjs';
import { twilioSignature as computeTwilioSignature } from '../src/lib/sms/twilioSignature.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createInMemorySupabase(seedTables = {}) {
  const tables = {
    profiles: [],
    growth_live_clocks: [],
    growth_captured_leads: [],
    growth_social_leads: [],
    growth_auto_outreach_queue: [],
    growth_suppressions: [],
    growth_charity_events: [],
    newsletter_subscribers: [],
    notification_preferences: [],
    sms_delivery_receipts: [],
    cron_health_log: [],
    notifications: [],
    ...Object.fromEntries(
      Object.entries(seedTables).map(([k, v]) => [k, Array.isArray(v) ? v.map((r) => ({ ...r })) : []])
    ),
  };

  function resolveCol(row, col) {
    if (!row || typeof row !== 'object') return null;
    if (col.includes('->>')) {
      const [parent, child] = col.split('->>');
      return row[parent]?.[child] ?? null;
    }
    if (col.includes('->')) {
      const [parent, child] = col.split('->');
      return row[parent]?.[child] ?? null;
    }
    return row[col] !== undefined ? row[col] : null;
  }

  return {
    tables,
    rpc: async () => ({ data: { ok: true }, error: null }),
    from(tableName) {
      if (!tables[tableName]) tables[tableName] = [];
      const store = tables[tableName];
      const filters = [];
      let opType = 'select';
      let opPayload = null;
      let opOptions = {};
      let orderSpec = null;
      let limitCount = Infinity;
      let headOnly = false;
      let wantCount = false;
      let singleMode = null;

      const execute = () => {
        if (opType === 'insert') {
          const items = (Array.isArray(opPayload) ? opPayload : [opPayload]).map((item, idx) => ({
            id: item.id || `${tableName}_${store.length + idx + 1}`,
            created_at: item.created_at || new Date().toISOString(),
            ...item,
          }));
          store.push(...items);
          const out = items.map((r) => ({ ...r }));
          return {
            data: singleMode ? out[0] || null : out,
            error: null,
          };
        }

        if (opType === 'upsert') {
          const items = Array.isArray(opPayload) ? opPayload : [opPayload];
          const conflictCols = String(opOptions?.onConflict || 'id')
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean);
          const saved = [];
          for (const item of items) {
            const foundIdx = store.findIndex((existing) =>
              conflictCols.every((c) => existing[c] !== undefined && existing[c] === item[c])
            );
            if (foundIdx >= 0) {
              if (opOptions?.ignoreDuplicates) {
                continue;
              }
              store[foundIdx] = { ...store[foundIdx], ...item };
              saved.push({ ...store[foundIdx] });
            } else {
              const nextRow = {
                id: item.id || `${tableName}_${store.length + 1}`,
                created_at: item.created_at || new Date().toISOString(),
                ...item,
              };
              store.push(nextRow);
              saved.push({ ...nextRow });
            }
          }
          return {
            data: singleMode ? saved[0] || null : saved,
            error: null,
          };
        }

        let matched = store.filter((r) => filters.every((fn) => fn(r)));
        if (orderSpec) {
          const { col, ascending } = orderSpec;
          matched = [...matched].sort((a, b) => {
            const av = resolveCol(a, col) ?? '';
            const bv = resolveCol(b, col) ?? '';
            if (av === bv) return 0;
            return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
          });
        }

        if (opType === 'update') {
          const sliced = matched.slice(0, limitCount);
          const updated = [];
          for (const target of sliced) {
            Object.assign(target, opPayload);
            updated.push({ ...target });
          }
          return {
            data: singleMode ? updated[0] || null : updated,
            error: null,
          };
        }

        if (opType === 'delete') {
          const toDelete = new Set(matched.slice(0, limitCount));
          const deleted = [];
          for (let i = store.length - 1; i >= 0; i -= 1) {
            if (toDelete.has(store[i])) {
              deleted.unshift({ ...store[i] });
              store.splice(i, 1);
            }
          }
          return {
            data: singleMode ? deleted[0] || null : deleted,
            error: null,
          };
        }

        const totalMatched = matched.length;
        const sliced = matched.slice(0, limitCount).map((r) => ({ ...r }));
        if (headOnly) {
          return { data: null, count: totalMatched, error: null };
        }
        return {
          data: singleMode ? sliced[0] || null : sliced,
          ...(wantCount ? { count: totalMatched } : {}),
          error: null,
        };
      };

      const builder = {
        select(_cols, opts) {
          if (opts?.head) headOnly = true;
          if (opts?.count) wantCount = true;
          return builder;
        },
        insert(payload) {
          opType = 'insert';
          opPayload = payload;
          return builder;
        },
        upsert(payload, opts = {}) {
          opType = 'upsert';
          opPayload = payload;
          opOptions = opts;
          return builder;
        },
        update(payload) {
          opType = 'update';
          opPayload = payload;
          return builder;
        },
        delete() {
          opType = 'delete';
          return builder;
        },
        eq(col, val) {
          filters.push((r) => resolveCol(r, col) === val);
          return builder;
        },
        neq(col, val) {
          filters.push((r) => resolveCol(r, col) !== val);
          return builder;
        },
        is(col, val) {
          filters.push((r) => (resolveCol(r, col) ?? null) === val);
          return builder;
        },
        not(col, op, val) {
          if (op === 'is') {
            filters.push((r) => (resolveCol(r, col) ?? null) !== val);
          } else {
            filters.push((r) => resolveCol(r, col) !== val);
          }
          return builder;
        },
        in(col, list) {
          const set = new Set(Array.isArray(list) ? list : []);
          filters.push((r) => set.has(resolveCol(r, col)));
          return builder;
        },
        like(col, pattern) {
          const sqlPattern = String(pattern || '');
          let regexBody = '';
          for (let i = 0; i < sqlPattern.length; i += 1) {
            const ch = sqlPattern[i];
            if (ch === '\\' && i + 1 < sqlPattern.length) {
              regexBody += sqlPattern[i + 1].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
              i += 1;
            } else if (ch === '%') {
              regexBody += '.*';
            } else if (ch === '_') {
              regexBody += '.';
            } else {
              regexBody += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
            }
          }
          const re = new RegExp(`^${regexBody}$`);
          filters.push((r) => re.test(String(resolveCol(r, col) ?? '')));
          return builder;
        },
        ilike(col, pattern) {
          const sqlPattern = String(pattern || '');
          let regexBody = '';
          for (let i = 0; i < sqlPattern.length; i += 1) {
            const ch = sqlPattern[i];
            if (ch === '\\' && i + 1 < sqlPattern.length) {
              const next = sqlPattern[i + 1];
              regexBody += next.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
              i += 1;
            } else if (ch === '%') {
              regexBody += '.*';
            } else if (ch === '_') {
              regexBody += '.';
            } else {
              regexBody += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
            }
          }
          const re = new RegExp(`^${regexBody}$`, 'i');
          filters.push((r) => re.test(String(resolveCol(r, col) ?? '')));
          return builder;
        },
        or(expr) {
          const clauses = String(expr || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const matchClause = (r, clause) => {
            const parts = clause.split('.');
            if (parts.length < 3) return false;
            const col = parts[0];
            const op = parts[1];
            const val = parts.slice(2).join('.');
            const cell = resolveCol(r, col);
            if (op === 'eq') return String(cell ?? '') === val;
            if (op === 'ilike') {
              let regexBody = '';
              for (let i = 0; i < val.length; i += 1) {
                const ch = val[i];
                if (ch === '\\' && i + 1 < val.length) {
                  regexBody += val[i + 1].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
                  i += 1;
                } else if (ch === '%') {
                  regexBody += '.*';
                } else if (ch === '_') {
                  regexBody += '.';
                } else {
                  regexBody += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
                }
              }
              return new RegExp(`^${regexBody}$`, 'i').test(String(cell ?? ''));
            }
            return false;
          };
          filters.push((r) => clauses.some((c) => matchClause(r, c)));
          return builder;
        },
        gte(col, val) {
          filters.push((r) => {
            const v = resolveCol(r, col);
            return v !== null && v >= val;
          });
          return builder;
        },
        lte(col, val) {
          filters.push((r) => {
            const v = resolveCol(r, col);
            return v !== null && v <= val;
          });
          return builder;
        },
        order(col, { ascending = true } = {}) {
          orderSpec = { col, ascending };
          return builder;
        },
        limit(n) {
          limitCount = Number(n);
          return builder;
        },
        maybeSingle() {
          singleMode = 'maybeSingle';
          return builder;
        },
        single() {
          singleMode = 'single';
          return builder;
        },
        then(onFulfilled, onRejected) {
          return Promise.resolve().then(execute).then(onFulfilled, onRejected);
        },
      };
      return builder;
    },
  };
}

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    headersSent: false,
    body: null,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    getHeader(k) {
      return headers[k.toLowerCase()];
    },
    removeHeader(k) {
      delete headers[k.toLowerCase()];
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.headersSent = true;
      res.body = payload;
      return res;
    },
    send(payload) {
      res.headersSent = true;
      res.body = payload;
      return res;
    },
    end(payload) {
      res.headersSent = true;
      if (payload !== undefined) res.body = payload;
      return res;
    },
  };
  return res;
}

function loadTranspiledModule(relPath, customMocks = {}, cache = new Map()) {
  if (cache.has(relPath)) return cache.get(relPath);
  const absPath = path.join(ROOT, relPath);
  if (relPath.endsWith('.json')) {
    const parsedJson = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    cache.set(relPath, parsedJson);
    return parsedJson;
  }

  const ts = require('typescript');
  const React = require('react');
  const baseDir = path.dirname(absPath);
  const src = fs.readFileSync(absPath, 'utf8');
  const virtualFileName = /\.(?:jsx|tsx)$/.test(relPath)
    ? relPath.replace(/\.jsx$/, '.tsx')
    : `${relPath.replace(/\.[cm]?[jt]s$/, '')}.tsx`;
  const transpiled = ts.transpileModule(src, {
    fileName: virtualFileName,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const errors = (transpiled.diagnostics || []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  );
  assert.equal(
    errors.length,
    0,
    `${relPath} failed TypeScript/JSX parse: ${errors.map((e) => e.messageText).join('; ')}`
  );

  const mod = { exports: {} };
  cache.set(relPath, mod.exports);

  const customRequire = (spec) => {
    if (customMocks.modules && Object.prototype.hasOwnProperty.call(customMocks.modules, spec)) {
      return customMocks.modules[spec];
    }
    for (const [key, val] of Object.entries(customMocks.modules || {})) {
      if (spec === key || spec.endsWith(`/${key}`) || spec.endsWith(key)) return val;
    }
    if (spec === 'node:crypto' || spec === 'crypto') return crypto;
    if (spec === 'react' || spec === 'react/jsx-runtime') return require(spec);
    if (spec === 'next/link') {
      return {
        __esModule: true,
        default: ({ href, children, prefetch: _p, ...rest }) =>
          React.createElement('a', { href: String(href || ''), ...rest }, children),
      };
    }
    if (spec === 'next/head') {
      return {
        __esModule: true,
        default: ({ children }) => React.createElement(React.Fragment, null, children),
      };
    }
    if (spec === 'next/router') {
      return {
        useRouter: () =>
          customMocks.router || {
            isReady: true,
            pathname: '/',
            asPath: '/',
            query: {},
            replace: () => {},
            push: () => {},
          },
      };
    }
    if (spec.endsWith('.module.css') || spec.endsWith('.css')) {
      return new Proxy({}, { get: (_t, prop) => String(prop) });
    }
    if (spec.startsWith('.')) {
      const resolvedBase = path.resolve(baseDir, spec);
      const candidates = [
        resolvedBase,
        `${resolvedBase}.js`,
        `${resolvedBase}.jsx`,
        `${resolvedBase}.mjs`,
        `${resolvedBase}.ts`,
        `${resolvedBase}.tsx`,
        `${resolvedBase}.json`,
        path.join(resolvedBase, 'index.js'),
        path.join(resolvedBase, 'index.mjs'),
      ];
      const hit = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
      if (hit) {
        const relChild = path.relative(ROOT, hit);
        if (relChild === 'src/lib/growth/pokerLeadEngine.mjs') return pokerLeadEngine;
        if (relChild === 'src/lib/growth/growthEventLifecycle.server.mjs') return lifecycle;
        if (relChild === 'src/lib/growth/autonomousLeadScraper.server.mjs') return scraper;
        if (relChild === 'src/lib/growth/outreachIdentity.mjs') return outreachIdentity;
        return loadTranspiledModule(relChild, customMocks, cache);
      }
    }
    return require(spec);
  };

  const fn = new Function(
    'module',
    'exports',
    'require',
    'process',
    'fetch',
    '__filename',
    '__dirname',
    transpiled.outputText
  );
  fn(
    mod,
    mod.exports,
    customRequire,
    customMocks.process || process,
    customMocks.fetch || globalThis.fetch,
    absPath,
    baseDir
  );
  cache.set(relPath, mod.exports);
  return mod.exports;
}

test('#219: /embed/clock/[code] SSR renders steel/cyan palette (zero green), next.config rewrites exist, live-floor.js accepts data-clock-code -> /table-scan/<CODE>, and /join/[code] redirects table/clock codes', async () => {
  const React = require('react');
  const ReactDOMServer = require('react-dom/server');

  // 1. /embed/clock/[code] renders sample floor & live DB floor with zero green colors and zero X-Frame-Options
  const embedClockSrc = read('pages/embed/clock/[code].js');
  const isGreen = (r, g, b) => g > 70 && g > r * 1.25 && g > b * 1.12;
  for (const [hex, h] of embedClockSrc.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const v = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
    assert.ok(!isGreen(r, g, b), `pages/embed/clock/[code].js must not use green color: ${hex}`);
  }

  const embedDb = createInMemorySupabase({
    growth_live_clocks: [
      {
        table_code: 'ATX-777',
        vertical: 'poker_clubs',
        event_title: 'Austin Deepstack Main',
        current_level: 3,
        remaining_seconds: 945,
        is_paused: true,
        max_seats: 18,
      },
    ],
    growth_captured_leads: [
      {
        id: 'p1',
        parent_table_code: 'ATX-777',
        display_name: 'Marcus Rivera',
        seat_status: 'confirmed',
        assigned_table_number: 2,
        assigned_seat_number: 4,
        preferred_game: 'NLH',
      },
    ],
  });

  const embedMod = loadTranspiledModule('pages/embed/clock/[code].js', {
    modules: {
      'apiSupabase.js': { getServiceSupabase: () => embedDb },
      'edgeCacheHeaders.mjs': {
        setPublicSeoHtmlCache: (res) => res.setHeader('Cache-Control', 'public, s-maxage=15'),
      },
    },
  });

  const sampleSnapshot = await embedMod.loadEmbedClockFloorSnapshot(null, 'HG-LIVE01');
  assert.equal(sampleSnapshot.isSampleFloor, true);
  assert.equal(sampleSnapshot.code, 'HG-LIVE01');

  const liveSnapshot = await embedMod.loadEmbedClockFloorSnapshot(embedDb, 'atx-777');
  assert.equal(liveSnapshot.isSampleFloor, false);
  assert.equal(liveSnapshot.code, 'ATX-777');
  assert.equal(liveSnapshot.eventTitle, 'Austin Deepstack Main');
  assert.equal(liveSnapshot.roster[0].label, 'M. Rivera');

  const mockEmbedRes = createMockRes();
  mockEmbedRes.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const ssrOut = await embedMod.getServerSideProps({
    params: { code: 'HG-LIVE01' },
    query: { mode: 'split', theme: 'dark' },
    res: mockEmbedRes,
  });
  assert.equal(mockEmbedRes.getHeader('x-frame-options'), undefined);
  assert.equal(mockEmbedRes.getHeader('x-robots-tag'), 'noindex, follow');

  const html = ReactDOMServer.renderToStaticMarkup(
    React.createElement(embedMod.default, ssrOut.props)
  );
  assert.ok(html.includes('Join Waitlist / Seat Status'));
  assert.ok(html.includes('/table-scan/HG-LIVE01'));

  // 2. Zero-rewrite page aliases serve /embed/blind-clock & /embed/charity-thermometer while keeping next.config.js <= 695 source: routes
  assert.match(read('pages/embed/blind-clock.js'), /from\s+'\.\/home-game-clock'/);
  assert.match(read('pages/embed/charity-thermometer.js'), /from\s+'\.\/charity-calculator'/);
  const nextCfgSrc = read('next.config.js');
  const sourceEntryCount = (nextCfgSrc.match(/source:\s*['"]/g) || []).length;
  assert.ok(sourceEntryCount <= 695, `next.config.js source: budget exceeded (${sourceEntryCount} > 695)`);

  // 3. public/embed/live-floor.js accepts BOTH data-clock and data-clock-code and links to /table-scan/<CODE>
  const widgetCode = read('public/embed/live-floor.js');
  assert.doesNotMatch(widgetCode, /#10b981|#34d399/i);
  const sandbox = {};
  vm.runInNewContext(widgetCode, sandbox);
  const api = sandbox.SmarterPokerLiveFloorEmbed;

  const createNode = (tag) => ({
    tagName: String(tag).toUpperCase(),
    attrs: {},
    children: [],
    textContent: '',
    parentNode: null,
    nextSibling: null,
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    },
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
    },
    appendChild(c) {
      c.parentNode = this;
      this.children.push(c);
      return c;
    },
    insertBefore(c) {
      c.parentNode = this;
      this.children.push(c);
      return c;
    },
    attachShadow() {
      const sr = createNode('#shadow-root');
      this.shadowRoot = sr;
      return sr;
    },
  });

  const parentDiv = createNode('div');
  const scriptEl = createNode('script');
  scriptEl.setAttribute('src', 'https://smarter.poker/embed/live-floor.js');
  scriptEl.setAttribute('data-clock-code', 'k7m9p2');
  parentDiv.appendChild(scriptEl);
  const mounted = api.mountScriptTag(scriptEl, { createElement: createNode });
  assert.equal(mounted.model.code, 'K7M9P2');
  assert.equal(
    mounted.model.joinWaitlistUrl,
    'https://smarter.poker/table-scan/K7M9P2?utm_source=external_live_floor_widget&utm_medium=embed'
  );

  // 4. pages/join/[code].js redirects growth table codes and 6-char live clock codes to /table-scan/<CODE>
  const joinDb = createInMemorySupabase({
    growth_live_clocks: [{ table_code: 'K7M9P2', vertical: 'home_games' }],
  });
  const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sr-test-join';
  try {
    const joinMod = loadTranspiledModule('pages/join/[code].js', {
      modules: {
        'apiSupabase.js': { getServiceSupabase: () => joinDb },
        signupReferralBinding: {
          resolveSignupReferralCode: async (c) =>
            c === 'SP-CREW99' ? { alias: 'CrewPlayer', code: 'SP-CREW99' } : null,
          bindSignupReferral: async (_req, _res, c) =>
            c === 'SP-CREW99' ? { alias: 'CrewPlayer', code: 'SP-CREW99' } : null,
          signupHrefForBinding: () => '/auth/signup?ref=SP-CREW99',
        },
        clubInvite: { isLinkPreviewBot: () => false },
      },
    });

    const personalRes = await joinMod.getServerSideProps({
      params: { code: 'SP-CREW99' },
      req: { headers: {} },
      res: createMockRes(),
    });
    assert.equal(personalRes.props.alias, 'CrewPlayer');

    const tableRedirect = await joinMod.getServerSideProps({
      params: { code: 'hg-234567' },
      req: { headers: {} },
      res: createMockRes(),
    });
    assert.deepEqual(tableRedirect, {
      redirect: { destination: '/table-scan/HG-234567', permanent: false },
    });

    const sixCharRedirect = await joinMod.getServerSideProps({
      params: { code: 'k7m9p2' },
      req: { headers: {} },
      res: createMockRes(),
    });
    assert.deepEqual(sixCharRedirect, {
      redirect: { destination: '/table-scan/K7M9P2', permanent: false },
    });

    const unknownRes = await joinMod.getServerSideProps({
      params: { code: 'ZZ9999' },
      req: { headers: {} },
      res: createMockRes(),
    });
    assert.deepEqual(unknownRes, { notFound: true });
  } finally {
    if (savedKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey;
  }
});

test('#220: twilio-inbound & growth-sms-inbound unify 6-char clock provisioning, 6-char JOIN/OUT, B2B lead upsert, and enforce AUTO_REPLIES_APPROVED === false', async () => {
  const authToken = 'twilio-p20-secret';
  const savedAuth = process.env.TWILIO_AUTH_TOKEN;
  process.env.TWILIO_AUTH_TOKEN = authToken;

  try {
    const db = createInMemorySupabase({
      growth_auto_outreach_queue: [
        {
          id: 'q-b2b-1',
          prospect_phone: '+15127314499',
          organization_name: 'Alamo Card Club',
          vertical: 'poker_clubs',
          outreach_status: 'touch1_sent',
          metadata: {},
        },
      ],
    });

    const twilioMod = loadTranspiledModule('pages/api/webhooks/twilio-inbound.js', {
      fetch: async () => Response.json({ id: 'mock' }),
      modules: {
        supabaseServerClient: { createClient: () => db },
      },
    });
    const growthSmsMod = loadTranspiledModule('pages/api/webhooks/growth-sms-inbound.js', {
      fetch: async () => Response.json({ id: 'mock' }),
      modules: {
        'apiSupabase.js': { getServiceSupabase: () => db },
        'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: 30, read: 120 } },
        'apiErrorHandler.js': { reportApiError: () => {} },
      },
    });

    const postTwilio = async (url, handler, params) => {
      const sig = computeTwilioSignature(authToken, url, params);
      const req = {
        method: 'POST',
        headers: {
          host: 'smarter.poker',
          'x-forwarded-proto': 'https',
          'x-twilio-signature': sig,
        },
        body: params,
        socket: { remoteAddress: '127.0.0.1' },
      };
      const res = createMockRes();
      await handler(req, res);
      return res;
    };

    // 1. CHARITY ROTARY26 on twilio-inbound provisions real 6-char live charity clock with /table-scan/<CODE>
    const charityRes = await postTwilio(
      'https://smarter.poker/api/webhooks/twilio-inbound',
      twilioMod.default,
      { From: '+15127314411', Body: 'CHARITY ROTARY26' }
    );
    assert.equal(charityRes.statusCode, 200);
    const codeMatch = /https:\/\/smarter\.poker\/table-scan\/([A-Z0-9]{6})/.exec(charityRes.body);
    assert.ok(codeMatch, `Expected 6-char /table-scan/<CODE> in TwiML: ${charityRes.body}`);
    const charityClockCode = codeMatch[1];
    assert.ok(
      db.tables.growth_live_clocks.some(
        (c) => c.table_code === charityClockCode && c.vertical === 'charities'
      )
    );

    // 2. JOIN <6-char> on twilio-inbound AND OUT <6-char> on growth-sms-inbound
    const join6Res = await postTwilio(
      'https://smarter.poker/api/webhooks/twilio-inbound',
      twilioMod.default,
      { From: '+15127314422', Body: `JOIN ${charityClockCode}` }
    );
    assert.equal(join6Res.statusCode, 200);
    assert.match(join6Res.body, /Seat checked in/i);
    assert.ok(
      db.tables.growth_captured_leads.some(
        (l) => l.parent_table_code === charityClockCode && l.seat_status === 'confirmed'
      )
    );

    const out6Res = await postTwilio(
      'https://smarter.poker/api/webhooks/growth-sms-inbound',
      growthSmsMod.default,
      { From: '+15127314422', Body: `OUT ${charityClockCode}` }
    );
    assert.equal(out6Res.statusCode, 200);
    assert.match(out6Res.body, /Seat released/i);
    assert.ok(
      db.tables.growth_captured_leads.some(
        (l) => l.parent_table_code === charityClockCode && l.seat_status === 'declined'
      )
    );

    // 3. B2B keyword (JAQK) on growth-sms-inbound upserts growth_captured_leads
    const jaqkRes = await postTwilio(
      'https://smarter.poker/api/webhooks/growth-sms-inbound',
      growthSmsMod.default,
      { From: '+15127314488', Body: 'JAQK' }
    );
    assert.equal(jaqkRes.statusCode, 200);
    const jaqkLead = db.tables.growth_captured_leads.find(
      (l) => l.phone_e164 === '+15127314488' && l.vertical === 'poker_clubs'
    );
    assert.ok(jaqkLead, 'growth-sms-inbound must upsert growth_captured_leads on B2B keyword');
    assert.equal(jaqkLead.tool_config.b2bSmsKeyword, 'JAQK');

    // 4. Governance gate: AUTO_REPLIES_APPROVED === false blocks automatic B2B closer SMS reply on twilio-inbound
    assert.equal(outreachIdentity.AUTO_REPLIES_APPROVED, false);
    const closerRes = await postTwilio(
      'https://smarter.poker/api/webhooks/twilio-inbound',
      twilioMod.default,
      { From: '+15127314499', Body: 'How much does it cost per month for 15 tables?' }
    );
    assert.equal(closerRes.statusCode, 200);
    assert.equal(
      closerRes.body,
      '<?xml version="1.0" encoding="UTF-8"?><Response></Response>',
      'twilio-inbound must NOT send an automatic B2B SMS reply when AUTO_REPLIES_APPROVED === false'
    );
    assert.equal(db.tables.growth_auto_outreach_queue[0].outreach_status, 'replied');
    assert.ok(db.tables.growth_auto_outreach_queue[0].smart_reply_draft);
  } finally {
    if (savedAuth === undefined) delete process.env.TWILIO_AUTH_TOKEN;
    else process.env.TWILIO_AUTH_TOKEN = savedAuth;
  }
});

test('#221: growth-ingest & upsertScrapedLeadAndEnqueueOutreach preserve all Phase 14-19 fields, block excluded directory hygiene from outreach queue, and persist multi-channel non-email leads', async () => {
  const savedSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron-p20-secret';

  try {
    const db = createInMemorySupabase();
    const remindersMod = loadTranspiledModule('pages/api/cron/live-reminders.js', {
      modules: {
        '@supabase/supabase-js': { createClient: () => db },
        cronHealth: { withCronHealth: (_name, fn) => fn },
        notify: { notify: async () => {} },
        'taskReminders.mjs': { runTaskReminders: async () => ({}) },
        'comebackNudges.mjs': { runComebackNudges: async () => ({}) },
        'replyProbe.mjs': { runReplyProbe: async () => ({ state: 'healthy' }) },
        'outreachLetters.server.mjs': { sendApprovedLetters: async () => ({}) },
      },
    });

    const req = {
      method: 'POST',
      query: { mode: 'growth-ingest' },
      headers: { authorization: 'Bearer cron-p20-secret' },
      body: {
        leads: [
          // 1. Active ES multi-venue lead with full Phase 14-19 metadata + international E.164
          {
            author_handle: 'u/pokernews_bot',
            resolved_org_name: 'Club De Poker Monterrey',
            source_type: 'poker_venue_website',
            vertical: 'poker_clubs',
            platform: 'reddit',
            locale_preference: 'es',
            raw_text: 'Torneo de poker en vivo con 18 mesas y lista de espera en Monterrey.',
            post_url: 'https://reddit.com/r/poker/comments/mty01',
            extracted_email: 'torneos@clubpokermty.mx',
            extracted_website: 'https://clubpokermty.mx',
            phone_e164: '+528112345678',
            directory_hygiene_status: 'active',
            exclude_from_outreach: false,
            evidence_snippet: 'Torneos diarios: torneos@clubpokermty.mx - Director de Sala',
            evidence_source_url: 'https://clubpokermty.mx/contacto',
            domain_confidence_tier: 'A+',
            operator_group_key: 'grupo-mty-poker',
            venue_rollup_count: 3,
            is_multi_venue_operator: true,
            multi_venue_pitch_hook: 'Unified 3-room flat-rate floor roll-up',
            localized_outreach_draft: 'Hola equipo de Club De Poker Monterrey',
            preview_url: 'https://smarter.poker/preview/club-de-poker-monterrey',
            peak_crunch_trigger: 'series_gtd',
            operational_hook_line: '4-Hour LAN Offline Continuity Relay',
            switch_intent: true,
            competitor_mentioned: 'Bravo',
            buying_window_tier: 3,
            days_until_event: 28,
            event_kickoff_date: '2027-02-01',
            prospect_timezone: 'America/Monterrey',
            roi_calculator_url: 'https://smarter.poker/club-commander/poker-room-roi-calculator',
            club_jaqk_demo_url: 'https://smarter.poker/commander/demo',
            instagram_handle: '@clubpokermty',
            whale_preview_mp4: 'https://smarter.poker/videos/jaqk-walkthrough.mp4',
            whale_preview_gif: 'https://smarter.poker/images/jaqk-walkthrough.gif',
          },
          // 2. Nonprofit with native EIN/revenue BUT permanently_closed -> saved in captured_leads, NEVER queued!
          {
            author_handle: 'charity_ news_desk',
            resolved_org_name: 'Sunset Rotary Charity Gala',
            vertical: 'charities',
            platform: 'web',
            raw_text: 'Annual charity poker tournament fundraiser benefiting local youth scholarships.',
            post_url: 'https://sunsetrotarygala.org/poker-2026',
            extracted_email: 'poker@sunsetrotarygala.org',
            extracted_website: 'https://sunsetrotarygala.org',
            directory_hygiene_status: 'permanently_closed',
            exclude_from_outreach: true,
            nonprofit_ein: '74-1234567',
            nonprofit_revenue_dollars: 850000,
          },
          // 3. Multi-channel lead WITHOUT email (contact form + Facebook + international phone) -> persisted to growth_captured_leads, NOT queued
          {
            author_handle: 'sp_cardhouse_ig',
            resolved_org_name: 'Clube De Poker Paulista',
            vertical: 'poker_clubs',
            platform: 'instagram',
            locale_preference: 'pt',
            raw_text: 'Mesa de poker cash game e torneio semanal em Sao Paulo.',
            post_url: 'https://instagram.com/p/paulista99',
            extracted_website: 'https://clubepokerpaulista.com.br',
            contact_form_url: 'https://clubepokerpaulista.com.br/contato',
            facebook_url: 'https://facebook.com/clubepokerpaulista',
            phone_e164: '+5511998765432',
          },
        ],
      },
    };

    const res = createMockRes();
    await remindersMod.default(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ingestedCount, 3);

    // Verify native nonprofit_ein & nonprofit_revenue_dollars on growth_social_leads
    const rotarySocial = db.tables.growth_social_leads.find(
      (r) => r.nonprofit_ein === '74-1234567'
    );
    assert.ok(rotarySocial, 'nonprofit_ein must be persisted on growth_social_leads');
    assert.equal(rotarySocial.nonprofit_revenue_dollars, 850000);

    // Only Lead #1 may enter growth_auto_outreach_queue (Lead #2 is permanently_closed, Lead #3 has no email)
    assert.equal(db.tables.growth_auto_outreach_queue.length, 1);
    const queuedMty = db.tables.growth_auto_outreach_queue[0];
    assert.equal(queuedMty.organization_name, 'Club De Poker Monterrey');
    assert.equal(queuedMty.source_type, 'poker_venue_website');
    assert.equal(queuedMty.prospect_phone, '+528112345678');
    assert.equal(queuedMty.prospect_timezone, 'America/Monterrey');
    assert.equal(queuedMty.metadata.domEvidence.confidenceTier, 'A+');
    assert.match(queuedMty.metadata.domEvidence.snippet, /torneos@clubpokermty\.mx/);
    assert.equal(queuedMty.metadata.operatorGroupKey, 'grupo-mty-poker');
    assert.equal(queuedMty.metadata.venueRollupCount, 3);
    assert.equal(queuedMty.metadata.isMultiVenueOperator, true);
    assert.equal(queuedMty.metadata.buyingWindowTier, 3);
    assert.equal(queuedMty.metadata.competitorMentioned, 'Bravo');

    // Verify captured lead #1 language === 'es'
    const capMty = db.tables.growth_captured_leads.find(
      (c) => c.email === 'torneos@clubpokermty.mx'
    );
    assert.equal(capMty.language, 'es');
    assert.equal(capMty.organization_name, 'Club De Poker Monterrey');
    assert.equal(capMty.event_date, '2027-02-01');

    // Verify captured lead #2 persisted directoryHygieneStatus & was excluded from outreach queue
    const capRotary = db.tables.growth_captured_leads.find(
      (c) => c.email === 'poker@sunsetrotarygala.org'
    );
    assert.ok(capRotary);
    assert.equal(capRotary.tool_config.directoryHygieneStatus, 'permanently_closed');
    assert.equal(capRotary.tool_config.excludeFromOutreach, true);

    // Verify multi-channel lead #3 persisted with deterministic multichannel:<slug> contact_key
    const capPaulista = db.tables.growth_captured_leads.find(
      (c) => c.organization_name === 'Clube De Poker Paulista'
    );
    assert.ok(capPaulista, 'form/FB/phone-only multi-channel lead must be persisted in growth_captured_leads');
    assert.match(capPaulista.contact_key, /^multichannel:clube-de-poker-paulista-/);
    assert.equal(capPaulista.language, 'pt');
    assert.equal(capPaulista.phone_e164, '+5511998765432');
    assert.equal(capPaulista.tool_config.contactFormUrl, 'https://clubepokerpaulista.com.br/contato');
  } finally {
    if (savedSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = savedSecret;
  }
});

test('#222: Player-to-Host 4K Clock Bounty chain (?ref_player handle/UUID -> capture.js -> table-scan.js auto-qualifies on 6th check-in + idempotent bounty receipt)', async () => {
  for (const clientFile of [
    'src/components/growth/clients/HomeGameStartClient.jsx',
    'src/components/growth/clients/BarLeagueStartClient.jsx',
    'src/components/growth/clients/CharityPokerStartClient.jsx',
    'src/components/growth/clients/PokerClubStartClient.jsx',
  ]) {
    const src = read(clientFile);
    assert.ok(src.includes('router.query.ref_player'), `${clientFile} must read router.query.ref_player`);
    assert.ok(src.includes('router.query.ref_handle'), `${clientFile} must read router.query.ref_handle`);
  }
  assert.ok(read('src/components/growth/GrowthFastUnlockBar.jsx').includes("sp.get('ref_player')"));

  const referrerUuid = '22222222-3333-4444-8555-666666666666';
  const db = createInMemorySupabase({
    profiles: [
      {
        id: referrerUuid,
        username: 'GrinderMike',
        display_name: 'Mike The Grinder',
        email: 'mike@player.test',
        phone: '+15125550099',
      },
    ],
  });

  const captureMod = loadTranspiledModule('pages/api/growth/capture.js', {
    modules: {
      'apiSupabase.js': { getServiceSupabase: () => db },
      'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: 30, read: 120 } },
      'apiErrorHandler.js': { reportApiError: () => {} },
      'growthReceiptDelivery.server.mjs': { sendGrowthCaptureReceipt: async () => ({ ok: true }) },
      'indexingService.mjs': { submitToIndexNow: async () => ({ ok: true }) },
    },
  });

  // Generic placeholder ref_player must be ignored
  assert.equal(
    captureMod.extractCaptureRefPlayerAndHandle({ ref_player: 'guest', landingPath: '/start/home-game?ref_player=anonymous' }).refPlayer,
    null
  );
  // Real handle in landingPath query string is extracted
  assert.equal(
    captureMod.extractCaptureRefPlayerAndHandle({ landingPath: '/start/home-game?ref_player=grindermike' }).refPlayer,
    'grindermike'
  );

  // Step 1 host capture via ?ref_player=grindermike (handle, case-insensitive!)
  const capRes = createMockRes();
  await captureMod.default(
    {
      method: 'POST',
      headers: {},
      body: {
        step: 1,
        vertical: 'home_games',
        roleType: 'host',
        email: 'fridayhost@austinpoker.test',
        organizationName: 'Friday Garage Holdem',
        landingPath: '/start/home-game?ref_player=grindermike',
        elapsedMs: 3200,
      },
      socket: { remoteAddress: '127.0.0.1' },
    },
    capRes
  );
  assert.equal(capRes.statusCode, 200);
  const hostCode = capRes.body.tableCode;
  const savedHost = db.tables.growth_captured_leads.find((r) => r.table_code === hostCode);
  assert.equal(savedHost.tool_config.ref_player, 'grindermike');
  assert.equal(savedHost.source_ref_code, 'ref_player:grindermike');

  db.tables.growth_live_clocks.push({ table_code: hostCode, vertical: 'home_games', max_seats: 9 });

  const tableScanMod = loadTranspiledModule('pages/api/growth/table-scan.js', {
    modules: {
      'apiSupabase.js': { getServiceSupabase: () => db },
      'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: 30, read: 120 } },
      'apiErrorHandler.js': { reportApiError: () => {} },
      'web-push.js': { vapidConfig: () => ({ publicKey: null }) },
    },
  });

  // Check in 5 players -> not yet verified; 6th player check-in -> auto-qualifies & writes reward receipt!
  for (let i = 1; i <= 6; i += 1) {
    const scanRes = createMockRes();
    await tableScanMod.default(
      {
        method: 'POST',
        headers: {},
        body: {
          code: hostCode,
          phone: `+1512555700${i}`,
          displayName: `Player ${i}`,
          smsOptIn: true,
          elapsedMs: 2500,
        },
        socket: { remoteAddress: '127.0.0.1' },
      },
      scanRes
    );
    assert.equal(scanRes.statusCode, 200);
    const updatedHost = db.tables.growth_captured_leads.find((r) => r.id === savedHost.id);
    if (i < 6) {
      assert.equal(updatedHost.tool_config.playerHostBountyVerifiedAt, undefined);
    } else {
      assert.ok(
        updatedHost.tool_config.playerHostBountyVerifiedAt,
        '6th check-in on table-scan.js must auto-verify player-to-host bounty'
      );
      assert.equal(updatedHost.tool_config.playerHostBountyReferrerId, referrerUuid);
    }
  }

  const rewardKey = `host_bounty_reward:${referrerUuid}:${hostCode}`;
  const rewardRows = db.tables.growth_captured_leads.filter((r) => r.contact_key === rewardKey);
  assert.equal(rewardRows.length, 1);
  assert.equal(rewardRows[0].vertical, 'online_players');
  assert.equal(rewardRows[0].tool_config.bountyCredited, true);
  assert.equal(rewardRows[0].tool_config.distinctCheckIns, 6);

  // Re-verifying by UUID is idempotent and does not duplicate the reward row
  const secondVerify = await lifecycle.verifyPlayerToHostClockBounty(db, {
    referringUserId: referrerUuid,
    tableCode: hostCode,
  });
  assert.equal(secondVerify.qualified, true);
  assert.equal(secondVerify.alreadyVerified, true);
  assert.equal(
    db.tables.growth_captured_leads.filter((r) => r.contact_key === rewardKey).length,
    1
  );
});

test('#223: clock-sync preserves sponsor id & custom tier, CharityPokerStartClient parses initial 4K TV sponsors, and dispatchPostGalaSaveTheDateRecaps sends idempotent +18h recap', async () => {
  const clockSyncMod = loadTranspiledModule('pages/api/growth/clock-sync.js', {
    modules: {
      'apiSupabase.js': { getServiceSupabase: () => createInMemorySupabase() },
      'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { write: 30, read: 120 } },
      'apiErrorHandler.js': { reportApiError: () => {} },
    },
  });

  const sanitized = clockSyncMod.sanitizeSponsorBanners([
    {
      id: 'sp_gala_title',
      name: 'Lone Star Steakhouse',
      tier: 'Title Gala Sponsor',
      tagline: 'Official Dinner Partner',
      tableNumber: 1,
    },
    {
      id: 'sp_bev_2',
      businessName: 'Hill Country Brewing',
      tier: 'Beverage / Dinner Sponsor',
      tagline: 'Craft Tasting Lounge',
      tableNumber: 2,
    },
  ]);
  assert.equal(sanitized.length, 2);
  assert.equal(sanitized[0].id, 'sp_gala_title');
  assert.equal(sanitized[0].tier, 'Title Gala Sponsor');
  assert.equal(sanitized[0].name, 'Lone Star Steakhouse');
  assert.equal(sanitized[1].tier, 'Beverage / Dinner Sponsor');

  const tvMod = loadTranspiledModule('src/components/growth/clients/TvSpectatorClient.jsx', {
    modules: {
      supabase: { supabase: {} },
    },
  });
  assert.equal(tvMod.normalizeTvSponsorItem(sanitized[0], 0).tier, 'Title Gala Sponsor');
  assert.equal(tvMod.normalizeTvSponsorItem(sanitized[1], 1).tier, 'Beverage / Dinner Sponsor');

  const charityClientMod = loadTranspiledModule(
    'src/components/growth/clients/CharityPokerStartClient.jsx'
  );
  const parsedInit = charityClientMod.parseInitialTableSponsorsText(
    'Lone Star Steakhouse | Title Gala Sponsor | Official Dinner Partner\nAustin Tech | Final Table Sponsor | Trophy Partner'
  );
  assert.equal(parsedInit.length, 2);
  assert.equal(parsedInit[0].tier, 'Title Gala Sponsor');
  assert.equal(parsedInit[1].tier, 'Final Table Sponsor');

  // +18h Post-Gala Save-The-Date Recap (opted-in charity only, never cold scraped, RFC 8058 + postal address)
  const sentEmails = [];
  const savedResend = process.env.RESEND_API_KEY;
  process.env.RESEND_API_KEY = 're_p20_test';
  try {
    const galaDb = createInMemorySupabase({
      growth_captured_leads: [
        // Eligible opted-in charity event completed +20h ago
        {
          id: 'gala-host-1',
          table_code: 'CH-GALA99',
          vertical: 'charities',
          role_type: 'charity_organizer',
          email: 'director@austinrotary.org',
          contact_key: 'email:director@austinrotary.org',
          display_name: 'Sarah Jenkins',
          organization_name: 'Austin Rotary Foundation',
          state: 'TX',
          online_opt_in: true,
          event_date: '2026-12-30',
          tool_config: {
            sponsorBanners: parsedInit,
          },
        },
        // Scraped cold charity lead -> MUST NEVER receive post-gala drip
        {
          id: 'gala-scraped-cold',
          table_code: 'CH-COLD01',
          vertical: 'charities',
          role_type: 'charity_organizer',
          email: 'info@coldcharity.org',
          contact_key: 'email:info@coldcharity.org',
          utm_source: 'autonomous_scraper',
          event_date: '2026-12-30',
          tool_config: { autoScraped: true },
        },
      ],
    });

    const recapRun1 = await lifecycle.dispatchPostGalaSaveTheDateRecaps(galaDb, {
      referenceDate: new Date('2026-12-31T20:00:00Z'), // 2:00 PM CT (+20h after 2026-12-30 end)
      fetchImpl: async (_url, init) => {
        sentEmails.push(JSON.parse(init.body));
        return Response.json({ id: `msg_${sentEmails.length}` });
      },
    });
    assert.equal(recapRun1.sentCount, 1);
    assert.equal(sentEmails.length, 1);
    assert.deepEqual([sentEmails[0].to].flat(), ['director@austinrotary.org']);
    assert.ok(sentEmails[0].html.includes('/table-scan/CH-GALA99'));
    assert.ok(sentEmails[0].html.includes('/start/charity-poker?rebook=CH-GALA99'));
    assert.ok(sentEmails[0].html.includes(lifecycle.CANONICAL_POSTAL_ADDRESS));
    assert.equal(sentEmails[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.match(sentEmails[0].headers['List-Unsubscribe'], /^<https:\/\/smarter\.poker\/api\/growth\/unsubscribe\?/);

    // Second run is 100% idempotent (0 duplicate sends)
    const recapRun2 = await lifecycle.dispatchPostGalaSaveTheDateRecaps(galaDb, {
      referenceDate: new Date('2026-12-31T21:00:00Z'),
      fetchImpl: async () => {
        throw new Error('Should not send twice');
      },
    });
    assert.equal(recapRun2.sentCount, 0);
  } finally {
    if (savedResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = savedResend;
  }
});

test('#224 & #225: cron telemetry parity, resolveBookedSetupCallTargetMs explicit HH:MM AM/PM parser, /preview/:slug cookie attribution & 2027 America/Chicago rollover', async () => {
  const React = require('react');
  const ReactDOMServer = require('react-dom/server');

  // 1. resolveCronHealthRowForJob picks most recent watchdog alias & watchdog self-heal updates jaqk-demo-heartbeat
  const adminLeadsMod = loadTranspiledModule('pages/api/admin/growth-leads.js', {
    modules: {
      'adminSecondFactor.js': {
        verifyAdminSecondFactor: async () => ({ ok: true }),
        withAdminSecondFactor: (fn) => fn,
      },
      'supabaseServerClient.js': { createClient: () => createInMemorySupabase() },
      'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: 120, write: 30 } },
      'apiErrorHandler.js': { reportApiError: () => {} },
    },
  });
  const cronMap = new Map([
    [
      'growth-premarket-selftest',
      { cron_name: 'growth-premarket-selftest', last_run_at: '2027-01-01T13:35:00Z', last_status: 'success' },
    ],
    [
      'growth-pipeline-watchdog',
      { cron_name: 'growth-pipeline-watchdog', last_run_at: '2027-01-01T15:10:00Z', last_status: 'success' },
    ],
  ]);
  const resolvedWatchdog = adminLeadsMod.resolveCronHealthRowForJob('growth-watchdog', cronMap);
  assert.equal(resolvedWatchdog.cron_name, 'growth-pipeline-watchdog');

  // 2. resolveBookedSetupCallTargetMs parses explicit HH:MM AM/PM before keyword fallback
  const bookedIso = '2026-12-31T15:00:00Z'; // 9:00 AM CST (2026-12-31 in Chicago, UTC-6)
  assert.equal(
    lifecycle.resolveBookedSetupCallTargetMs(bookedIso, 'Tomorrow 1:30 PM CT'),
    Date.parse('2027-01-01T19:30:00Z') // 13:30 CST
  );
  assert.equal(
    lifecycle.resolveBookedSetupCallTargetMs(bookedIso, 'Tomorrow 5:00 PM CT'),
    Date.parse('2027-01-01T23:00:00Z') // 17:00 CST
  );
  assert.equal(
    lifecycle.resolveBookedSetupCallTargetMs(bookedIso, 'Today 4:30 PM CT'),
    Date.parse('2026-12-31T22:30:00Z') // 16:30 CST
  );

  // 3. /club-commander/demo getServerSideProps sets sp_jaqk_outreach cookie and propagates outreach onto surface links
  const demoPageMod = loadTranspiledModule('pages/club-commander/demo.js', {
    modules: {
      SEOHead: { default: () => null },
      UniversalHeader: { default: () => null },
      CommanderDemoForm: { default: () => null },
      CommanderRoomQuotes: { default: () => null },
      ClubCommanderSeoFooterKit: { default: () => null },
      NextStepSessionChain: { default: () => null },
      'edgeCacheHeaders.mjs': {
        setPublicSeoHtmlCache: (res) => res.setHeader('Cache-Control', 'public, s-maxage=300'),
      },
    },
  });

  const outreachToken = 'ao_1234567890abcdef12345678';
  const demoRes = createMockRes();
  const demoSsr = await demoPageMod.getServerSideProps({
    req: { headers: {} },
    res: demoRes,
    query: { preview: 'texas-card-house', outreach: outreachToken },
  });
  const setCookieHdr = String(demoRes.getHeader('set-cookie') || '');
  assert.match(setCookieHdr, /sp_jaqk_outreach=ao_1234567890abcdef12345678/);
  assert.match(setCookieHdr, /Max-Age=604800/);
  assert.match(setCookieHdr, /SameSite=Lax/);
  assert.match(setCookieHdr, /Domain=\.smarter\.poker/);
  assert.match(setCookieHdr, /Secure/);
  assert.equal(demoRes.getHeader('cache-control'), 'private, no-store');
  assert.equal(demoSsr.props.initialOutreachToken, outreachToken);

  const demoClientMod = loadTranspiledModule(
    'src/components/growth/clients/ClubCommanderLiveDemoClient.jsx'
  );
  const demoHtml = ReactDOMServer.renderToStaticMarkup(
    React.createElement(demoClientMod.default, {
      initialTelemetry: null,
      previewVenue: demoSsr.props.previewVenue,
      initialLang: 'en',
      initialOutreachToken: outreachToken,
    })
  );
  assert.ok(
    demoHtml.includes(`https://smarter.poker/commander/demo?outreach=${outreachToken}`),
    'primary Club JAQK CTA must carry outreach token'
  );
  assert.ok(
    demoHtml.includes(
      `https://smarter.poker/commander/demo?surface=%2Fcommander%2Ftables&amp;outreach=${outreachToken}`
    ),
    'surface cards must propagate outreach token'
  );

  // 4. 2027 America/Chicago New Year's Eve rollover polish
  // At 2027-01-01T02:30:00Z, UTC is 2027-01-01, while America/Chicago is still 2026-12-31 (8:30 PM CST)!
  const nyeRolloverUtc = new Date('2027-01-01T02:30:00Z');
  assert.equal(
    pokerLeadEngine.scorePreEventBuyingWindowPriority('2027-01-01', nyeRolloverUtc),
    2,
    '1 day ahead in America/Chicago (Dec 31 CT -> Jan 1) must score Tier 2, not Tier 0'
  );
  const janAnnivOnNyeCt = pokerLeadEngine.detectEventMonthAndAnniversary(
    'Annual January Poker Classic',
    1,
    nyeRolloverUtc
  );
  assert.equal(janAnnivOnNyeCt.eventMonth, 1);
  assert.equal(janAnnivOnNyeCt.nextAnniversaryRemindAt, '2026-12-31');

  // buildCharityEventJsonLd undated fallback uses current year's upcoming 03-15 (not +1 year 2028!)
  const jan2027Ld = pokerLeadEngine.buildCharityEventJsonLd(
    { slug: 'winter-gala', organization_name: 'Rotary' },
    new Date('2027-01-15T18:00:00Z')
  );
  assert.equal(jan2027Ld.startDate, '2027-03-15');

  const apr2027Ld = pokerLeadEngine.buildCharityEventJsonLd(
    { slug: 'spring-gala', organization_name: 'Rotary' },
    new Date('2027-04-02T18:00:00Z')
  );
  assert.equal(apr2027Ld.startDate, '2028-03-15');

  // Dynamic publishedYear on pages/club-commander/{index.js,[slug].js}
  assert.doesNotMatch(read('pages/club-commander/index.js'), /publishedYear="2026"/);
  assert.doesNotMatch(read('pages/club-commander/[slug].js'), /publishedYear="2026"/);
});

test('Phase 23 (#270-#281): Owner approval gate on behavioral follow-up, 10-state B2B geo-allowlist, silent B2B SMS TwiML, MRR KPI parity, zero-email venue CHECK guard, hand-raiser vertical preservation, JAQK remote pulse, cross-app Club Arena/warmup contracts, uniform batch-upsert key-padding guard, hot demo pre-sort, partner SSR & MCP error separation', async () => {
  const clubInvite = await import('../src/lib/clubInvite.js');
  const firstStops = await import('../src/lib/firstStops.mjs');
  const jaqkSandbox = await import('../src/lib/growth/clubJaqkSandbox.server.mjs');

  // 1. #271: 10-State B2B Geo-Block Allowlist in middleware.ts & config/geo-blocks.json
  const geoJson = JSON.parse(read('config/geo-blocks.json'));
  const mwSrc = read('middleware.ts');
  for (const requiredPath of [
    '/commander',
    '/commander/',
    '/club-commander',
    '/club-commander/',
    '/preview/',
    '/partners',
  ]) {
    assert.equal(
      geoJson.allow_paths.includes(requiredPath),
      true,
      `config/geo-blocks.json must allowlist ${requiredPath} (#271)`
    );
    assert.equal(
      mwSrc.includes(`'${requiredPath}'`),
      true,
      `middleware.ts AUTH_ALWAYS_ALLOW must include ${requiredPath} (#271)`
    );
  }

  // 2. #272: growth-sms-inbound.js returns silent empty TwiML (<Response></Response>) for B2B organizer replies when AUTO_REPLIES_APPROVED === false
  const b2bSmsSb = createInMemorySupabase({
    growth_auto_outreach_queue: [
      {
        id: 'q_b2b_sms_272',
        tracking_token: 'ao_1111222233334444555566667777',
        prospect_email: 'gm@motorcitycardroom.com',
        prospect_phone: '+13135550142',
        organization_name: 'Motor City Cardroom',
        vertical: 'poker_clubs',
        outreach_status: 'touch1_sent',
        metadata: {},
      },
    ],
  });
  const prevTwilioAuth = process.env.TWILIO_AUTH_TOKEN;
  process.env.TWILIO_AUTH_TOKEN = 'test_twilio_secret_272';
  try {
    const smsMod = loadTranspiledModule('pages/api/webhooks/growth-sms-inbound.js', {
      modules: {
        'apiSupabase.js': { getServiceSupabase: () => b2bSmsSb },
        'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: {} },
        'apiErrorHandler.js': { reportApiError: () => {} },
      },
    });
    const smsParams = {
      From: '+13135550142',
      To: '+17085550199',
      Body: 'Sounds interesting, how much is the monthly pricing for 18 tables?',
      MessageSid: 'SM_p23_272',
    };
    const smsSig = computeTwilioSignature(
      process.env.TWILIO_AUTH_TOKEN,
      'https://smarter.poker/api/webhooks/growth-sms-inbound',
      smsParams
    );
    const smsRes = createMockRes();
    await smsMod.default(
      {
        method: 'POST',
        url: '/api/webhooks/growth-sms-inbound',
        headers: {
          host: 'smarter.poker',
          'x-forwarded-proto': 'https',
          'x-twilio-signature': smsSig,
        },
        body: smsParams,
      },
      smsRes
    );
    assert.equal(smsRes.statusCode, 200);
    assert.doesNotMatch(
      String(smsRes.body || ''),
      /Text JOIN followed by your table code/,
      'B2B organizer SMS reply must never fall through to player JOIN instructions (#272)'
    );
    assert.match(String(smsRes.body || ''), /<Response><\/Response>/);
    assert.equal(b2bSmsSb.tables.growth_auto_outreach_queue[0].outreach_status, 'replied');
  } finally {
    if (prevTwilioAuth === undefined) delete process.env.TWILIO_AUTH_TOKEN;
    else process.env.TWILIO_AUTH_TOKEN = prevTwilioAuth;
  }

  // 3. #273: computeClosedLoopMrrAttribution & AdminGrowthLeadsClient normalizeTopSeparatedKpis key parity
  const mrrSb = createInMemorySupabase({
    commander_subscriptions: [
      {
        id: 'sub_trial_1',
        venue_id: 4101,
        status: 'trialing',
        monthly_amount_cents: 100,
        is_dollar_trial: true,
      },
      {
        id: 'sub_paid_1',
        venue_id: 4102,
        status: 'active',
        monthly_amount_cents: 39900,
      },
    ],
    growth_auto_outreach_queue: [
      {
        id: 'q_mrr_1',
        venue_id: 4101,
        prospect_email: 'owner@trialroom.com',
        organization_name: 'Trial Room',
        vertical: 'poker_clubs',
        subject_variant: 'a',
      },
      {
        id: 'q_mrr_2',
        venue_id: 4102,
        prospect_email: 'owner@paidroom.com',
        organization_name: 'Paid Room',
        vertical: 'poker_clubs',
        subject_variant: 'b',
      },
    ],
    growth_captured_leads: [],
  });
  const mrrAttr = await lifecycle.computeClosedLoopMrrAttribution(mrrSb);
  assert.equal(mrrAttr.activeDollarTrialsCount, 1);
  assert.equal(mrrAttr.activeTrialsCount, 1);
  assert.equal(mrrAttr.activePaidRoomsCount, 1);
  assert.equal(mrrAttr.paidRoomsCount, 1);
  assert.equal(mrrAttr.attributedMrrCents, 39900);

  const adminClientSrc = read('src/components/growth/clients/AdminGrowthLeadsClient.jsx');
  assert.match(adminClientSrc, /mrr\.activeDollarTrialsCount \?\?\s*mrr\.activeTrialsCount/);
  assert.match(adminClientSrc, /mrr\.activePaidRoomsCount \?\?\s*mrr\.paidRoomsCount/);

  // 4. #274: persistZeroEmailVenueContactPacket skips growth_captured_leads when !foundPhone (avoiding Postgres 23514) and inserts when phone_e164 is present
  const venuePacketSb = createInMemorySupabase({
    poker_venues: [
      { id: 901, name: ' Emerald City Poker ', city: 'Seattle', state: 'WA' },
      { id: 902, name: ' Wolverine Social Club ', city: 'Detroit', state: 'MI', phone: '(313) 867-5309' },
    ],
    growth_captured_leads: [],
  });
  const formOnlyOutcome = await scraper.persistZeroEmailVenueContactPacket(venuePacketSb, {
    venue: {
      id: 901,
      name: 'Emerald City Poker',
      city: 'Seattle',
      state: 'WA',
      phone: null,
      contact_form_url: 'https://emeraldcitypoker.com/contact',
      social_links: { instagram: 'https://www.instagram.com/emeraldcitypoker' },
    },
    targetVertical: 'poker_clubs',
    normalizedVenueType: 'card_room',
    normalizedSite: 'https://emeraldcitypoker.com',
    contactPacket: { channels: ['contact_form', 'instagram'] },
    nowIso: '2027-01-02T10:00:00.000Z',
  });
  assert.equal(Boolean(formOnlyOutcome), true);
  assert.equal(formOnlyOutcome.persistedOnVenueOnly, true);
  assert.equal(
    venuePacketSb.tables.growth_captured_leads.length,
    0,
    'form/social-only venue with no email and no phone must never insert into growth_captured_leads (#274)'
  );
  assert.equal(
    venuePacketSb.tables.poker_venues[0].contact_form_url,
    'https://emeraldcitypoker.com/contact'
  );

  const phoneVenueOutcome = await scraper.persistZeroEmailVenueContactPacket(venuePacketSb, {
    venue: {
      id: 902,
      name: 'Wolverine Social Club',
      city: 'Detroit',
      state: 'MI',
      phone: '(313) 867-5309',
      contact_form_url: 'https://wolverinepoker.com/contact',
      social_links: {},
    },
    targetVertical: 'poker_clubs',
    normalizedVenueType: 'card_room',
    normalizedSite: 'https://wolverinepoker.com',
    contactPacket: { channels: ['phone', 'contact_form'] },
    nowIso: '2027-01-02T10:00:00.000Z',
  });
  assert.equal(phoneVenueOutcome, true);
  assert.equal(venuePacketSb.tables.growth_captured_leads.length, 1);
  assert.equal(venuePacketSb.tables.growth_captured_leads[0].phone_e164, '+13138675309');

  // 5. #275 & #277: capture_jaqk_demo_handraiser preserves charity/bar_league vertical & updates qRow.captured_lead_id in place + cleanRefPlayerToken spaced aliases
  const handraiserSb = createInMemorySupabase({
    growth_captured_leads: [
      {
        id: 'cap_charity_existing',
        capture_token_hash: 'hash_charity_1',
        table_code: 'CH-778899',
        vertical: 'charities',
        role_type: 'charity_organizer',
        contact_key: 'email:info@hopegala.org',
        email: 'info@hopegala.org',
        organization_name: 'Hope Foundation Gala',
        city: 'Chicago',
        state: 'IL',
        whale_score: 92,
        triage_status: 'new',
        tool_config: { autoScraped: true },
      },
    ],
    growth_auto_outreach_queue: [
      {
        id: 'q_charity_275',
        tracking_token: 'ao_aaaa1111bbbb2222cccc3333dddd',
        vertical: 'charities',
        prospect_email: 'info@hopegala.org',
        organization_name: 'Hope Foundation Gala',
        outreach_status: 'clicked',
        captured_lead_id: 'cap_charity_existing',
        demo_surfaces_explored: ['/commander/tournaments'],
        metadata: {},
      },
    ],
  });
  const captureMod = loadTranspiledModule('pages/api/growth/capture.js', {
    modules: {
      'apiSupabase.js': { getServiceSupabase: () => handraiserSb },
      'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: {} },
      'apiErrorHandler.js': { reportApiError: () => {} },
    },
  });
  assert.equal(captureMod.cleanRefPlayerToken('Shark 99'), 'Shark 99');
  assert.equal(captureMod.cleanRefPlayerToken('  Ace   High_7  '), 'Ace High_7');
  assert.equal(captureMod.cleanRefPlayerToken('Player'), null);

  const hrRes = createMockRes();
  await captureMod.default(
    {
      method: 'POST',
      headers: {},
      body: {
        action: 'capture_jaqk_demo_handraiser',
        venueName: 'Hope Foundation Annual Poker Night',
        contactName: 'Elena Alvarez',
        email: 'elena@hopegala.org',
        rolePersona: 'td',
        tableCount: 14,
        outreachToken: 'ao_aaaa1111bbbb2222cccc3333dddd',
        exploredSurfaces: ['/commander/tournaments', '/commander/clock-setup'],
      },
    },
    hrRes
  );
  assert.equal(hrRes.statusCode, 200);
  assert.equal(
    handraiserSb.tables.growth_captured_leads.length,
    1,
    'hand-raiser must update qRow.captured_lead_id in place rather than duplicating under poker_clubs (#275)'
  );
  assert.equal(handraiserSb.tables.growth_captured_leads[0].id, 'cap_charity_existing');
  assert.equal(handraiserSb.tables.growth_captured_leads[0].vertical, 'charities');
  assert.equal(handraiserSb.tables.growth_captured_leads[0].role_type, 'charity_organizer');

  // 6. #276: runClubJaqk24x7FloorHeartbeatFromHub remote Commander pulse + seamless local fallback & normalized keys
  let pulsedUrl = null;
  let pulsedAuth = null;
  const remotePulseSummary = await jaqkSandbox.runClubJaqk24x7FloorHeartbeatFromHub(
    createInMemorySupabase(),
    {
      env: { CRON_SECRET: 'cron_secret_276' },
      fetchImpl: async (url, init) => {
        pulsedUrl = url;
        pulsedAuth = init?.headers?.Authorization;
        return new Response(
          JSON.stringify({
            ok: true,
            runningCashGamesCount: 8,
            activeWaitlistCount: 17,
            runningTournamentsCount: 1,
            registrationTournamentsCount: 2,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      },
    }
  );
  assert.equal(pulsedUrl, 'https://commander.smarter.poker/api/demo/jaqk-heartbeat');
  assert.equal(pulsedAuth, 'Bearer cron_secret_276');
  assert.equal(remotePulseSummary.remoteCommanderPulse, true);
  assert.equal(remotePulseSummary.runningCashGamesCount, 8);
  assert.equal(remotePulseSummary.runningCashGames, 8);
  assert.equal(remotePulseSummary.waitlistCount, 17);
  assert.equal(remotePulseSummary.tournamentsMaintained, 3);

  const fallbackPulseSummary = await jaqkSandbox.runClubJaqk24x7FloorHeartbeatFromHub(
    createInMemorySupabase(),
    {
      env: { CRON_SECRET: 'cron_secret_276' },
      fetchImpl: async () => {
        throw new Error('network timeout');
      },
    }
  );
  assert.equal(fallbackPulseSummary.ok, true);
  assert.equal(typeof fallbackPulseSummary.runningCashGames, 'number');
  assert.equal(
    fallbackPulseSummary.runningCashGames,
    fallbackPulseSummary.runningCashGamesCount
  );
  assert.ok(fallbackPulseSummary.tournamentsMaintained >= 2);

  // 7. #277: safeClubArenaPath, firstStops Club Arena arrival-intent bypass, TvSpectatorClient warmupUrl, and viral warmup email URL
  assert.equal(clubInvite.safeClubArenaPath('/hub/club-arena'), '/hub/club-arena');
  assert.equal(
    clubInvite.safeClubArenaPath('/hub/club-arena?warmup=1&return_clock=HG-123456'),
    '/hub/club-arena?warmup=1&return_clock=HG-123456'
  );
  assert.equal(clubInvite.safeClubArenaPath('/hub/club-arena-evil'), null);
  assert.equal(clubInvite.safeClubArenaPath('/hub/club-arena/../admin'), null);

  assert.equal(firstStops.isInvitedDestination('/hub/club-arena/'), false);
  assert.equal(firstStops.isInvitedDestination('/hub/club-arena'), false);
  for (const arrivalUrl of [
    '/hub/club-arena?rescue=1&return_clock=HG-123456',
    '/hub/club-arena/?warmup=1&auto=1&table=HG-123456',
    '/hub/club-arena?rainout=1',
    '/hub/club-arena?create=1',
    '/hub/club-arena/?club=25450',
    '/hub/club-arena/?clubId=25450',
    '/hub/club-arena/?c=ABC1234',
  ]) {
    assert.equal(firstStops.isInvitedDestination(arrivalUrl), true, arrivalUrl);
    assert.equal(firstStops.newPlayerFirstScreen({ destination: arrivalUrl }), null, arrivalUrl);
    assert.equal(
      firstStops.stopAfterVerify({ nextPath: arrivalUrl, promoChips: 25 }),
      arrivalUrl,
      arrivalUrl
    );
  }
  assert.match(
    read('src/components/growth/clients/TvSpectatorClient.jsx'),
    /if \(queryWarmup \|\| \(queryRescue && queryMode === 'warmup'\)\) \{\s*setOnlineWarmupClubUrl\(queryWarmup \|\| queryRescue\);/
  );
  assert.match(
    read('src/lib/growth/growthEventLifecycle.server.mjs'),
    /\$\{SITE_ORIGIN\}\/hub\/club-arena\/\?warmup=1&auto=1&table=\$\{codeEnc\}/
  );

  // 8. #278: growthIngestHandler uniform batch-upsert key-padding protection, closed-room suppression, single peakCrunchBoost, Whale Preview sync & outreachEnqueueErrors
  const ingestSb = createInMemorySupabase({
    growth_social_leads: [
      {
        id: 'sl_existing_1',
        ref_code: 'lf_existing1',
        vertical: 'charities',
        language: 'en',
        platform: 'web',
        source_kind: 'event_schema',
        author_handle: 'rotarygala',
        normalized_handle: 'rotarygala',
        post_url: 'https://rotarygalapoker.org/2027',
        raw_text: 'Annual Rotary Charity Poker Tournament fundraiser.',
        extracted_email: 'chair@rotarygalapoker.org',
        deep_crawled_at: '2026-12-30T10:00:00.000Z',
        extracted_website: 'https://rotarygalapoker.org',
        nonprofit_ein: '36-1234567',
        nonprofit_revenue_dollars: 850000,
        status: 'found',
      },
      {
        id: 'sl_closed_2',
        ref_code: 'lf_closed2',
        vertical: 'poker_clubs',
        language: 'en',
        platform: 'web',
        source_kind: 'venue_b2b',
        author_handle: 'shutteredcardroom',
        normalized_handle: 'shutteredcardroom',
        post_url: 'https://shutteredcardroom.com/',
        raw_text: 'Shuttered Card Room poker tables and tournaments.',
        extracted_email: 'old@shutteredcardroom.com',
        status: 'found',
      },
    ],
  });
  let observedBatchUpsertPayload = null;
  const origFrom = ingestSb.from.bind(ingestSb);
  const trackedIngestSb = {
    ...ingestSb,
    from(tbl) {
      const b = origFrom(tbl);
      if (tbl === 'growth_social_leads') {
        const origUpsert = b.upsert.bind(b);
        b.upsert = (payload, opts) => {
          observedBatchUpsertPayload = payload;
          return origUpsert(payload, opts);
        };
      }
      return b;
    },
  };
  const enqueueCalls = [];
  const prevCronSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'cron_ingest_278';
  try {
    const remindersMod = loadTranspiledModule('pages/api/cron/live-reminders.js', {
      modules: {
        '@supabase/supabase-js': { createClient: () => trackedIngestSb },
        cronHealth: { withCronHealth: (_name, fn) => fn },
        notify: { notify: async () => {} },
        'taskReminders.mjs': { runTaskReminders: async () => ({}) },
        'comebackNudges.mjs': { runComebackNudges: async () => ({}) },
        'replyProbe.mjs': { runReplyProbe: async () => ({ state: 'healthy' }) },
        'outreachLetters.server.mjs': { sendApprovedLetters: async () => ({}) },
        'growthEventLifecycle.server.mjs': {
          ...lifecycle,
          upsertScrapedLeadAndEnqueueOutreach: async (_sb, args) => {
            enqueueCalls.push(args);
            if (args.organizationName === 'Error Trigger Club') {
              throw new Error('simulated_enqueue_failure');
            }
            return { ok: true };
          },
        },
      },
    });

    const ingestRes = createMockRes();
    await remindersMod.default(
      {
        method: 'POST',
        query: { mode: 'growth-ingest' },
        headers: { authorization: 'Bearer cron_ingest_278' },
        body: {
          leads: [
            {
              // Re-ingested WITHOUT extracted_email / nonprofit_ein: must preserve existing values & uniform keys!
              platform: 'web',
              vertical: 'charities',
              author_handle: 'rotarygala',
              post_url: 'https://rotarygalapoker.org/2027',
              raw_text: 'Annual Rotary Charity Poker Tournament fundraiser tonight!',
              instagram_handle: '@rotarygalapoker',
              whale_score: 91,
              peak_crunch_trigger: 'charity_gala_window',
              whale_preview_slug: 'rotary-gala-2027',
              whale_preview_url: 'https://smarter.poker/preview/rotary-gala-2027',
              whale_preview_poster: 'rotary-gala-poster.png',
              license_number: 'CH-IL-9921',
              is_annual_gala_recap_lead: true,
              eligible_for_public_directory: false,
              extractor_version: 'v18.1',
            },
            {
              // Permanently closed room: must suppress status & wipe extracted_email to null
              platform: 'web',
              vertical: 'poker_clubs',
              author_handle: 'shutteredcardroom',
              post_url: 'https://shutteredcardroom.com/',
              raw_text: 'Shuttered Card Room poker tables and tournaments.',
              extracted_email: 'old@shutteredcardroom.com',
              directory_hygiene_status: 'permanently_closed',
              exclude_from_outreach: true,
            },
            {
              // Triggers simulated enqueue error to verify outreachEnqueueErrors counter
              platform: 'web',
              vertical: 'poker_clubs',
              author_handle: 'errortriggerclub',
              resolved_org_name: 'Error Trigger Club',
              post_url: 'https://errortriggerclub.com/',
              raw_text: 'Looking for tournament clock and waitlist software for 12 poker tables.',
              extracted_email: 'gm@errortriggerclub.com',
            },
          ],
        },
      },
      ingestRes
    );
    assert.equal(ingestRes.statusCode, 200);
    assert.equal(ingestRes.body.ingestedCount, 3);
    assert.equal(ingestRes.body.outreachEnqueueErrors, 1);

    // Every object in toUpsert MUST share identical top-level column keys (PostgREST batch key-padding safety)
    assert.equal(Array.isArray(observedBatchUpsertPayload), true);
    assert.equal(observedBatchUpsertPayload.length, 3);
    const refKeys = Object.keys(observedBatchUpsertPayload[0]).sort();
    for (const rowObj of observedBatchUpsertPayload) {
      assert.deepEqual(Object.keys(rowObj).sort(), refKeys);
    }
    assert.equal(observedBatchUpsertPayload[0].extracted_email, 'chair@rotarygalapoker.org');
    assert.equal(observedBatchUpsertPayload[0].extracted_website, 'https://rotarygalapoker.org');
    assert.equal(observedBatchUpsertPayload[0].nonprofit_ein, '36-1234567');
    assert.equal(observedBatchUpsertPayload[1].extracted_email, null);
    assert.equal(observedBatchUpsertPayload[1].status, 'suppressed');

    const rotaryCall = enqueueCalls.find((c) => c.email === 'chair@rotarygalapoker.org');
    assert.ok(rotaryCall, 'preserved email + derived instagramUrl must flow into outreach sync');
    assert.equal(rotaryCall.extraMetadata.peakCrunchBoost, 0);
    assert.equal(rotaryCall.extraMetadata.whalePreviewSlug, 'rotary-gala-2027');
    assert.equal(
      rotaryCall.extraMetadata.whalePreviewUrl,
      'https://smarter.poker/preview/rotary-gala-2027'
    );
    assert.equal(rotaryCall.extraMetadata.whalePreviewPoster, 'rotary-gala-poster.png');
    assert.equal(rotaryCall.extraMetadata.licenseNumber, 'CH-IL-9921');
    assert.equal(rotaryCall.extraMetadata.isAnnualGalaRecapLead, true);
    assert.equal(rotaryCall.extraMetadata.eligibleForPublicDirectory, false);
    assert.equal(rotaryCall.extraMetadata.extractorVersion, 'v18.1');
    assert.equal(
      rotaryCall.socialLinks?.instagramUrl,
      'https://www.instagram.com/rotarygalapoker'
    );

    // Verify autonomousLeadScraper respects peakCrunchBoost: 0 (no +10 double-boost!)
    const singleBoostSb = createInMemorySupabase();
    await scraper.upsertScrapedLeadAndEnqueueOutreach(singleBoostSb, {
      email: 'director@singleboostclub.com',
      organizationName: 'Single Boost Club',
      vertical: 'poker_clubs',
      sourceType: 'poker_venue_website',
      websiteUrl: 'https://singleboostclub.com',
      whaleScore: 85,
      extraMetadata: {
        extractionMethod: 'mailto',
        peakCrunchTrigger: 'upcoming_series',
        peakCrunchBoost: 0,
      },
    });
    assert.equal(singleBoostSb.tables.growth_captured_leads[0].whale_score, 85);
  } finally {
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  }

  // 9. #279: pages/api/admin/growth-leads.js pre-sorts 3+-screen hot demo visitors, replies & human clicks ahead of untouched queued rows before slice(0, 120)
  const bulkQueued = Array.from({ length: 130 }, (_, idx) => ({
    id: `q_untouched_${idx}`,
    prospect_email: `info@queued${idx}.com`,
    organization_name: `Queued Room ${idx}`,
    outreach_status: 'queued',
    touch_count: 0,
    human_click_count: 0,
    demo_surfaces_explored: [],
    updated_at: '2027-01-02T09:50:00.000Z',
  }));
  const hotOlderRow = {
    id: 'q_hot_3plus_older',
    prospect_email: 'gm@hotdemo3screens.com',
    organization_name: 'Hot 3-Screen Demo Room',
    outreach_status: 'clicked',
    touch_count: 1,
    human_click_count: 3,
    demo_launched_at: '2026-12-28T12:00:00.000Z',
    demo_surfaces_explored: ['/commander/tables', '/commander/cashier', '/commander/tournaments'],
    updated_at: '2026-12-28T12:05:00.000Z',
  };
  const repliedOlderRow = {
    id: 'q_replied_older',
    prospect_email: 'owner@repliedroom.com',
    organization_name: 'Replied Card Room',
    outreach_status: 'replied',
    replied_at: '2026-12-29T15:00:00.000Z',
    touch_count: 1,
    human_click_count: 1,
    demo_surfaces_explored: [],
    updated_at: '2026-12-29T15:00:00.000Z',
  };
  const adminSortSb = createInMemorySupabase({
    growth_auto_outreach_queue: [...bulkQueued, repliedOlderRow, hotOlderRow],
  });
  const prevAdminSecret = process.env.ADMIN_ROUTE_SECRET;
  const prevAdminSbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevAdminAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const prevAdminSrKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.ADMIN_ROUTE_SECRET = 'admin_secret_279';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_key_279';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sr_key_279';
  try {
    const adminApiMod = loadTranspiledModule('pages/api/admin/growth-leads.js', {
      modules: {
        'supabaseServerClient.js': { createClient: () => adminSortSb },
        'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: {} },
        'apiErrorHandler.js': { reportApiError: () => {} },
        'adminSecondFactor.js': {
          verifyAdminSecondFactor: async () => ({ ok: true }),
          withAdminSecondFactor: (fn) => fn,
        },
      },
    });
    const pipelineSummary = await adminApiMod.loadAutonomousOutreachPipelineSummary(adminSortSb);
    assert.equal(pipelineSummary.items.length, 120);
    assert.equal(pipelineSummary.items[0].id, 'q_hot_3plus_older');
    assert.equal(pipelineSummary.items[1].id, 'q_replied_older');
  } finally {
    if (prevAdminSecret === undefined) delete process.env.ADMIN_ROUTE_SECRET;
    else process.env.ADMIN_ROUTE_SECRET = prevAdminSecret;
    if (prevAdminSbUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevAdminSbUrl;
    if (prevAdminAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevAdminAnonKey;
    if (prevAdminSrKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevAdminSrKey;
  }

  // 10. #280: pages/partner/[code].js SIGNUP_PORTAL_CODES SSR metadata & role_type.eq.creator_partner + escaped _ ILIKE
  let partnerDbQueried = false;
  const partnerSb = createInMemorySupabase({
    growth_dealer_ambassadors: [],
    growth_captured_leads: [
      {
        id: 'cap_wildcard_trap',
        table_code: 'CREATORX1',
        vertical: 'home_games',
        role_type: 'creator_partner',
        organization_name: 'Wildcard Trap Streamer',
        city: 'Miami',
        state: 'FL',
        updated_at: '2027-01-02T09:00:00.000Z',
      },
      {
        id: 'cap_creator_real',
        table_code: 'CREATOR_1',
        vertical: 'home_games',
        role_type: 'creator_partner',
        organization_name: 'Vegas Vlog Poker',
        city: 'Las Vegas',
        state: 'NV',
        updated_at: '2027-01-02T08:00:00.000Z',
      },
    ],
  });
  const prevSbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const prevSbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_key_280';
  try {
    const partnerPageMod = loadTranspiledModule('pages/partner/[code].js', {
      modules: {
        supabaseServerClient: {
          createClient: () => {
            partnerDbQueried = true;
            return partnerSb;
          },
        },
      },
    });
    const joinSsr = await partnerPageMod.getServerSideProps({
      req: { headers: {} },
      res: createMockRes(),
      params: { code: 'join' },
      query: {},
    });
    assert.equal(partnerDbQueried, false, 'JOIN portal code must skip DB lookup (#280)');
    assert.equal(
      joinSsr.props.partnerName,
      'Certified Tournament Director & Dealer Network'
    );

    const creatorSsr = await partnerPageMod.getServerSideProps({
      req: { headers: {} },
      res: createMockRes(),
      params: { code: 'CREATOR_1' },
      query: {},
    });
    assert.equal(partnerDbQueried, true);
    assert.equal(creatorSsr.props.partnerName, 'Vegas Vlog Poker');
    assert.equal(creatorSsr.props.partnerKind, 'creator');
    assert.equal(creatorSsr.props.partnerCity, 'Las Vegas');
  } finally {
    if (prevSbUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = prevSbUrl;
    if (prevSbKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSbKey;
  }

  // 11. #281: pages/api/mcp/index.js separates 400/-32700 JSON parse errors from 500/-32603 runtime errors without raw err.message leakage
  let forceMcpThrow = false;
  const mcpRouteMod = loadTranspiledModule('pages/api/mcp/index.js', {
    modules: {
      'apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
      'venueStats.mjs': { getVenueStats: async () => ({ totalVenues: 900 }) },
      'serviceRoleKey.js': { sendServiceKeyMissing: () => false },
      'mcpServer.mjs': {
        MCP_SERVER_INFO: { name: 'smarter-poker-mcp', version: '2.2.0', packageVersion: '2.2.0' },
        MCP_TOOLS: [],
        MCP_PROMPTS: [],
        MCP_RESOURCE_TEMPLATES: [],
        buildA2AAgentCard: () => ({}),
        handleMcpRpc: async () => {
          if (forceMcpThrow) {
            throw new Error('SECRET_DB_CONN_STRING_LEAK_TEST');
          }
          return { jsonrpc: '2.0', id: 1, result: { ok: true } };
        },
      },
    },
  });

  const badJsonRes = createMockRes();
  await mcpRouteMod.default(
    {
      method: 'POST',
      headers: { host: 'smarter.poker' },
      body: '{"jsonrpc":"2.0", bad_json',
    },
    badJsonRes
  );
  assert.equal(badJsonRes.statusCode, 400);
  assert.equal(badJsonRes.body?.error?.code, -32700);
  assert.equal(badJsonRes.body?.error?.message, 'Parse error: Invalid JSON payload');

  forceMcpThrow = true;
  const runtimeErrRes = createMockRes();
  await mcpRouteMod.default(
    {
      method: 'POST',
      headers: { host: 'smarter.poker' },
      body: { jsonrpc: '2.0', id: 42, method: 'tools/list' },
    },
    runtimeErrRes
  );
  assert.equal(runtimeErrRes.statusCode, 500);
  assert.equal(runtimeErrRes.body?.id, 42);
  assert.equal(runtimeErrRes.body?.error?.code, -32603);
  assert.equal(runtimeErrRes.body?.error?.message, 'Internal MCP server error');
  assert.doesNotMatch(JSON.stringify(runtimeErrRes.body), /SECRET_DB_CONN_STRING_LEAK_TEST/);
});
