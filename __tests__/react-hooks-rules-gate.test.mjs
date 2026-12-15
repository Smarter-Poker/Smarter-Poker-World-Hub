import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { checkReactHooksRules } from '../scripts/ci/check-react-hooks-rules.mjs';

const REPO_ROOT = resolve(import.meta.dirname, '..');

describe('React Rules of Hooks CI Gate (hardens Dec 14 /auth/login React #321 crashes)', () => {
  it('catches the exact PR #4005 failure class (useMemo nested inside useEffect)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wh-hooks-gate-'));
    try {
      const badFile = join(dir, 'BrokenLogin.jsx');
      writeFileSync(
        badFile,
        [
          "import { useEffect, useMemo } from 'react';",
          'export default function BrokenLogin({ query }) {',
          '  useEffect(() => {',
          '    const handoff = useMemo(() => query?.src || null, [query]);',
          '    if (handoff) console.log(handoff);',
          '  }, [query]);',
          '  return <div />;',
          '}',
          '',
        ].join('\n')
      );
      const res = await checkReactHooksRules({ rootDir: REPO_ROOT, files: [badFile] });
      assert.equal(res.scanned, 1);
      assert.equal(res.violations.length, 1);
      assert.match(res.violations[0].message, /useMemo/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches conditional hooks in TypeScript TSX files as well', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wh-hooks-gate-ts-'));
    try {
      const badTsx = join(dir, 'ConditionalHook.tsx');
      writeFileSync(
        badTsx,
        [
          "import { useState } from 'react';",
          'export function ConditionalHook({ enabled }: { enabled: boolean }) {',
          '  if (enabled) {',
          '    const [v] = useState<number>(0);',
          '    return <span>{v}</span>;',
          '  }',
          '  return null;',
          '}',
          '',
        ].join('\n')
      );
      const res = await checkReactHooksRules({ rootDir: REPO_ROOT, files: [badTsx] });
      assert.equal(res.scanned, 1);
      assert.equal(res.violations.length, 1);
      assert.match(res.violations[0].message, /useState/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes on valid top-level hook usage including pages/auth/login.js and pages/hub/messenger.js', async () => {
    const res = await checkReactHooksRules({
      rootDir: REPO_ROOT,
      files: ['pages/auth/login.js', 'pages/hub/messenger.js'],
    });
    assert.equal(res.scanned, 2);
    assert.deepEqual(res.violations, []);
  });

  it('is wired as a required step in .github/workflows/build-safety-gate.yml', () => {
    const wf = readFileSync(join(REPO_ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8');
    assert.match(wf, /node scripts\/ci\/check-react-hooks-rules\.mjs/);
    assert.match(wf, /__tests__\/react-hooks-rules-gate\.test\.mjs/);
  });
});
