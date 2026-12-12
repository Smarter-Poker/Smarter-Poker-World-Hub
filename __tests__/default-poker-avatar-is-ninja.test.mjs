import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('default poker avatar across World Hub is the Shadow Ninja when none is selected', () => {
  const tableAvatars = read('src/lib/tableAvatars.js');
  assert.match(tableAvatars, /export const HERO_DEFAULT_AVATAR = '\/avatars\/table\/free_ninja\.webp';/);

  const trainingTable = read('src/components/poker/TrainingGameTable.jsx');
  assert.doesNotMatch(trainingTable, /free_fox\.webp/);

  const avatarContext = read('src/contexts/AvatarContext.jsx');
  assert.match(avatarContext, /id:\s*'free-arch-002'[\s\S]*?imageUrl:\s*'\/avatars\/free\/ninja\.webp'[\s\S]*?name:\s*'Shadow Ninja'/);
  assert.doesNotMatch(avatarContext, /free_shark|\/avatars\/free\/shark\.webp/);

  const avatarService = read('src/services/avatar-service.js');
  assert.match(avatarService, /imageUrl:\s*avatarData\?\.image \|\| '\/avatars\/free\/ninja\.webp'/);

  const avatarGallery = read('src/components/avatars/AvatarGallery.jsx');
  assert.match(avatarGallery, /currentAvatar\.imageUrl \|\| '\/avatars\/free\/ninja\.webp'/);

  assert.equal(fs.existsSync(path.join(root, 'public/avatars/table/free_ninja.webp')), true);
  assert.equal(fs.existsSync(path.join(root, 'public/avatars/table/free_ninja@2x.webp')), true);
  assert.equal(fs.existsSync(path.join(root, 'public/avatars/free/ninja.webp')), true);
});
