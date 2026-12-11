import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('pages/_document.js embeds a valid Speculation Rules API block for moderate public route prefetching', () => {
  const src = fs.readFileSync(path.join(ROOT, 'pages/_document.js'), 'utf8');
  assert.match(src, /type="speculationrules"/);
  // The rules text lives in src/lib/security/inlineScripts.js since 2026-12-10,
  // because the CSP names every inline script by its hash.
  assert.match(src, /__html: SPECULATION_RULES_SCRIPT/);
  const rules = fs.readFileSync(path.join(ROOT, 'src/lib/security/inlineScripts.js'), 'utf8');
  assert.match(rules, /eagerness:\s*'moderate'/);
  assert.match(rules, /href_matches:\s*'\/tools\/\*'/);
  assert.match(rules, /href_matches:\s*'\/learn\/\*'/);
  assert.match(rules, /href_matches:\s*'\/glossary\/\*'/);
  assert.match(rules, /href_matches:\s*'\/compare\/\*'/);
  assert.match(rules, /href_matches:\s*'\/hub\/poker-near-me\/\*'/);
  assert.match(rules, /not:\s*\{\s*href_matches:\s*'\/api\/\*'\s*\}/);
  assert.match(rules, /not:\s*\{\s*href_matches:\s*'\/auth\/\*'\s*\}/);
});
