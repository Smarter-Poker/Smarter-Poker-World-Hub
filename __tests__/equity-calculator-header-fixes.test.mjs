import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');

test('Equity Calculator removes the top Training back button and keeps the image header', () => {
  const src = read('pages/hub/training/equity-calculator.js');

  assert.doesNotMatch(
    src,
    /sd-back-row/,
    'equity-calculator.js must not render the sd-back-row wrapper above the header',
  );
  assert.doesNotMatch(
    src,
    /<Link\b[^>]*href=["']\/hub\/training["'][\s\S]*?Training[\s\S]*?<\/Link>/,
    'equity-calculator.js must not render a Training back link to /hub/training',
  );
  assert.doesNotMatch(
    src,
    /import\s+Link\s+from\s+['"]next\/link['"]/,
    'equity-calculator.js must remove the unused next/link import',
  );
  assert.doesNotMatch(
    src,
    /\bArrowLeft\b/,
    'equity-calculator.js must remove the unused ArrowLeft icon import',
  );
  assert.match(
    src,
    /import\s+\{\s*X\s*\}\s+from\s+['"]lucide-react['"]/,
    'equity-calculator.js must retain the X icon import from lucide-react',
  );
  assert.match(
    src,
    /<div className=\{`sp-training-head \$\{at\.head\}`\}>\s*<BankrollImageHeader\s+art="training-equity-calculator"\s+title="Equity Calculator"/,
    'equity-calculator.js must render BankrollImageHeader directly inside .sp-training-head',
  );
});

test('Training masthead clips scene artwork cleanly inside the 14px chrome frame corners', () => {
  const css = read('src/styles/worlds/training.css');

  assert.match(
    css,
    /body\.world-training\s+\.sp-training-page-stage\s+\.sd-masthead\s*\{[^}]*overflow:\s*hidden;[^}]*overflow:\s*clip;/,
    'training.css must clip .sd-masthead overflow so scene corners cannot paint over the rounded chrome rim',
  );
  assert.match(
    css,
    /body\.world-training\s+\.sp-training-page-stage\s+\.sd-masthead\s*>\s*img\s*\{[^}]*border-radius:\s*0\s+12px\s+12px\s+0;/,
    'training.css must round the right corners of the direct .sd-masthead scene img to 12px (14px outer minus 2px border)',
  );
  assert.match(
    css,
    /border:\s*2px\s+solid\s+transparent\s+!important;[\s\S]*?border-radius:\s*14px\s+!important;[\s\S]*?var\(--sd-training-chrome\)\s+border-box\s+!important;/,
    'training.css rule 3 14px metallic chrome frame must remain intact',
  );
  assert.match(
    css,
    /\.sd-header-help\s*\{\s*--sd-help-border:\s*2px;\s*--sd-help-rim:\s*2px;\s*\}/,
    'training.css rule 3a help-icon clearance variables must remain intact',
  );
});
