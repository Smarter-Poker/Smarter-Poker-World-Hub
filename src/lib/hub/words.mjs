// Every phrase the directory shows, by short name. English is the source; the
// translation files must hold the same names (see hub-find-your-way.test.mjs).
export const WORDS = Object.freeze({
  looking: 'What Are You Looking For?', close: 'Close', placeholder: 'Try Join A Club Or Trivia',
  matches: 'Best Matches', nothing: 'Nothing Matched That', another: 'Try Another Word, Or Browse Everything.',
  everything: 'See Everything', help: 'Get Help', know: 'Get To Know Smarter.Poker', progress: '{0} Of {1} Done',
  hide: 'Hide This List', favorites: 'My Favorites', addFavorites: 'Add Favorites', change: 'Change', done: 'Done',
  tapAdd: 'Tap Add On Anything Below.', keep: 'Keep The Places You Use Most Right Here.', recent: 'Pick Up Where You Left Off',
  added: 'Added', add: 'Add', showMe: 'Show Me', howDoI: 'How Do I', takeMe: 'Take Me There', fullGuide: 'Read The Full Guide',
  news: 'New On Smarter.Poker', gotIt: 'Got It', display: 'Display And Language', language: 'Language', textSize: 'Text Size',
  normal: 'Normal', large: 'Large', largest: 'Largest', contrast: 'Stronger Contrast', still: 'Less Motion',
  simple: 'Simple Hub', simpleHint: 'Big Buttons With Plain Descriptions', english: 'Pages You Open May Still Be In English.',
  trouble: 'I Am Having Trouble', openIt: 'Open',
  xMenu: 'Menu',
  xMenuAbout: 'Every Shortcut, Plus Geeves, Who Can Answer Questions',
  xBack: 'Back',
  xBackAbout: 'Return To The Screen You Were On',
  xTraining: 'Lessons, Practice Games, Charts And Poker Tools',
  xMedia: 'Friends, News, Videos, Trivia And The Store',
  tapAnything: 'Tap Anything To Learn What It Does',
  whatsThis: "What's This?",
  lookTitle: 'What Were You Looking For?', lookHint: 'Tell Us In A Few Words. Please Leave Out Names And Personal Details.',
  lookSend: 'Send', lookThanks: 'Thank You. We Read Every One.', lookFailed: 'That Did Not Send. Please Try Again.',
  'new-0': 'Practice At A Real Table Against The Computer', 'new-1': 'Follow Simple Steps For The Things Players Ask Most',
  'new-2': 'Tap Anything On Your Hub To Learn What It Does', 'new-3': 'Pick Your Language, Text Size And A Simpler Hub',
});
export const phrase = (words, name, ...values) =>
  (words?.words?.[name] ?? WORDS[name] ?? name).replace(/\{(\d)\}/g, (_, n) => values[n] ?? '');

// "name|text" per line; a task holds its title and three steps.
export function readTranslation(source) {
  const [categories, about, tasks, trouble, checklist, words] = source.trim().split(/\n===\n/)
    .map(part => Object.fromEntries(part.trim().split('\n').map(line => {
      const [name, ...text] = line.split('|');
      return [name, text.length > 1 ? text : text[0]];
    })));
  return Object.freeze({ categories, about, tasks, trouble, checklist, words });
}
