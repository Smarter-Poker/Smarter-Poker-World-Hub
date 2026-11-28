// ----------------------------------------------------------------------------
// A MODULE NAME IS UNIQUE WITHOUT ITS CASE (law, 2026-11-28)
//
// src/components/messenger/dock/ held MessengerDock.jsx (the dock component)
// and messengerDock.mjs (its pure helpers). MessengerDockHost imports
// './dock/MessengerDock' with no extension. On Linux CI that can only mean the
// .jsx file. On a Mac (case-insensitive APFS) webpack tries '.mjs' before
// '.jsx', finds "MessengerDock.mjs" - really messengerDock.mjs - and imports
// the helpers module, whose default export is undefined. MessengerDockHost
// mounts in _app, so EVERY page of a Mac production build died with React
// error #130 ("Application error: a client-side exception has occurred"),
// while every CI run stayed green. Every local reproduction of a browser gate
// on the Mac Studio was measuring that crash instead of the page.
//
// The helpers now live in dockState.mjs. This law keeps two importable source
// files in one folder from ever again differing only by the case of their
// name, so an extensionless import means the same file on every filesystem.
// ----------------------------------------------------------------------------
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const IMPORTABLE = /\.(?:js|jsx|mjs|cjs|ts|tsx|json)$/;

test('no folder holds two importable modules whose names differ only by case', () => {
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
        .split('\0').filter(path => IMPORTABLE.test(path));
    const byStem = new Map();
    for (const path of files) {
        const stem = path.replace(IMPORTABLE, '');
        const key = stem.toLowerCase();
        if (!byStem.has(key)) byStem.set(key, new Set());
        byStem.get(key).add(stem);
    }
    const collisions = [...byStem.values()].filter(stems => stems.size > 1).map(stems => [...stems].sort().join(' <-> '));
    assert.deepEqual(collisions, [], `Rename one side so an extensionless import resolves to one file on macOS too:\n${collisions.join('\n')}`);
});

test('the Messenger dock host imports the dock component, not its helpers', () => {
    const files = execFileSync('git', ['ls-files', 'src/components/messenger/dock'], { cwd: root, encoding: 'utf8' }).split('\n');
    assert.ok(files.includes('src/components/messenger/dock/MessengerDock.jsx'));
    assert.ok(files.includes('src/components/messenger/dock/dockState.mjs'));
    assert.ok(!files.some(path => /\/messengerdock\.(?:m?js|cjs|ts)$/i.test(path)), 'a helpers file named like the dock component comes back');
});
