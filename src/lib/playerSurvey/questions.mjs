/**
 * Smarter.poker Player Survey catalog, version 2.
 * Honest players finish in about seven minutes. Quality items are mixed in.
 */

import { wordCount } from './readingFloor.mjs';
import { shuffleWithSeed } from './shuffle.mjs';

export { wordCount };

const PREFER = { id: 'prefer_not', label: "I'd Prefer Not To Answer" };

function opts(pairs) {
  return pairs.map(([id, label]) => ({ id, label }));
}

export const SECTIONS = [
  { id: 'basics', title: 'Basics' },
  { id: 'devices', title: 'Devices And Tech' },
  { id: 'interests', title: 'Interests' },
  { id: 'spending', title: 'Spending' },
  { id: 'poker', title: 'Poker Profile' },
  { id: 'grids', title: 'Play Habits' },
  { id: 'open', title: 'Your Words' },
  { id: 'site', title: 'Your Smarter.Poker Experience' },
];

const AGE_OPTIONS = opts([
  ['18_24', '18 To 24'],
  ['25_34', '25 To 34'],
  ['35_44', '35 To 44'],
  ['45_54', '45 To 54'],
  ['55_64', '55 To 64'],
  ['65_plus', '65 Or Older'],
]);

const FREQ = opts([
  ['never', 'Never'],
  ['rarely', 'Rarely'],
  ['sometimes', 'Sometimes'],
  ['often', 'Often'],
  ['very_often', 'Very Often'],
]);

