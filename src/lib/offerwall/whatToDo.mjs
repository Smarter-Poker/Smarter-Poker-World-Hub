/**
 * What a player does for one Micro Task, as one to three short steps.
 *
 * Dan, 2026-12-25: players must understand what to do "without clicking and
 * opening it up". Partners write for each other ("Install & follow
 * instructions", "Complete all steps listed", "to unlock this content"), and
 * the card printed that as it came. The steps are built from the partner's own
 * instruction. Where the partner names no goal, the step says where the goals
 * are shown and never invents one.
 */
import { plainPartnerText, taskDetails } from './ratings.mjs';

export const MAX_STEPS = 3;
const MAX_STEP_LENGTH = 90;

const DEVICE_WORDS = Object.freeze({ ios: 'iPhone Or iPad', android: 'Android Phone', desktop: 'Computer' });

/** Words written for another partner's site, or that say nothing to a player. */
const NOISE = [
  /\s*,?\s*(?:in order\s+)?to\s+(?:unlock|access|reveal|get)\s+(?:this|the|your)\s+(?:content|reward|offer|file)s?\b/gi,
  /\s*,?\s*to\s+(?:earn|get|receive|claim)\s+(?:your\s+|the\s+|more\s+)?(?:rewards?|points|coins|diamonds)\b(?:\s+along the way)?/gi,
  /\bcomplete all (?:the\s+)?(?:steps|tasks) (?:listed|below)\b\.?/gi,
  /\bearn rewards along the way\b\.?/gi,
  /\bfollow the (?:easy |simple )?instructions on the next page\b\.?/gi,
  /\b(?:install|register|sign up)\s*(?:&|and)\s*(?:follow instructions|complete(?=\s*(?:[.!?]|$)))\b\.?/gi,
  /\(?\bnew users? only\b\)?\.?/gi,
  /\b(?:us|uk|ca) users only\b\.?/gi,
  /\bone account per person\b\.?/gi,
  /\bto be rewarded\b/gi,
  /\bto proceed to your rewards?\b/gi,
  /\s+to (?:earn|get|win|claim) your\s*$/gi,
  /\bcontinue play(?:ing)? the game\b/gi,
  /\bsuccessfully\b/gi,
];

const VERBS = 'accept|add|answer|apply|book|browse|build|buy|cash|check|choose|claim|click|collect|complete|confirm|connect|continue|create|deposit|download|earn|enter|fill|finish|fund|get|give|input|install|invest|join|keep|launch|link|log|make|match|open|order|pass|pay|pick|place|play|provide|purchase|reach|receive|redeem|register|reply|request|retain|return|run|scan|scroll|search|select|send|set|sign|start|stay|submit|subscribe|take|tap|try|unlock|upgrade|upload|use|validate|verify|visit|watch|win|withdraw';
const BEGINS_WITH_VERB = new RegExp(`^(?:please\\s+|then\\s+|simply\\s+|just\\s+)*(?:${VERBS})\\b`, 'i');
const SPLIT_AT_VERB = new RegExp(`\\s*(?:,\\s*(?:and\\s+)?(?:then\\s+)?|;\\s*|\\s+(?:and|&|then|and then)\\s+)(?=(?:${VERBS})\\b)`, 'i');
const INSTALLS = /\b(?:install|download)\b/i;
// The store's advert, not something to do. A line that names a number is kept.
const ADVERT = /^(?:earn (?:real |points|coins|rewards|cash|money|extra)|redeem (?:for|points|rewards)|cash out via|get (?:rewards|-?\d+% off)|receive|play (?:&|and) earn|play offline|play popular|win (?:big|real)|enjoy|enter a world|make friends|connect globally|choose wisely|build an? |build and explore|start earning)/i;
const NAMES_A_GOAL = /^(?:earn|win|collect|reach|redeem)\b[^.]*?(?<!\$)\b\d[\d,.]*\s*(?:k\s+)?(?:coins|points|stars|matches|battles|gold|tokens|gems|progress)/i;
const VAGUE = /^(?:install|download|open|use|play|complete|register|sign up|start|run|get rewards|get paid|finish|join|try|apply|continue|submit|complete the (?:tasks?|offer)|download and install|install and (?:open|use|play)|registration|earn|scroll|play it|cash|start using the app|open the app)$/i;

const SMALL = new Set(['iphone', 'ipad', 'ios']);
function titled(text) {
  return text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’.]*/gu, (word) => {
    if (word === 'iPhone' || word === 'iPad' || word === 'iOS') return word;
    if (SMALL.has(word.toLowerCase())) return { iphone: 'iPhone', ipad: 'iPad', ios: 'iOS' }[word.toLowerCase()];
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
}

