// What returning players see once, newest first. To announce something, add an
// entry with a new id; players who closed the last one will see only the new one.
export const WHATS_NEW = Object.freeze([
  Object.freeze({
    id: '2026-12-22',
    items: Object.freeze([
      { open: 'practice-table', text: 'Practice At A Real Table Against The Computer' },
      { task: true, text: 'Follow Simple Steps For The Things Players Ask Most' },
      { explain: true, text: 'Tap Anything On Your Hub To Learn What It Does' },
      { open: 'display', text: 'Pick Your Language, Text Size And A Simpler Hub' },
    ]),
  }),
]);
export const LATEST_NEWS = WHATS_NEW[0].id;
export const unseenNews = seenId => {
  const at = WHATS_NEW.findIndex(entry => entry.id === seenId);
  return WHATS_NEW.slice(0, at < 0 ? 1 : at).flatMap(entry => entry.items);
};
