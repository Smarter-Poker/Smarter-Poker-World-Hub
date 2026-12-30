// A table size or start time after PLO does not describe a game variant.
export function omahaNotation(text) {
  return text.replace(/\bplo ([568])\b(?![ -]?(?:max|handed|players?|seats?|am|pm)\b|:)/gi, 'PLO$1');
}