export const QUESTIONS = [
  { id: 'age_range', section: 'basics', type: 'single', required: true, prompt: 'What Is Your Age Range?', options: AGE_OPTIONS, ordered: true },
  { id: 'birth_year', section: 'basics', type: 'single', required: true, prompt: 'Which Birth Year Range Fits You?', options: opts([['2002_2008', '2002 To 2008'], ['1992_2001', '1992 To 2001'], ['1982_1991', '1982 To 1991'], ['1972_1981', '1972 To 1981'], ['1962_1971', '1962 To 1971'], ['1961_earlier', '1961 Or Earlier']]), ordered: true },
  { id: 'gender', section: 'basics', type: 'single', required: true, prompt: 'How Do You Describe Your Gender?', options: opts([['woman', 'Woman'], ['man', 'Man'], ['nonbinary', 'Nonbinary'], ['self_describe', 'Prefer To Self Describe']]) },
  { id: 'country', section: 'basics', type: 'single', required: true, prompt: 'Which Country Do You Live In?', options: opts([['US', 'United States'], ['CA', 'Canada'], ['GB', 'United Kingdom'], ['AU', 'Australia'], ['MX', 'Mexico'], ['OTHER', 'Another Country']]) },
  { id: 'region', section: 'basics', type: 'single', required: true, prompt: 'Which State Or Province Do You Live In?', options: opts([['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'], ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District Of Columbia'], ['FL', 'Florida'], ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'], ['OTHER', 'Outside The United States']]), ordered: true },
  { id: 'postal_code', section: 'basics', type: 'text', required: true, prompt: 'What Is Your ZIP Or Postal Code?', maxLength: 12 },
  { id: 'education', section: 'basics', type: 'single', required: true, prompt: 'What Is The Highest Level Of Education You Completed?', options: opts([['hs', 'High School'], ['some_college', 'Some College'], ['associate', 'Associate Degree'], ['bachelor', 'Bachelor Degree'], ['graduate', 'Graduate Degree'], ['other', 'Other']]), ordered: true },
  { id: 'employment', section: 'basics', type: 'single', required: true, prompt: 'What Is Your Current Employment Status?', options: opts([['full_time', 'Full Time'], ['part_time', 'Part Time'], ['self', 'Self Employed'], ['student', 'Student'], ['retired', 'Retired'], ['disabled', 'Disabled'], ['not_working', 'Not Working Right Now']]) },
  { id: 'industry', section: 'basics', type: 'single', required: true, prompt: 'Which Industry Best Matches Your Work?', options: opts([['tech', 'Technology'], ['finance', 'Finance'], ['health', 'Health Care'], ['education', 'Education'], ['trades', 'Trades Or Construction'], ['hospitality', 'Hospitality'], ['retail', 'Retail'], ['government', 'Government'], ['other', 'Other Or Not Working']]) },
  { id: 'household_income', section: 'basics', type: 'single', required: false, optional: true, prompt: 'What Is Your Household Income Range? This One Is Optional.', options: opts([['under_25', 'Under 25,000'], ['25_50', '25,000 To 49,999'], ['50_75', '50,000 To 74,999'], ['75_100', '75,000 To 99,999'], ['100_150', '100,000 To 149,999'], ['150_plus', '150,000 Or More']]), ordered: true },
  { id: 'household_size', section: 'basics', type: 'single', required: true, prompt: 'How Many People Live In Your Household?', options: opts([['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5_plus', '5 Or More']]), ordered: true },
  { id: 'marital_status', section: 'basics', type: 'single', required: false, optional: true, prompt: 'What Is Your Marital Status? This One Is Optional.', options: opts([['single', 'Single'], ['married', 'Married'], ['partner', 'Living With A Partner'], ['divorced', 'Divorced Or Separated'], ['widowed', 'Widowed']]) },
  { id: 'has_kids', section: 'basics', type: 'single', required: false, optional: true, prompt: 'Do You Have Children Under 18 At Home? This One Is Optional.', options: opts([['yes', 'Yes'], ['no', 'No']]) },
  { id: 'home_ownership', section: 'basics', type: 'single', required: true, prompt: 'Do You Own Or Rent Your Home?', options: opts([['own', 'Own'], ['rent', 'Rent'], ['other', 'Other Arrangement']]) },

  { id: 'phone_os', section: 'devices', type: 'single', required: true, prompt: 'Which Phone Do You Use Most?', options: opts([['iphone', 'iPhone'], ['android', 'Android'], ['other', 'Other Or None']]) },
  { id: 'devices_owned', section: 'devices', type: 'multi', required: true, prompt: 'Which Devices Do You Own? Select All That Apply.', options: opts([['phone', 'Phone'], ['tablet', 'Tablet'], ['pc', 'PC Or Mac'], ['console', 'Game Console'], ['none_extra', 'Phone Only']]) },
  { id: 'carrier_type', section: 'devices', type: 'single', required: true, prompt: 'What Kind Of Phone Carrier Do You Use?', options: opts([['major', 'Major National Carrier'], ['prepaid', 'Prepaid Or Value Carrier'], ['wifi', 'Mostly Wi Fi Calling'], ['none', 'No Mobile Plan']]) },
  { id: 'gaming_hours', section: 'devices', type: 'single', required: true, prompt: 'How Many Hours A Week Do You Spend Gaming, Including Poker?', options: opts([['0_2', '0 To 2'], ['3_6', '3 To 6'], ['7_12', '7 To 12'], ['13_20', '13 To 20'], ['21_plus', '21 Or More']]), ordered: true },

  { id: 'hobbies', section: 'interests', type: 'multi', required: true, prompt: 'Which Hobbies Do You Spend Time On? Select All That Apply.', options: opts([['poker', 'Poker'], ['sports', 'Sports'], ['fitness', 'Fitness'], ['travel', 'Travel'], ['music', 'Music'], ['cooking', 'Cooking'], ['outdoors', 'Outdoors'], ['gaming', 'Video Games'], ['investing', 'Investing']]) },
  { id: 'sports_follow', section: 'interests', type: 'single', required: true, prompt: 'Do You Follow Sports Teams?', options: opts([['yes_local', 'Yes, Local Teams'], ['yes_many', 'Yes, Several Sports'], ['sometimes', 'Sometimes'], ['no', 'No']]) },
  { id: 'fantasy_sports', section: 'interests', type: 'single', required: true, prompt: 'Do You Play Fantasy Sports?', options: opts([['yes_paid', 'Yes, Paid Contests'], ['yes_free', 'Yes, Free Leagues'], ['no', 'No']]) },
  { id: 'streaming_apps', section: 'interests', type: 'multi', required: true, prompt: 'Which Streaming Services Do You Use? Select All That Apply.', options: opts([['netflix', 'Netflix'], ['youtube', 'YouTube'], ['prime', 'Prime Video'], ['hulu', 'Hulu'], ['disney', 'Disney Plus'], ['twitch', 'Twitch'], ['none', 'None Of These']]) },
  { id: 'social_apps', section: 'interests', type: 'multi', required: true, prompt: 'Which Social Apps Do You Use Most? Select All That Apply.', options: opts([['facebook', 'Facebook'], ['instagram', 'Instagram'], ['x', 'X'], ['tiktok', 'TikTok'], ['reddit', 'Reddit'], ['discord', 'Discord'], ['none', 'None Of These']]) },
  { id: 'poker_creators', section: 'interests', type: 'multi', required: true, prompt: 'Which Poker Content Do You Watch Or Read? Select All That Apply.', options: opts([['creators', 'Creator Content'], ['facebook_videos', 'Random Facebook Videos'], ['youtube_videos', 'YouTube Videos'], ['shorts', 'Reels And Shorts'], ['streams', 'Live Streams'], ['podcasts', 'Poker Podcasts'], ['vlogs', 'Poker Vlogs'], ['training', 'Training Channels'], ['news', 'Poker News'], ['forums', 'Forums'], ['none', 'None Right Now']]) },

  { id: 'entertainment_spend', section: 'spending', type: 'single', required: true, prompt: 'About How Much Do You Spend Each Month On Entertainment?', options: opts([['under_50', 'Under 50'], ['50_100', '50 To 100'], ['100_250', '100 To 250'], ['250_500', '250 To 500'], ['500_plus', '500 Or More']]), ordered: true },
  { id: 'gaming_spend', section: 'spending', type: 'single', required: true, prompt: 'About How Much Do You Spend Each Month On Gaming And Poker?', options: opts([['under_50', 'Under 50'], ['50_100', '50 To 100'], ['100_250', '100 To 250'], ['250_500', '250 To 500'], ['500_plus', '500 Or More']]), ordered: true },
  { id: 'shopping_categories', section: 'spending', type: 'multi', required: true, prompt: 'Which Shopping Categories Do You Buy Most? Select All That Apply.', options: opts([['electronics', 'Electronics'], ['apparel', 'Apparel'], ['travel', 'Travel'], ['dining', 'Dining'], ['auto', 'Auto'], ['home', 'Home'], ['grocery', 'Grocery']]) },
  { id: 'purchase_intent', section: 'spending', type: 'multi', required: true, prompt: 'Are You Planning Any Of These Purchases In The Next Year? Select All That Apply.', options: opts([['car', 'A Car'], ['phone', 'A Phone'], ['travel', 'Travel'], ['computer', 'A Computer'], ['none', 'None Of These']]) },
  { id: 'credit_card_interest', section: 'spending', type: 'single', required: true, prompt: 'Are You Interested In Credit Card Offers?', options: opts([['yes', 'Yes'], ['no', 'No']]) },
  { id: 'bank_interest', section: 'spending', type: 'single', required: true, prompt: 'Are You Interested In Bank Account Offers?', options: opts([['yes', 'Yes'], ['no', 'No']]) },

  { id: 'years_playing', section: 'poker', type: 'single', required: true, prompt: 'How Many Years Have You Played Poker?', options: opts([['under_1', 'Less Than 1'], ['1_3', '1 To 3'], ['4_7', '4 To 7'], ['8_15', '8 To 15'], ['16_plus', '16 Or More']]), ordered: true },
  { id: 'skill_rating', section: 'poker', type: 'slider', required: true, prompt: 'How Would You Rate Your Poker Skill From 1 To 10?', min: 1, max: 10 },
  { id: 'games_played', section: 'poker', type: 'multi', required: true, prompt: 'Which Poker Games Do You Play? Select All That Apply.', options: opts([['nlh', 'No Limit Holdem'], ['plo', 'Pot Limit Omaha'], ['mtt', 'Tournaments'], ['cash', 'Cash Games'], ['sng', 'Sit And Gos'], ['mixed', 'Mixed Games']]) },
  { id: 'stakes_range', section: 'poker', type: 'single', required: true, prompt: 'Which Stakes Do You Usually Play?', options: opts([['micro', 'Micro Stakes'], ['low', 'Low Stakes'], ['mid', 'Mid Stakes'], ['high', 'High Stakes'], ['live_only', 'Live Games Only']]), ordered: true },
  { id: 'live_vs_online', section: 'poker', type: 'single', required: true, prompt: 'Do You Play More Live Or Online?', options: opts([['live', 'Mostly Live'], ['online', 'Mostly Online'], ['both', 'About Equal']]) },
  { id: 'sites_apps', section: 'poker', type: 'multi', required: true, prompt: 'Which Poker Sites Or Apps Do You Use? Select All That Apply.', options: opts([['smarter_poker', 'Smarter Poker'], ['pokerbros', 'PokerBros'], ['clubgg', 'ClubGG'], ['ggpoker', 'GGPoker'], ['wsop', 'WSOP'], ['pokerstars', 'PokerStars'], ['acr', 'Americas Cardroom'], ['none', 'None Right Now']]), ordered: true },
  { id: 'home_games', section: 'poker', type: 'single', required: true, prompt: 'Do You Play In Home Games?', options: opts([['weekly', 'Yes, Most Weeks'], ['monthly', 'Yes, About Monthly'], ['rarely', 'Rarely'], ['never', 'Never']]) },
  { id: 'nearest_room', section: 'poker', type: 'text', required: true, prompt: 'What Is The Nearest Casino Or Card Room To You?', maxLength: 80 },
  { id: 'live_frequency', section: 'poker', type: 'single', required: true, prompt: 'How Often Do You Play Live Poker?', options: opts([['weekly', 'Weekly'], ['monthly', 'Monthly'], ['few_year', 'A Few Times A Year'], ['rarely', 'Rarely'], ['never', 'Never']]), ordered: true },
  { id: 'tournament_travel', section: 'poker', type: 'single', required: true, prompt: 'Do You Travel For Poker Tournaments?', options: opts([['often', 'Often'], ['sometimes', 'Sometimes'], ['rarely', 'Rarely'], ['never', 'Never']]) },
  { id: 'bankroll_range', section: 'poker', type: 'single', required: true, prompt: 'Which Range Best Matches Your Poker Bankroll?', options: opts([['under_200', 'Under 200'], ['200_1000', '200 To 1,000'], ['1000_5000', '1,000 To 5,000'], ['5000_20000', '5,000 To 20,000'], ['20000_plus', '20,000 Or More']]), ordered: true },
  { id: 'study_habits', section: 'poker', type: 'single', required: true, prompt: 'How Often Do You Study Poker Away From The Table?', options: opts([['weekly', 'Most Weeks'], ['monthly', 'Most Months'], ['rarely', 'Rarely'], ['never', 'Never']]), ordered: true },
  { id: 'study_tools', section: 'poker', type: 'multi', required: true, prompt: 'Which Study Tools Do You Use? Select All That Apply.', options: opts([['solver', 'Solvers'], ['training', 'Training Sites'], ['books', 'Books'], ['videos', 'Videos'], ['none', 'None Right Now']]) },
  { id: 'poker_goals', section: 'poker', type: 'multi', required: true, prompt: 'What Are Your Poker Goals? Select All That Apply.', options: opts([['fun', 'Have Fun'], ['improve', 'Improve Skill'], ['profit', 'Play For Profit'], ['live_events', 'Play Live Events'], ['community', 'Find A Community']]) },
  { id: 'wants_from_us', section: 'poker', type: 'multi', required: true, prompt: 'What Do You Want Most From Smarter.poker? Select All That Apply.', options: opts([['training', 'Training'], ['live_games', 'Live Games Near Me'], ['clubs', 'Club Games'], ['bankroll', 'Bankroll Tools'], ['social', 'Social Play']]) },
  { id: 'heard_about', section: 'poker', type: 'single', required: true, prompt: 'How Did You Hear About Smarter.poker?', options: opts([['friend', 'A Friend'], ['search', 'Search'], ['social', 'Social Media'], ['club', 'A Club'], ['ad', 'An Ad'], ['other', 'Other']]) },
  { id: 'beta_contact', section: 'poker', type: 'single', required: true, prompt: 'May We Contact You About Beta Tests?', options: opts([['yes', 'Yes'], ['no', 'No']]) },

  { id: 'habit_grid', section: 'grids', type: 'grid', required: true, prompt: 'How Often Do You Do Each Of These?', rows: opts([['play_online', 'Play Online'], ['play_live', 'Play Live'], ['study', 'Study Poker'], ['home_game', 'Play A Home Game']]), columns: FREQ },
  { id: 'interest_grid', section: 'grids', type: 'grid', required: true, prompt: 'How Interested Are You In Each Of These?', rows: opts([['training', 'Training'], ['near_me', 'Live Games Near You'], ['clubs', 'Club Games'], ['bankroll', 'Bankroll Tools']]), columns: opts([['not', 'Not Interested'], ['slight', 'Slightly'], ['medium', 'Moderately'], ['very', 'Very'], ['extreme', 'Extremely']]) },

  { id: 'open_play_more', section: 'open', type: 'open', required: true, prompt: 'What Would Make You Play On Smarter.poker More?', maxLength: 280 },
  { id: 'open_improve', section: 'open', type: 'open', required: true, prompt: 'What Should We Improve First For Players Like You?', maxLength: 280 },

  { id: 'site_ease', section: 'site', type: 'slider', required: true, prompt: 'How Easy Is It To Find Your Way Around Smarter.Poker? (1 Hard, 10 Easy)', min: 1, max: 10 },
  { id: 'site_first_stop', section: 'site', type: 'single', required: true, prompt: 'Where Do You Usually Go First On Smarter.Poker?', options: opts([
    ['arena', 'Poker Arena'], ['training', 'Poker Training'], ['near_me', 'Poker Near Me'], ['games', 'Games And Trivia'], ['rewards', 'Earn Diamonds'], ['social', 'Social Hub'], ['exploring', 'Still Exploring'], ['other', 'Somewhere Else'],
  ]) },
  { id: 'site_shortcuts', section: 'site', type: 'multi', required: true, prompt: 'Which Shortcuts Would You Add To Your Hub? Select All That Apply.', options: opts([
    ['recent', 'Recently Played'], ['friends', 'Friends Online'], ['events', 'Upcoming Tournaments'], ['lessons', 'Continue A Lesson'], ['challenges', 'Daily Challenges'], ['none', 'None Right Now'],
  ]) },
].map((question) => {
  const personal = question.section === 'basics' || question.section === 'spending'
    || ['nearest_room', 'stakes_range', 'bankroll_range'].includes(question.id);
  return personal ? { ...question, options: [...(question.options || []), PREFER] } : question;
});

