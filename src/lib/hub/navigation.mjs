// Shared directory for the Hub, menu and Geeves. Keep this data portable and
// independent of artwork, browser state and account data. Only the destination
// may decide access. A search never joins, registers, pays or mutates settings.
function group(category, rows) {
  return rows.map(([id, label, href, description, keywords, action]) => Object.freeze({
    id, label, category, description, href,
    keywords: Object.freeze(keywords),
    ...(action ? { action } : {}),
  }));
}

export const HUB_DESTINATIONS = Object.freeze([
  ...group('Play Poker', [
    ['club-arena', 'Poker Arena', '/hub/club-arena', 'Open A Club To Find A Table Or Tournament',
      ['play poker', 'online poker', 'play poker online', 'play', 'cash', 'cash games', 'cash tables', 'find a table', 'poker clubs', 'private club', 'poker lobby', 'sit and go', 'spin', 'kings club', 'diamond arena']],
    ['join-club', 'Join A Club', '/hub/club-arena/clubs-list?join=true', 'Enter A Club Code To Request Access',
      ['join a club', 'join club', 'join poker club', 'find a club', 'club code', 'invite code', 'club invitation']],
    ['my-clubs', 'My Clubs', '/hub/club-arena/clubs-list', 'Browse Your Clubs And Unions', ['my club', 'club list', 'clubs', 'club memberships']],
    ['tournaments', 'Tournaments', '/hub/club-arena/tournaments', 'Browse Poker Arena Tournament Listings',
      ['tournament', 'tournament lobby', 'tournament schedule', 'mtt', 'register for a tournament']],
    ['freerolls', 'Daily Freerolls', '/freerolls', 'Find Free Poker Tournaments And Start Times',
      ['daily freerolls', 'freeroll', 'freerolls', 'free roll', 'free tournaments', 'free poker', 'free games', 'enter a freeroll']],
    ['home-games', 'Home Games', '/hub/home-games', 'Find Or Host A Local Game Night',
      ['home games', 'home game', 'play with friends', 'play with my friends', 'game night', 'host a game', 'private games']],
    ['my-poker-nights', 'My Poker Nights', '/hub/my-poker-nights', 'Check Home Game Invitations And Your Schedule',
      ['my home games', 'hosting', 'invitations', 'my schedule']],
    ['tournament-results', 'Tournament Results', '/hub/club-arena/tournament-results', 'Review Completed Poker Arena Events',
      ['tournament history', 'finishes', 'spin results']],
  ]),
  ...group('Learn Poker', [
    ['poker-academy', 'Poker Academy', '/hub/poker-academy', 'Start A Lesson Or Continue Your Course',
      ['academy', 'school', 'learn', 'learn poker', 'learn to play poker', 'how to play poker', 'beginner', 'first lesson', 'courses', 'study poker']],
    ['training', 'Training Games', '/hub/training', 'Choose A Practice Game Or Drill',
      ['training', 'practice', 'practise', 'gto', 'gto training', 'drills', 'improve my game', 'improve at poker']],
    ['practice-table', 'Practice Table', '/hub/training/academy/felt-lab', 'Play Practice Hands Against The Computer',
      ['practice table', 'practice poker', 'practice hands', 'practice game', 'practice seat', 'felt lab', 'play against the computer', 'demo table']],
    ['preflop-charts', 'Preflop Charts', '/hub/preflop-charts', 'Study Which Starting Hands To Play',
      ['pre flop', 'starting hands', 'ranges', 'range charts', 'memory games']],
    ['personal-assistant', 'Personal Assistant', '/hub/personal-assistant', 'Review Your Poker Decisions With Jarvis',
      ['jarvis', 'poker coach', 'analyze my game', 'review my mistakes']],
    ['leak-finder', 'Leak Finder', '/hub/personal-assistant/leaks', 'Look For Patterns In Your Play', ['leaks', 'weaknesses']],
    ['sandbox', 'Virtual Sandbox', '/hub/personal-assistant/sandbox', 'Explore Poker Scenarios', ['scenario archive', 'hand analysis']],
    ['rules', 'Poker Rules', '/rules', 'Read The Rules For Different Games', ['rules', 'variants']],
    ['glossary', 'Poker Glossary', '/glossary', 'Look Up Poker Terms', 
      ['terminology', 'dictionary', 'lingo', 'jargon', 'definitions', 'poker terms', 'rake', 'buy in', 'straddle', 'big blind', 'small blind', 'satellite', 'bounty', 'vpip']],
    ['training-progress', 'Training Progress', '/hub/training/progress', 'Review Your Practice Progress', ['my training', 'training stats']],
  ]),
  ...group('Games & Challenges', [
    ['trivia', 'Trivia', '/hub/trivia', 'Test Your Poker Knowledge', ['trivia', 'poker trivia', 'trivia games', 'quiz', 'daily trivia', 'play trivia', 'game show']],
    ['trivia-pvp', 'Trivia 1v1', '/hub/trivia/pvp', 'Explore Head-To-Head Trivia', ['pvp', 'one on one', 'multiplayer trivia']],
    ['trivia-stats', 'Trivia Stats', '/hub/trivia/stats', 'Check Your Trivia Record', ['quiz results']],
    ['trivia-leaderboard', 'Trivia Leaderboard', '/hub/trivia/leaderboard', 'Check Trivia Rankings', ['trivia ranks']],
    ['challenges', 'Training Challenges', '/hub/training/challenges', 'Review Training Goals And Challenges', ['training goals']],
    ['daily-challenge', 'Daily Challenge', '/hub/training/daily-challenge', 'Try The Daily Training Challenge', ['daily practice']],
    ['training-leaderboard', 'Training Leaderboard', '/hub/training/leaderboard', 'View Training Rankings', ['training ranks']],
  ]),
  ...group('Poker Tools', [
    ['poker-tools', 'Odds Calculator', '/hub/poker-tools', 'Compare Hands And Calculate Poker Odds',
      ['calculator', 'poker calculator', 'odds', 'holdem', 'omaha', 'plo']],
    ['bankroll-manager', 'Bankroll Manager', '/hub/bankroll-manager', 'Track Your Sessions And Results',
      ['bankroll', 'bank roll', 'track my winnings', 'track results', 'track sessions', 'log a session', 'profits', 'losses']],
    ['toke-tracker', 'Toke Tracker', '/hub/toke-tracker', 'Track Dealer Tips, Shifts And Earnings',
      ['dealer tips', 'tips', 'work schedule', 'downs', 'dealer tools', 'tokes']],
    ['hand-history', 'Hand History', '/hub/club-arena/hand-history', 'Review Or Replay Past Poker Arena Hands',
      ['history', 'hand histories', 'hand replay', 'my hands']],
    ['stats', 'Player Stats', '/hub/club-arena/stats', 'Review Your Poker Arena Performance',
      ['stats', 'statistics', 'my stats', 'player statistics']],
    ['session-history', 'Session History', '/hub/session-history', 'Review Your Previous Sessions', ['sessions', 'session results']],
    ['equity-calculator', 'Equity Calculator', '/hub/training/equity-calculator', 'Compare Hand Equity', ['equity']],
    ['icm-calculator', 'ICM Calculator', '/hub/training/icm-calculator', 'Explore Tournament Stack Values', ['icm']],
    ['hand-lab', 'Hand Lab', '/hub/training/hand-lab', 'Study A Hand In Training', ['study hands']],
  ]),
  ...group('Find Live Poker', [
    ['poker-near-me', 'Poker Near Me', '/hub/poker-near-me/lobby', 'Discover Poker Rooms And Events Near You',
      ['near me', 'nearby', 'live poker', 'casino', 'casinos', 'find a casino', 'poker room near me', 'local poker', 'poker rooms near me']],
    ['venues', 'Poker Rooms', '/hub/poker-near-me/venues', 'Browse The Venue Directory', ['venues', 'live venues', 'card rooms']],
    ['map', 'Poker Map', '/hub/poker-near-me/map', 'View Poker Venues On A Map', ['map', 'locations', 'directions']],
    ['events-calendar', 'Events Calendar', '/hub/events-calendar', 'Explore Upcoming Poker Events', ['events', 'calendar', 'tournament calendar']],
    ['daily-tournaments', 'Daily Tournaments', '/hub/daily-tournaments', 'Find Local Tournament Schedules', ['live tournaments', 'local tournaments']],
    ['series', 'Poker Series', '/hub/poker-near-me/series', 'Find Tournament Series', ['series schedules']],
    ['saved-venues', 'Saved Venues', '/hub/poker-near-me/saved', 'Return To Saved Poker Rooms', ['favorite venues']],
    ['my-tournaments', 'My Tournaments', '/hub/my-tournaments', 'See Your Tournament History At Commander Venues', ['venue results']],
  ]),
  ...group('Social & Friends', [
    ['social-media', 'Social Media', '/hub/social-media', 'Read And Share Posts With Other Players', ['feed', 'social feed', 'community', 'posts']],
    ['messenger', 'Messenger', '/hub/messenger', 'Read And Send Messages',
      ['messages', 'inbox', 'dm', 'dms', 'chat', 'direct messages', 'send a message', 'message someone', 'message a friend']],
    ['friends', 'Friends', '/hub/friends', 'Find Friends And Review Requests', ['friend requests', 'add a friend', 'find players', 'connect with friends']],
    ['social-pages', 'Social Pages', '/hub/social-pages', 'Explore Community Pages', ['groups', 'pages', 'following']],
    ['saved-posts', 'Saved Posts', '/hub/saved-posts', 'Return To Posts You Saved', ['bookmarked posts']],
    ['reels', 'Reels', '/hub/reels', 'Watch Short Videos', ['clips', 'shorts']],
  ]),
  ...group('News & Videos', [
    ['news', 'News', '/hub/news', 'Read Poker Headlines And Strategy Articles', ['poker news', 'breaking news', 'articles']],
    ['video-library', 'Video Library', '/hub/video-library', 'Browse Poker Videos', ['videos', 'watch poker', 'poker videos']],
    ['watch-later', 'Watch Later', '/hub/video-library?filter=watchlater', 'Open Your Watch Later List', ['saved videos']],
    ['watch-history', 'Watch History', '/hub/video-library?filter=history', 'Revisit Videos You Watched', ['video history']],
  ]),
  ...group('Rewards & Store', [
    ['wallet', 'Diamond Wallet', null, 'Check Your Diamond Balance', ['wallet', 'diamonds', 'balance', 'my diamonds'], 'wallet'],
    ['player-wallet', 'Player Wallet', '/hub/club-arena/wallet', 'Review Your Poker Arena Wallet',
      ['my chips', 'chips', 'chip balance', 'club chips', 'promo wallet', 'promo chips', 'club wallet']],
    ['wallet-guide', 'Which Wallet Is Which', '/guides/features/reading-a-wallet-or-cashier-record/wallet', 'Learn What Each Balance Is For',
      ['wallet guide', 'wallets explained', 'balances explained', 'currencies', 'currency', 'what are diamonds']],
    ['cashier', 'Cashier', '/hub/club-arena/cashier', 'Open Your Club Cashier',
      ['club cashier', 'request chips', 'chip requests', 'chip request', 'get chips']],
    ['transactions', 'Transaction History', '/hub/club-arena/transactions', 'Review Poker Arena Transactions', ['ledger', 'transfers']],
    ['diamond-store', 'Diamond Store', '/hub/diamond-store', 'Explore Diamond Options', ['buy diamonds', 'diamond shop']],
    ['vip-membership', 'VIP Membership', '/hub/vip-membership', 'Compare VIP Membership Options', ['vip', 'subscription', 'vip plans']],
    ['daily-rewards', 'Daily Rewards', '/hub/daily-rewards', 'Open Your World Hub Passport', ['rewards', 'daily bonus', 'passport', 'streak']],
    ['new-player-rewards', 'New Player Rewards', '/hub/new-player-rewards', 'Review Your Welcome Rewards', ['welcome package', 'free spin']],
    ['marketplace', 'Marketplace', '/hub/merch-store', 'Shop For Poker Gear', ['shop', 'store', 'merchandise', 'merch']],
    ['orders', 'My Orders', '/hub/diamond-store/orders', 'View Your Store Orders', ['order history', 'purchases']],
  ]),
  ...group('Manage A Club', [
    ['club-commander', 'Club Commander', null, 'Manage A Live Poker Room', ['commander', 'venue management', 'run a poker room'], 'commander'],
    ['create-club', 'Create A Club', '/hub/club-arena?create=club', 'Start Setting Up A Poker Club', ['create club', 'start a club', 'new club']],
    ['players', 'Club Members', '/hub/club-arena/players', 'Open Player Management For Your Club', ['player management', 'manage members']],
    ['club-data', 'Club Data', '/hub/club-arena/data', 'View Club Reports With Authorized Access', ['club reports', 'manage a club', 'club finances']],
    ['agents', 'Agent Management', '/hub/club-arena/agent-management', 'Manage Your Club Agents', ['agents', 'agent tools']],
    ['invite', 'Invite A Friend', '/hub/club-arena/invite', 'Find Your Club Invitation Options', ['invite friends', 'invite a player', 'share club']],
  ]),
  ...group('My Account', [
    ['hub', 'World Hub', '/hub', 'Return To The Main Lobby', ['hub', 'home', 'main menu', 'main lobby', 'go home', 'back to the hub', 'back to hub']],
    ['profile', 'My Profile', '/hub/profile', 'View Your Player Profile', ['profile', 'my page']],
    ['profile-edit', 'Edit Profile', '/hub/profile-edit', 'Update Your Profile And Photo',
      ['edit my profile', 'avatar', 'profile picture', 'change my picture', 'change my avatar', 'change my profile picture', 'username']],
    ['settings', 'Settings', '/hub/settings?section=account', 'Manage Your Account And Security', ['account', 'preferences', 'password', 'security']],
    ['privacy', 'Privacy', '/hub/settings?section=privacy', 'Adjust Your Privacy Settings', ['privacy settings']],
    ['notifications', 'Notifications', '/hub/notifications', 'Check Your Latest Updates', ['alerts', 'bell'], 'notifications'],
    ['notification-settings', 'Notification Settings', '/hub/settings?section=notifications', 'Choose Which Alerts You Receive',
      ['push', 'push notifications', 'enable notifications', 'turn on notifications', 'disable notifications']],
    ['customize', 'Customize My Hub', null, 'Choose Which Cards Appear On Your Hub', ['customize', 'customize hub', 'hide cards', 'show cards'], 'customize'],
    ['shortcuts', 'Customize My Shortcuts', '/hub?panel=shortcuts', 'Choose Your Blue Boxes And The Pages In Your Bottom Row',
      ['shortcuts', 'my shortcuts', 'blue boxes', 'pin a page', 'pinned pages', 'bottom row', 'add to my hub', 'save a page']],
    ['display', 'Display And Language', '/hub?panel=display', 'Choose Text Size, Contrast, Motion And Language',
      ['language', 'spanish', 'espanol', 'portuguese', 'french', 'german', 'translate', 'larger text', 'text size', 'bigger text', 'accessibility', 'high contrast', 'reduce motion', 'simple hub', 'simple mode']],
    ['help', 'Help And Support', '/hub/help', 'Read Answers Or Find Support', ['help', 'faq', 'support', 'get help', 'geeves', 'contact support']],
    ['guides', 'Guides', '/guides', 'Read Step-By-Step Instructions', ['tutorials', 'instructions', 'user guide']],
  ]),
]);

