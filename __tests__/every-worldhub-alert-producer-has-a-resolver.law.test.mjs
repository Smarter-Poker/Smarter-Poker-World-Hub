// EVERY WORLD HUB ALERT PRODUCER DECLARES ITS RESOLVE PATH (2026-12-15).
//
// Class hardening for ProviderAccountWatchCoverageGap: Club Arena's
// every-alert-producer-declares-its-resolve-path.law.test.ts only scans SQL
// migrations, allowing World Hub PR #4015 to ship a new JS alert producer
// (`worldhub.provider-account-watch`) with no resolve path. This law ensures
// every `worldhub.*` operational alert source in `src/` and `pages/` is
// declared in `docs/reliability-controller/worldhub-alert-producers.json` with
// an explicit resolution contract (`in-function`, `twin-event`, or
// `point-in-time`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_PATH = join(ROOT, 'docs/reliability-controller/worldhub-alert-producers.json');
const KINDS = new Set(['in-function', 'twin-event', 'point-in-time']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.next' || name === '.git') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(mjs|js|ts|tsx|jsx)$/.test(name)) out.push(full);
  }
  return out;
}

test('every worldhub.* operational alert source in src/ and pages/ is declared in worldhub-alert-producers.json', () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const sources = manifest.sources || {};
  const found = new Set();
  const allTexts = [];
  for (const dir of [join(ROOT, 'src'), join(ROOT, 'pages')]) {
    for (const file of walk(dir)) {
      const text = readFileSync(file, 'utf8');
      allTexts.push({ file: file.slice(ROOT.length + 1), text });
      for (const m of text.matchAll(/['"](worldhub\.[a-z0-9-]+)['"]/g)) {
        found.add(m[1]);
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
        ({ text }) => text.includes(source) && /StripeVipPaymentUnconfirmed|money_integrity/i.test(text)
      );
      assert.equal(
        emitsMoneyAlert,
        false,
        `${source}: payment/money-integrity alert producers may never declare point-in-time without an automatic resolver`
      );
    }
    if (entry.kind === 'twin-event') {
      const viaPaths = [...entry.via.matchAll(/\b((?:src|pages)\/[A-Za-z0-9_./-]+\.(?:mjs|js|ts|tsx|jsx))\b/g)].map(
        (m) => m[1]
      );
      const candidates = viaPaths.length
        ? allTexts.filter(({ file }) => viaPaths.includes(file))
        : allTexts.filter(({ text }) => text.includes(source));
      assert.ok(
        candidates.length > 0 &&
          candidates.some(({ text }) => /status\s*:\s*['"]resolved['"]|['"]resolved['"]/.test(text)),
        `${source}: declared twin-event (${entry.via}) must have a matching 'resolved' writer in src/ or pages/`
      );
    }
  }
});