function tidy(raw) {
  let text = String(raw || '')
    .replace(/\s*[\u2013\u2014]\s*/g, ' - ')
    .replace(/^[\s\-•*.,:;!)]+|[\s\-•*.,:;!(]+$/g, '')
    .replace(/&(?:amp;)+/gi, '&')
    .replace(/\s*\(\s*no min[^)]*\)?/gi, '')
    .replace(/^installed\b/i, 'Install')
    .replace(/^(?:please|then|simply|just|and|&)\s+/i, '')
    .replace(/\s{2,}/g, ' ');
  text = text.replace(/\bEASY\b/g, 'easy').replace(/\b5min\b/gi, '5 minutes').replace(/\b(\d+)\s*min\b/gi, '$1 minutes');
  return text;
}

/** Cut at a word, never inside one, and only when a step runs very long. */
function fit(text) {
  if (text.length <= MAX_STEP_LENGTH) return text;
  const cut = text.slice(0, MAX_STEP_LENGTH + 1);
  const comma = cut.lastIndexOf(', ');
  return tidy(cut.slice(0, comma > 40 ? comma : cut.lastIndexOf(' ')));
}

function deviceOf(offer, device) {
  const listed = (Array.isArray(offer?.devices) ? offer.devices : []).map((item) => String(item).toLowerCase());
  const mine = String(device || '').toLowerCase();
  const known = listed.length === 1 ? listed[0] : listed.includes(mine) ? mine : '';
  return DEVICE_WORDS[known] || '';
}

/** The partner's instruction, cut into the things a player does. */
function instructionSteps(text) {
  let words = text.replace(/\bmin\.\s*(?=\$?\d)/gi, 'min ').replace(/\$(\d+)\.(\d)/g, '$$$1\u2024$2');
  for (const noise of NOISE) words = words.replace(noise, ' . ');
  const steps = [];
  for (const sentence of words.split(/(?:[.!?]+(?=\s|$)|[\r\n]+|\s-\s)/)) {
    const line = tidy(sentence);
    if (!line || !BEGINS_WITH_VERB.test(line)) continue;
    let held = '';
    for (const part of line.split(SPLIT_AT_VERB)) {
      const step = tidy(part).replace(/^(.{12,}?)\s+\1$/i, '$1');
      if (!step) continue;
      // "Create and validate your account" is one thing: a lone verb waits for its object.
      if (/^(?:create|confirm|register|enter|build|earn)$/i.test(step)) { held = `${step} and `; continue; }
      const whole = `${held}${step}`.replace(/^earn and /i, '');
      held = '';
      if (!ADVERT.test(whole) || NAMES_A_GOAL.test(whole)) steps.push(whole.replace(/\u2024/g, '.'));
    }
    if (held) steps.push(held.slice(0, -5));
  }
  return steps;
}

const bare = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const isInstall = (step) => /^(?:download|install|get)\b/i.test(step) && !/\b\d+\s+(?:\w+\s+)?(?:apps?|games?)\b/i.test(step)
  && !/\bat least\b|\bfirst game\b/i.test(step);

function openingStep(offer, device, text) {
  const category = String(offer?.category || '');
  const where = deviceOf(offer, device);
  const on = where ? ` On Your ${where}` : '';
  if (/\b(?:browser )?extension\b/i.test(text)) return `Install The Browser Extension${on}`;
  if (/\b(?:no download|browser game|no install(?:ation)?|play online)\b/i.test([offer.title, text].join(' '))) return '';
  if (category === 'games') return `Install The Game${on}`;
  if (category === 'app-installs' || INSTALLS.test(text)) return `Install The App${on}`;
  return '';
}

const JUST_INSTALL = /^(?:download|install)(?:ed)?(?:\s+(?:the|this)\s+(?:app|game))?(?:\s*(?:and|&)\s*(?:open|launch|run|start)(?:\s+(?:it|the app|the game))?(?:\s+once)?)?$/i;
const diamondWords = (amount) => `${Math.floor(Number(amount)).toLocaleString('en-US')} Diamond${Math.floor(Number(amount)) === 1 ? '' : 's'}`;
const SIGN_UP = 'Sign Up With Your Real Details';

function lastResort(offer) {
  // "Earn rewards along the way" is the partner saying that each goal pays.
  const goals = /\brewards along the way\b/i.test(String(offer?.description || ''))
    ? `${offer?.category === 'games' ? 'Play' : 'Use It'} And Reach Its Goals: Each One Pays Diamonds` : '';
  switch (String(offer?.category || '')) {
    case 'games': return [goals || 'Play And Reach The Goals Shown In The Task'];
    case 'app-installs': return [goals || 'Open It And Finish The Goals Shown In The Task'];
    case 'signups': return [SIGN_UP, goals || 'Finish The Goals Shown In The Task'];
    case 'surveys': {
      const minutes = Math.round(Number(offer.estimatedMinutes) || 0);
      const reward = Number(offer.payoutDiamonds) >= 1 ? ` To Get ${diamondWords(offer.payoutDiamonds)}` : '';
      return [minutes > 0 ? `Answer A ${minutes}-Minute Survey Honestly` : 'Answer Every Question Honestly', `Finish It In One Sitting${reward}`];
    }
    case 'videos': return ['Watch The Video To The End'];
    case 'quizzes': return ['Answer Every Question To The End'];
    default: return ['Finish The Goals Shown In The Task'];
  }
}