const byId = new Map(HUB_DESTINATIONS.map(item => [item.id, item]));

export function getHubDestination(id) {
  return byId.get(id);
}

// Match player language, never an arbitrary URL. Keep the strict matcher
// separate from suggestions so a typo cannot trigger an unrelated action.
function normalize(text) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const exact = new Map();
const index = HUB_DESTINATIONS.map(item => {
  const label = normalize(item.label);
  const names = new Set([label, normalize(item.id), ...item.keywords.map(normalize)]);
  for (const name of names) exact.set(name, item);
  return {
    item, label,
    words: new Set([...names].flatMap(name => name.split(' '))),
    context: new Set(normalize(item.category + ' ' + item.description).split(' ')),
  };
});

function queryText(query) {
  if (typeof query !== 'string' || query.length > 256) return '';
  const text = normalize(query);
  if (exact.has(text)) return text;
  return text.replace(/^(?:please |hey geeves |geeves )/, '')
    .replace(/^show me where to /, '')
    .replace(/^(?:where (?:is|are|can i|do i|to)|wheres|how (?:do|can) i|how to|can you|i (?:want|need) to|im looking for|take me to|show me) /, '')
    .replace(/^(?:get back to|get to|open|go to|find|locate|access|see|view|check) /, '')
    .replace(/^(?:the|a|an) /, '').replace(/ please$/, '');
}

