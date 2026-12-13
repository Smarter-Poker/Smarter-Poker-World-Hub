import assert from 'node:assert/strict';

// Read just the displayed problem. Enumerate the entire remaining deck, with
// no dependency on the author's hand-class counter, inputs or answer key.
export function enumerateVisibleCombos(prompt) {
  const deck = [...'AKQJT98765432'].flatMap(rank => [...'shdc'].map(suit => rank + suit));
  const match = /^You Have (\S+ \S+)\. The Board Is (.+)\. How Many Exact Combinations Remain In \{([^}]+)\} After Removing Those Cards\?$/.exec(prompt);
  assert.ok(match, prompt);
  const board = match[2].split(' ');
  const removed = [...match[1].split(' '), ...board];
  assert.ok([3, 4, 5].includes(board.length));
  assert.equal(new Set(removed).size, removed.length);
  const available = deck.filter(card => !removed.includes(card));
  assert.equal(available.length, 52 - removed.length);
  const range = match[3].split(', ');
  assert.equal(new Set(range).size, range.length);
  const counts = new Map(range.map(key => [key, 0]));
  let examined = 0;
  for (let i = 0; i < available.length; i++) {
    const a = available[i];
    for (let j = i + 1; j < available.length; j++) {
      const b = available[j];
      const suffix = a[0] === b[0] ? '' : a[1] === b[1] ? 's' : 'o';
      const key = a[0] + b[0] + suffix;
      if (counts.has(key)) counts.set(key, counts.get(key) + 1);
      examined++;
    }
  }
  // A valid class may be completely blocked, e.g. 88 with three eights visible.
  const ranks = 'AKQJT98765432';
  for (const name of range) {
    assert.match(name, /^[AKQJT2-9]{2}[so]?$/);
    if (name.length === 2) assert.equal(name[0], name[1]);
    else assert.ok(ranks.indexOf(name[0]) < ranks.indexOf(name[1]));
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return { removed, examined, counts: [...counts], total };
}
