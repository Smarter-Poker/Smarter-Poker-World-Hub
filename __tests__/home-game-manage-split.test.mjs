// The manage page loads each tab's heavy component on demand, so the first
// load carries only the active tab. A static import would pull every tab back
// into the page chunk without any visible change, so this pins it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../pages/hub/commander/home-games/[id]/manage.js', import.meta.url), 'utf8');
const HEAVY = ['HomePlanner', 'HomeListing', 'HomeRoster', 'HomeCommunity', 'HomeAnnouncement', 'RSVPManager', 'HomeGameLineup',
  'HostRosterPickerModal', 'HostCreateTableModal', 'TournamentList', 'TournamentEditModal', 'GameDesk'];

test('no heavy tab component is imported statically', () => {
  for (const name of HEAVY) {
    assert.doesNotMatch(page, new RegExp('^import\\s+' + name + '\\b', 'm'), name + ' must not be a static import');
    assert.match(page, new RegExp('const ' + name + '\\s*=\\s*tabChunk\\(\\(\\)\\s*=>\\s*import\\('), name + ' loads through tabChunk');
  }
  assert.match(page, /const tabChunk = \(load\) => dynamic\(load, \{ ssr: false \}\);/);
  assert.match(page, /import \{planner\} from '\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/src\/lib\/home-games\/plannerRpc';/);
});

test('HomePlanner still exports planner for its existing importers', () => {
  const planner = readFileSync(new URL('../src/components/home-games/HomePlanner.jsx', import.meta.url), 'utf8');
  assert.match(planner, /import \{planner\} from '\.\.\/\.\.\/lib\/home-games\/plannerRpc';\nexport \{planner\};/);
});
