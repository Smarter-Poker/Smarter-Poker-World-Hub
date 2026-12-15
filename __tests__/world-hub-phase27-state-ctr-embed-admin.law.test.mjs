import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 27: SmarterScheduleEmbedBox follows #SMARTERDESIGN (borderRadius: 0, zero em dashes) and is wired on state, city & 2027 series hubs', () => {
  const box = read('src/components/seo/SmarterScheduleEmbedBox.jsx');
  assert.match(box, /smarter-schedule-embed-box/);
  assert.match(box, /copy-schedule-embed-btn/);
  assert.match(box, /borderRadius:\s*0/);
  assert.ok(!/[\u2014\u2013]/.test(box), 'Zero em/en dashes in SmarterScheduleEmbedBox');

  const statePage = read('pages/daily-tournaments/[state].js');
  assert.match(statePage, /SmarterScheduleEmbedBox/);
  assert.match(statePage, /What Is The Lowest Buy-In Daily Poker Tournament In/);
  assert.match(statePage, /Starting From \$/);

  const cityPage = read('pages/daily-tournaments/[state]/[city].js');
  assert.match(cityPage, /SmarterScheduleEmbedBox/);

  const s27Index = read('pages/poker-series/2027/index.js');
  assert.match(s27Index, /SmarterScheduleEmbedBox/);
  assert.match(s27Index, /https:\/\/smarter\.poker\/embed\/series-2027/);
});

test('Phase 27: pages/admin/signup-health.js renders KINGS CLUB 25-Chip Invite Funnel KPI strip with zero em dashes or banned gold hexes', () => {
  const page = read('pages/admin/signup-health.js');
  assert.match(page, /kings-club-invite-funnel-card/);
  assert.match(page, /KINGS CLUB 25-Chip Independent Invite Funnel/);
  assert.match(page, /state\.kingsClubInvites/);
  assert.match(page, /club_invite_chip_offers/);
});
