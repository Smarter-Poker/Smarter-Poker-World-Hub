/** Every test file of this repository that `node --test` runs, wherever it lives. */
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const TEST = /\.test\.m?js$/;

/** Not `e2e`: those need a browser and the published site. Not `archive`: nothing serves it. */
export function testFiles(root) {
    const found = [];
    const walk = (folder, deep) => {
        if (!existsSync(join(root, folder))) return;
        for (const entry of readdirSync(join(root, folder), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            const path = `${folder}/${entry.name}`;
            if (entry.isDirectory()) {
                if (deep && entry.name !== 'node_modules') walk(path, deep);
            } else if (TEST.test(entry.name) && !entry.name.startsWith('_test-guards-exist')) found.push(path);
        }
    };
    for (const folder of ['__tests__', 'tests']) walk(folder, false);
    for (const folder of ['src', 'lib', 'pages', 'scripts', 'docs/agent-policy']) walk(folder, true);
    return found;
}

/** The folder a test kept beside its code is about: src/lib/rewards for src/lib/rewards/__tests__/x.test.mjs. */
export function besideCode(path) {
    const folder = dirname(path).replace(/\/__tests__$/, '');
    return /^(?:__tests__|tests)$/.test(folder) ? null : folder;
}
