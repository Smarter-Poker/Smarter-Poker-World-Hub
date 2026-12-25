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
  newPractice: 'Practice At A Real Table Against The Computer', newSteps: 'Follow Simple Steps For The Things Players Ask Most',
  newExplain: 'Tap Anything On Your Hub To Learn What It Does', newDisplay: 'Pick Your Language, Text Size And A Simpler Hub',
  cutTitle: 'Customize My Shortcuts',
  cutBoxes: 'Blue Boxes',
  cutLeft: 'Left Box',
  cutRight: 'Right Box',
  cutAutoLeft: 'Automatic: The Club You Last Played',
  cutAutoRight: 'Automatic: Your Tournament Or Next Free Buy',
  cutNone: 'Nothing',
  cutSeat: 'The Left Box Takes You To Your Table While You Hold A Seat, And To Your Tournament When It Is About To Start.',
  cutRow: 'Bottom Row ({0} Of {1} Pinned)',
  cutUp: 'Move Up',
  cutRemove: 'Remove',
  cutEmpty: 'Nothing Pinned Yet. The Row Shows Where You Went Last.',
  cutAdd: 'Add A Page, Club Or Feature',
  cutTry: 'Try A Club Name Or Tournaments',
  cutFrom: 'To Keep A Player Or Poker Room, Open It And Tap Add To My Hub.',
  cutFull: 'Your Row Is Full. Remove One To Add Another.',
  cutSearching: 'Searching',
  cutDown: 'Page Search Is Not Available Right Now.',
  cutReset: 'Reset To Automatic',
  savedHere: 'Saved On This Device Only. Check Your Connection And Try Again.',
  cutClubs: 'My Clubs',
  cutPlaces: 'Saved And Recent Places',
  cutFeatures: 'Features',
  'kind-page': 'Social Page',
  'kind-club': 'Poker Arena Club',
  'kind-player': 'Player',
  'kind-room': 'Poker Room',
  'kind-feature': 'Feature',
  cutRequests: 'Cash Out Requests',
  cutGone: 'No Longer Here',
  cutEdit: 'Edit',
  rowMine: 'My Shortcuts',
  rowMixed: 'Shortcuts And Recent',
  addHub: 'Add To My Hub',
  onHub: 'On My Hub',
  pinned: 'Pinned To Your World Hub',
  unpinned: 'Removed From Your World Hub',
  hubFull: 'Your Hub Row Is Full. Tap Edit On The World Hub To Remove One.',
  newBoxes: 'Choose What Your Blue Boxes And Bottom Row Show',
  newPins: 'Tap Add To My Hub On Any Page You Want To Keep',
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