// Keep the position of each replaced question in an unfinished attempt.
// Contact choices are never interpreted as feedback or written back as permissions.
const REPLACEMENTS = new Map([
  ['email_opt_in', 'site_ease'],
  ['sms_opt_in', 'site_first_stop'],
  ['push_opt_in', 'site_shortcuts'],
]);

export function currentQuestionOrder(ids) {
  return ids.map((id) => REPLACEMENTS.get(id) ?? id);
}

export const ATTENTION_QUESTIONS = [
  { id: 'attn_rarely', section: 'attention', type: 'single', required: true, attention: true, prompt: "To Show You're Reading, Select Rarely.", options: FREQ, correct: 'rarely', ordered: true },
  { id: 'attn_sometimes', section: 'attention', type: 'single', required: true, attention: true, prompt: "To Show You're Reading, Select Sometimes.", options: FREQ, correct: 'sometimes', ordered: true },
  { id: 'attn_often', section: 'attention', type: 'single', required: true, attention: true, prompt: "To Show You're Reading, Select Often.", options: FREQ, correct: 'often', ordered: true },
];

export const QUESTION_BY_ID = Object.fromEntries(
  [...QUESTIONS, ...ATTENTION_QUESTIONS].map((q) => [q.id, q]),
);

export const CONTENT_QUESTION_COUNT = QUESTIONS.length;
export const TOTAL_ITEM_COUNT = QUESTIONS.length + ATTENTION_QUESTIONS.length;

