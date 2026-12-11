// Older bookmarks start at the first teaching point. "last" is used when reading backwards.
export function normalizeReaderPage(value) {
  if (value === 'last') return value;
  if (typeof value !== 'number' && typeof value !== 'string') return 1;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 1;
}

export function readerPageSuffix(value) {
  const page = normalizeReaderPage(value);
  return page === 1 ? '' : `&step=${page}`;
}
