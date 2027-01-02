import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWholeDiamonds } from '../src/lib/store/wholeDiamonds.mjs';

/* A gift of Diamonds cannot be taken back. Each form used to read the amount its own
   way, so "1e3" sent 1 from one and "1.5" was cut to 1 in another (2027-01-02). */
const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('only digits are an amount', () => {
  for (const [typed, amount] of [['1', 1], [' 25 ', 25], ['007', 7], ['2147483647', 2147483647]]) {
    assert.equal(parseWholeDiamonds(typed), amount, typed);
  }
  for (const typed of ['', ' ', '0', '-5', '+5', '1.5', '1,000', '1e3', '0x10', 'Infinity', '12abc', '٣', '2147483648', null, undefined]) {
    assert.equal(parseWholeDiamonds(typed), null, String(typed));
  }
});

test('every screen that sends Diamonds reads the amount with the shared rule', () => {
  const senders = ['src', 'pages']
    .flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true }).map((file) => `${dir}/${file}`))
    .filter((file) => /\.[jt]sx?$/.test(file) && !file.startsWith('pages/api/') && !/__tests__|\.test\./.test(file))
    .filter((file) => readFileSync(join(ROOT, file), 'utf8').includes('/api/store/diamond-transfer'));
  assert.ok(senders.length >= 1, 'no screen that sends Diamonds was found');
  assert.ok(senders.includes('src/components/store/DiamondWalletModal.jsx'), 'the wallet popup was not found');
  for (const file of senders) {
    assert.match(readFileSync(join(ROOT, file), 'utf8'), /\bparseWholeDiamonds\(/, `${file} sends Diamonds without parseWholeDiamonds`);
  }
});
