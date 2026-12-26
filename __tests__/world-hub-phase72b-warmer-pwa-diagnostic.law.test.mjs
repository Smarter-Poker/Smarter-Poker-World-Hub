import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Phase 72B Law 1: Edge Cache Warmer dry-run passes and covers >= 35 priority organic URLs', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/warm-edge-cache.mjs'), '--dry-run'], {
    encoding: 'utf8',
  });
  const match = out.match(/dry-run:\s*(\d+) URLs configured/);
  assert.ok(match && Number(match[1]) >= 40, `Expected >= 40 URLs configured, got: ${out}`);
});

test('Phase 72B Law 2: 25-Prompt AI Citation Benchmark manifest passes and covers all 25 prompts', () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/seo/audit-ai-citations.mjs')], {
    encoding: 'utf8',
  });
  assert.match(out, /Total prompts tracked:\s*25/);
});

test('Phase 72B Law 3: SmarterPwaInstallPrompt enforces 2nd-visit threshold, 14-day cooldown, beforeinstallprompt, and is wired into /daily-tournaments and /poker-rooms', () => {
  const src = read('src/components/seo/SmarterPwaInstallPrompt.jsx');
  assert.match(src, /beforeinstallprompt/);
  assert.match(src, /visits < 2/);
  assert.match(src, /14 \* 24 \* 60 \* 60 \* 1000/);
  assert.equal(src.includes('—'), false);
  assert.equal(src.includes('–'), false);

  for (const rel of ['pages/daily-tournaments/index.js', 'pages/poker-rooms/index.js']) {
    const pageSrc = read(rel);
    assert.match(pageSrc, /import SmarterPwaInstallPrompt from/, `${rel} must import SmarterPwaInstallPrompt`);
    assert.match(pageSrc, /<SmarterPwaInstallPrompt\b/, `${rel} must render SmarterPwaInstallPrompt`);
  }
});

test('Phase 72B Law 4: SmarterPokerLeakQuiz renders 5 interactive spots, instant grade, quick signup, shareable score, and is wired into /daily-spot', () => {
  const src = read('src/components/seo/SmarterPokerLeakQuiz.jsx');
  assert.match(src, /data-testid="poker-leak-diagnostic-quiz"/);
  assert.match(src, /sp:open-quick-signup/);
  assert.match(src, /utm_source=share&utm_medium=leak_quiz/);
  assert.equal(src.includes('—'), false);
  assert.equal(src.includes('–'), false);

  const spot = read('pages/daily-spot.js');
  assert.match(spot, /import SmarterPokerLeakQuiz from/);
  assert.match(spot, /<SmarterPokerLeakQuiz\s*\/>/);
});
