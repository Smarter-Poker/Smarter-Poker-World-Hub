// Both dock harnesses load JSX in a VM. Supply the real alias component
// with the same React and account formatter as the mounted dock.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import React from 'react';
import { BadgeCheck } from 'lucide-react';
import * as rewards from '../../src/lib/messenger/arenaRewards.mjs';
import * as dockState from '../../src/components/messenger/dock/dockState.mjs';

const source = readFileSync(new URL('../../src/components/messenger/dock/PokerAlias.jsx', import.meta.url), 'utf8');
const component = { exports: {} };
runInNewContext(transformSync(source, { loader: 'jsx', format: 'cjs' }).code, {
    React,
    module: component,
    exports: component.exports,
    require(spec) {
        if (spec === 'lucide-react') return { BadgeCheck };
        if (spec === '../../../lib/messenger/arenaRewards.mjs') return rewards;
        if (spec === './dockState.mjs') return dockState;
        throw new Error('Unknown alias dependency ' + spec);
    },
});
export default component.exports;