export function publicQuestion(question, seed) {
  const copy = {
    id: question.id,
    section: question.section,
    type: question.type,
    required: question.required !== false,
    optional: Boolean(question.optional),
    prompt: question.prompt,
    maxLength: question.maxLength || null,
    min: question.min || null,
    max: question.max || null,
  };
  if (question.options) {
    copy.options = question.ordered
      ? question.options
      : shuffleWithSeed(question.options, `${seed}:${question.id}:opts`);
  }
  if (question.rows) copy.rows = shuffleWithSeed(question.rows, `${seed}:${question.id}:rows`);
  if (question.columns) copy.columns = question.columns;
  return copy;
}

export function buildAttemptOrder(seed) {
  const bySection = new Map();
  for (const question of QUESTIONS) {
    if (!bySection.has(question.section)) bySection.set(question.section, []);
    bySection.get(question.section).push(question);
  }
  const ordered = [];
  for (const section of SECTIONS) {
    const items = bySection.get(section.id) || [];
    ordered.push(...shuffleWithSeed(items, `${seed}:${section.id}`));
  }
  const withAttention = ordered.slice();
  const randSlots = shuffleWithSeed(
    Array.from({ length: withAttention.length + ATTENTION_QUESTIONS.length }, (_, i) => i),
    `${seed}:attn-slots`,
  ).slice(0, ATTENTION_QUESTIONS.length).sort((a, b) => a - b);
  ATTENTION_QUESTIONS.forEach((question, index) => {
    const slot = Math.min(randSlots[index] + index, withAttention.length);
    withAttention.splice(slot, 0, question);
  });
  return withAttention;
}
