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

  it('blocks inline eslint-disable bypasses (hardens masked UniversalTrainingTable.tsx Card React #310 bug)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wh-hooks-gate-disable-'));
    try {
      const badFile = join(dir, 'SuppressedCard.tsx');
      writeFileSync(
        badFile,
        [
          '/* eslint-disable react-hooks/rules-of-hooks */',
          "import { useMemo } from 'react';",
          'export function SuppressedCard({ card }: { card: string }) {',
          "  if (card === '??') return null;",
          '  const rank = useMemo(() => card.slice(0, -1), [card]);',
          '  return <span>{rank}</span>;',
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

  it('fails closed on syntax/parse errors instead of silently reporting pass', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wh-hooks-gate-parse-'));
    try {
      const broken = join(dir, 'BrokenSyntax.jsx');
      writeFileSync(broken, 'export default function Broken( { return <div /> }\n');
      const res = await checkReactHooksRules({ rootDir: REPO_ROOT, files: [broken] });
      assert.equal(res.scanned, 1);
      assert.equal(res.violations.length, 1);
      assert.match(res.violations[0].message, /\[parse error\]/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches invalid hooks inside .mjs modules as well', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wh-hooks-gate-mjs-'));
    try {
      const badMjs = join(dir, 'badContext.mjs');
      writeFileSync(
        badMjs,
        [
          "import { useContext } from 'react';",
          'export function readValue(ctx, enabled) {',
          '  if (!enabled) return null;',
          '  return useContext(ctx);',
          '}',
          '',
        ].join('\n')
      );
      const res = await checkReactHooksRules({ rootDir: REPO_ROOT, files: [badMjs] });
      assert.equal(res.scanned, 1);
      assert.equal(res.violations.length, 1);
      assert.match(res.violations[0].message, /useContext/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('passes on valid top-level hook usage including pages/auth/login.js, pages/hub/messenger.js, and UniversalTrainingTable.tsx', async () => {
    const res = await checkReactHooksRules({
      rootDir: REPO_ROOT,
      files: [
        'pages/auth/login.js',
        'pages/hub/messenger.js',
        'src/components/training/UniversalTrainingTable.tsx',
        'src/lib/venueStatsContext.mjs',
      ],
    });
    assert.equal(res.scanned, 4);
    assert.deepEqual(res.violations, []);
  });

  it('is wired as a required step in .github/workflows/build-safety-gate.yml', () => {
    const wf = readFileSync(join(REPO_ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8');
    assert.match(wf, /node scripts\/ci\/check-react-hooks-rules\.mjs/);
    assert.match(wf, /__tests__\/react-hooks-rules-gate\.test\.mjs/);
  });
});