function payingSteps(offer) {
  return (Array.isArray(offer?.milestones) ? offer.milestones : [])
    .filter((step) => step && Number(step.payoutDiamonds) > 0 && step.optional !== true && plainPartnerText(step.title));
}

/**
 * Offerwall.GG joins its instruction and the store's advert in the description
 * and repeats the advert as the requirements. Only the instruction says what to do.
 */
export function instructionOf(offer) {
  const description = plainPartnerText(offer?.description);
  const advert = plainPartnerText(offer?.requirements);
  if (offer?.provider === 'offerwallgg' && advert && description.length > advert.length && description.endsWith(advert)) {
    const instruction = description.slice(0, -advert.length).trim();
    // A repeated instruction is not an advert.
    if (instruction && !advert.toLowerCase().startsWith(instruction.toLowerCase().replace(/[.!]+$/, '').slice(0, 24))) return instruction;
    return advert;
  }
  return taskDetails(offer);
}

/**
 * @param {object} offer a catalog offer
 * @param {{ device?: string, ownSurvey?: boolean }} [context]
 * @returns {string[]} one to three Title Case steps
 */
export function whatToDo(offer = {}, { device = '', ownSurvey = false } = {}) {
  if (ownSurvey) return ['Answer Our Poker Player Survey', 'Read Each Question And Answer Honestly'];
  const text = instructionOf(offer);
  const goals = payingSteps(offer);
  const installs = goals.some((goal) => INSTALLS.test(String(goal.title)));
  const opening = openingStep(offer, device, installs ? `${text} install` : text);
  const steps = opening ? [opening] : [];

  if (goals.length) {
    // The goals in the order they pay: installing is the first step, then the
    // next goal with its reward, then how many more there are.
    const open = goals.filter((goal) => goal.paid !== true);
    const todo = (open.length ? open : goals).slice().sort((x, y) => Number(x.payoutDiamonds) - Number(y.payoutDiamonds));
    const real = todo.filter((goal) => !JUST_INSTALL.test(tidy(plainPartnerText(goal.title))));
    const next = real[0];
    if (!next) return steps.length ? [...steps, 'Open It Once'].map(titled) : ['Install It And Open It Once'];
    const title = fit(tidy(plainPartnerText(next.title).replace(/\s+to\s+earn\s+(?:your\s+)?rewards?\.?$/i, '')));
    if (/\binstall\b.*\b(?:sign up|enable|register|reach|complete|play)|^install the (?:app|game)\b/i.test(title)) steps.length = 0;
    steps.push(`${title} For ${diamondWords(next.payoutDiamonds)}`);
    const more = real.slice(1);
    if (more.length) {
      const most = Math.max(...more.map((goal) => Number(goal.payoutDiamonds)));
      steps.push(`${more.length} More ${more.length === 1 ? 'Goal Pays' : 'Goals Pay Up To'} ${diamondWords(most)}${more.length === 1 ? '' : ' Each'}`);
    }
  } else {
    const seen = new Set();
    for (const raw of instructionSteps(text)) {
      if (opening && (isInstall(raw) || /^(?:install|download)$/i.test(raw))) continue;
      const step = fit(raw);
      const key = bare(step);
      const opens = /^(?:open|open once|open it|open the app)$/i.test(step);
      if (VAGUE.test(step) && !opens) continue;
      // The same instruction twice, or one that only repeats part of another.
      if (!key || [...seen].some((other) => other.includes(key) || key.includes(other))) continue;
      if (/^complete (?:a |the )?surveys?$/i.test(step) && [...seen].some((other) => other.includes('survey'))) continue;
      seen.add(key);
      steps.push(opens && opening ? 'Open It Once' : opens ? 'Open The App' : step);
    }
    if (steps.length === (opening ? 1 : 0)) {
      if (/\b(?:install and use|and use)\b/i.test(text)) steps.push('Open It And Use It');
      else steps.push(...lastResort(offer));
    }
  }
  // "Redeem a reward" alone hides that an account comes first.
  if (steps.length === 1 && offer?.category === 'signups'
    && !/\b(?:register|sign up|account|enter|submit|registration|apply|application|answer|install|reward now|complete survey|details)\b/i.test(steps[0])) steps.unshift(SIGN_UP);
  // A lead-in such as "Choose any survey and answer honestly" must not
  // push the actual number of required surveys off the card.
  if (steps.length > MAX_STEPS && offer.category === 'surveys') {
    const required = steps.find(step => /\b(?:complete|finish|answer)\s+\d+\s+(?:short\s+)?surveys?\b/i.test(step));
    if (required && !steps.slice(0, MAX_STEPS).includes(required)) {
      return [...steps.slice(0, steps.indexOf(required)).slice(1 - MAX_STEPS), required].map(titled);
    }
  }
  return steps.slice(0, MAX_STEPS).map(titled);
}
