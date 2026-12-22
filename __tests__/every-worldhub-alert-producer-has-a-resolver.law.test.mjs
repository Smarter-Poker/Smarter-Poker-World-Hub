// EVERY WORLD HUB ALERT PRODUCER DECLARES ITS RESOLVE PATH (2026-12-15; expanded 2026-12-22).
//
// Class hardening for ProviderAccountWatchCoverageGap and non-prefixed World Hub
// alert producers (`kings-club-ad-offers`, `meta-oauth-canary`, `openclaw`,
// `owner-operational-push`, `charity-scraper`, `tour-scraper`, `local.*-runtime`,
// `worldhub.revenuecat-webhook`): scans ALL JS/TS and Python operational alert
// writers across `src/`, `pages/`, and `scripts/` so no World Hub alert producer
// can ship without a declared resolve contract (`in-function`, `twin-event`, or
// `point-in-time`) and no payment/money-integrity producer can declare `point-in-time`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = join(ROOT, 'docs/reliability-controller/worldhub-alert-producers.json');
const KINDS = new Set(['in-function', 'twin-event', 'point-in-time']);

function walk(dir, extRe, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name === '.git' || name === '__pycache__') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, extRe, out);
    else if (extRe.test(name)) out.push(full);
  }
  return out;
}

function extractConstStrings(text) {
  const map = new Map();
  for (const m of text.matchAll(/\b(?:const|let|var)\s+([A-Z0-9_]+)\s*=\s*['"]([a-z0-9._-]+)['"]/g)) {
    map.set(m[1], m[2]);
  }
  for (const m of text.matchAll(/^([A-Z0-9_]+)\s*=\s*['"]([a-z0-9._-]+)['"]/gm)) {
    map.set(m[1], m[2]);
  }
  return map;
}

test('every World Hub operational alert source across src/, pages/, and scripts/ is declared in worldhub-alert-producers.json', () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const sources = manifest.sources || {};
  const found = new Set();
  const allTexts = [];

  for (const dir of [join(ROOT, 'src'), join(ROOT, 'pages')]) {
    for (const file of walk(dir, /\.(mjs|js|ts|tsx|jsx)$/)) {
      const rel = file.slice(ROOT.length + 1);
      const text = readFileSync(file, 'utf8');
      allTexts.push({ file: rel, text });
      const consts = extractConstStrings(text);

      for (const m of text.matchAll(/['"](worldhub\.[a-z0-9-]+)['"]/g)) {
        found.add(m[1]);
      }
      const writesOperationalAlerts =
        /fn_record_operational_alerts?|recordOperationalAlerts|operationalAlerts\.mjs/.test(text);
      if (writesOperationalAlerts) {
        for (const m of text.matchAll(/\bp_source\s*:\s*['"]([a-z0-9._-]+)['"]/g)) {
          found.add(m[1]);
        }
        for (const m of text.matchAll(/\bp_source\s*:\s*([A-Z0-9_]+)\b/g)) {
          if (consts.has(m[1])) found.add(consts.get(m[1]));
        }
        for (const m of text.matchAll(/\{[^{}]{0,260}\bsource\s*:\s*(?:['"]([a-z0-9._-]+)['"]|([A-Z0-9_]+))[^{}]{0,260}\b(?:alertname|event_key)\s*:/g)) {
          if (m[1]) found.add(m[1]);
          else if (m[2] && consts.has(m[2])) found.add(consts.get(m[2]));
        }
        for (const m of text.matchAll(/\{[^{}]{0,260}\b(?:alertname|event_key)\s*:[^{}]{0,260}\bsource\s*:\s*(?:['"]([a-z0-9._-]+)['"]|([A-Z0-9_]+))/g)) {
          if (m[1]) found.add(m[1]);
          else if (m[2] && consts.has(m[2])) found.add(consts.get(m[2]));
        }
        for (const m of text.matchAll(/\bfunction\s+alertmanagerEvents\([^)]*source\s*=\s*['"]([a-z0-9._-]+)['"]/g)) {
          found.add(m[1]);
        }
      }
    }
  }

  for (const file of walk(join(ROOT, 'scripts'), /\.py$/)) {
    const rel = file.slice(ROOT.length + 1);
    if (rel.startsWith('scripts/test_') || rel.includes('/probes/')) continue;
    const text = readFileSync(file, 'utf8');
    allTexts.push({ file: rel, text });
    const consts = extractConstStrings(text);

    for (const m of text.matchAll(/\brecord_alert\(\s*['"]([a-z0-9._-]+)['"]/g)) {
      found.add(m[1]);
    }
    for (const m of text.matchAll(/\brecord_local_runtime_alert\(\s*(?:['"]([a-z0-9._-]+)['"]|([A-Z0-9_]+))/g)) {
      if (m[1]) found.add(m[1]);
      else if (m[2] && consts.has(m[2])) found.add(consts.get(m[2]));
    }
    if (rel === 'scripts/local_scraper_runtime.py') {
      const compBlock = text.match(/COMPONENTS\s*=\s*\{([\s\S]*?)\n\}/);
      if (compBlock) {
        for (const cm of compBlock[1].matchAll(/^\s*['"]([a-z0-9_-]+)['"]\s*:/gm)) {
          found.add(`local.${cm[1]}-runtime`);
        }
      }
    }
  }

  const missing = [...found].filter((s) => !sources[s]).sort();
  assert.deepEqual(
    missing,
    [],
    `Undeclared World Hub operational alert source(s): ${missing.join(', ')}. Declare each in docs/reliability-controller/worldhub-alert-producers.json with its resolution contract.`
  );

  for (const [source, entry] of Object.entries(sources)) {
    assert.ok(KINDS.has(entry.kind), `${source}: unknown kind "${entry.kind}"`);
    if (entry.kind === 'in-function') {
      assert.ok(entry.resolver && entry.condition, `${source}: in-function requires resolver and condition`);
    } else {
      assert.ok(entry.via, `${source}: ${entry.kind} requires via`);
    }
    if (entry.kind === 'point-in-time') {
      const emitsMoneyAlert = allTexts.some(
        ({ text }) =>
          text.includes(source) &&
          /StripeVipPaymentUnconfirmed|StripePaidCheckoutUnconfirmed|RevenueCatIapSettlementUnconfirmed|money_integrity/i.test(
            text
          )
      );
      assert.equal(
        emitsMoneyAlert,
        false,
        `${source}: payment/money-integrity alert producers may never declare point-in-time without an automatic resolver`
      );
    }
    if (entry.kind === 'twin-event') {
      const viaPaths = [
        ...entry.via.matchAll(/\b((?:src|pages|scripts)\/[A-Za-z0-9_./-]+\.(?:mjs|js|ts|tsx|jsx|py))\b/g),
      ].map((m) => m[1]);
      const candidates = viaPaths.length
        ? allTexts.filter(({ file }) => viaPaths.includes(file))
        : allTexts.filter(({ text }) => text.includes(source));
      assert.ok(
        candidates.length > 0 &&
          candidates.some(({ text }) =>
            /status\s*:\s*['"]resolved['"]|['"]p_status['"]\s*:\s*['"]resolved['"]|p_status\s*:\s*['"]resolved['"]|['"]resolved['"]/.test(
              text
            )
          ),
        `${source}: declared twin-event (${entry.via}) must have a matching 'resolved' writer in src/, pages/, or scripts/`
      );
    }
  }
});