function exactMatch(text) {
  return exact.get(text) ?? exact.get(text.replace(/^my /, ''));
}

export function matchHubDestination(query) {
  return exactMatch(queryText(query));
}

// One insertion, deletion, replacement or adjacent transposition. Short
// abbreviations such as ICM, DM and VIP require literal matches.
function oneEdit(a, b) {
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) {
    return a.slice(i + Number(a.length > b.length)) === b.slice(i + Number(b.length > a.length));
  }
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

function termScore(term, entry, fuzzy) {
  if (entry.words.has(term)) return 8;
  for (const word of entry.words) if (word.startsWith(term)) return 5;
  if (entry.context.has(term)) return 3;
  if (fuzzy) {
    for (const word of entry.words) if (oneEdit(term, word)) return 2;
  }
  return 0;
}

const filler = new Set(['my', 'a', 'an', 'the', 'for', 'and', 'to', 'with', 'of', 'in', 'me']);

export function searchHubDestinations(query, limit = 12) {
  if (!Number.isSafeInteger(limit) || limit < 1) return [];
  const text = queryText(query);
  if (!text) return [];
  const best = exactMatch(text);
  const terms = [...new Set(text.split(' ').filter(term => !filler.has(term)))];
  const matches = [];
  for (const entry of index) {
    let score = 0;
    if (entry.item === best) score = Infinity;
    else if (entry.label.startsWith(text)) score = 100 + terms.length * 8;
    else if (terms.length) {
      for (const term of terms) {
        const weight = termScore(term, entry, !best);
        if (!weight) { score = 0; break; }
        score += weight;
      }
    }
    if (score) matches.push({ item: entry.item, score });
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, limit).map(match => match.item);
}
