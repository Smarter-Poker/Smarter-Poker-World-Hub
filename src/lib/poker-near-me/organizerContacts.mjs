// Server only. Staff review candidates from a verified business website.
// Never fetch author profiles, game ads, form actions or user-supplied links.
import { load } from 'cheerio';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { BUSINESS_BOT, checkedSourceUrl, readBusinessPage } from '../home-games/collectorSource.mjs';
import { matches, readRobots } from '../home-games/robotsRules.mjs';
import { nanpDigits } from './phoneNumbers.mjs';

const VENUES = new Set(['casino', 'poker_club', 'charity', 'poker_room']);
const LEADS = new Set(['charities', 'poker_clubs', 'bar_leagues', 'casino_vendors', 'college_corporate']);
const PLATFORM = /(?:^|\.)(?:facebook\.com|fb\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|reddit\.com|tiktok\.com|youtube\.com|discord\.gg|discord\.com|telegram\.me|t\.me|wa\.me|linktr\.ee|bit\.ly|goo\.gl|google\.com|github\.com|smarter\.poker)$/;
const PRIVATE = /\b(?:home[\s-]*(?:poker[\s-]*)?games?|private[\s-]*(?:poker|games?|residence)|invite[\s-]*only|members[\s-]*only|personal|mobile|cell|staff|cellphone|direct line|whatsapp|text me)\b/i;
const ROLE = /^(?:info|hello|contact|contactus|office|admin|events?|inquiries|enquiries|support|sales|business|marketing|management|reservations?|partnerships?|bookings?|poker|pokerroom|cardroom|manager|tournaments?|charity|donations|reception|frontdesk|customerservice|guestservices)$/;

// Conservative: observe both the general and our own group, even when a site
// also lists a more permissive exception. Ambiguous policies fail closed.
function robotsPolicy(text) {
  const { rules, malformed } = readRobots(text, [BUSINESS_BOT.toLowerCase()]);
  if (malformed) throw Error('Invalid website crawl policy');
  // A short pause a website asks for is kept between every two requests. A longer
  // one, or one stated as a rate, does not fit a visit, so the site is left alone.
  const pauses = rules.filter(({ name }) => name === 'crawl-delay').map(({ value }) => Number(value));
  if (rules.some(({ name }) => name === 'request-rate') || pauses.some(value => !(value >= 0 && value <= MAX_PAUSE_S))) {
    throw Error('Website requires paced access');
  }
  const refused = rules.filter(rule => rule.name === 'disallow').map(rule => decodeURI(rule.value));
  return { allowed: path => !refused.some(rule => matches(path, rule)), pause: Math.max(0, ...pauses) * 1000 };
}

// Which public pages may be read, best first: contact, the page registered for
// the listing, about, then pages a room uses to publish its games or bookings.
// Pages about people, accounts, jobs and news are never opened.
const PAGE_KINDS = [
  /^(?:contacts?|contactus|contactinfo|contactinformation|getintouch|reachus|guestcontact)$/,
  null,
  /^(?:about|aboutus|info|information|generalinfo|generalinformation|visit|visitus|locations?|directions|hours)$/,
  /^(?:poker|pokerroom|cardroom|events?|upcomingevents|tournaments?|charity|charities|charityinformation|charitypoker|fundraising|bookings?|reservations?|hostyourevent|bookaparty|privateevents|privateparties|groups?|groupsales|membership|memberships|sponsors?|sponsorships?|donations?|donationrequests|guestservices|guestrelations|customerservice|support|help|faqs?|frequentlyaskedquestions)$/,
];
const REGISTERED = 1;
const PEOPLE_PAGE = /(?:^|[/_-])(?:staff|team|people|careers?|jobs|employment|authors?|blog|news|press|directors|officers|board|login|signin|account|admin|profile|users?|members?)(?=$|[/._-])/i;
// The database keeps a page address only in these characters.
const PATH = /^\/[a-zA-Z0-9./_-]*$/;
const word = value => value.toLowerCase().replace(/\.(?:html?|php|aspx)$/, '').replace(/[^a-z]/g, '');
function pageKind(path, label = '') {
  if (!PATH.test(path) || path.length > 120 || path.split('/').filter(Boolean).length > 4 || PEOPLE_PAGE.test(path)) return -1;
  const names = [word(path.split('/').filter(Boolean).at(-1) || ''), word(label)];
  return PAGE_KINDS.findIndex(kind => kind && names.some(name => kind.test(name)));
}
const MAX_PAGES = 8;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;
const MAX_VISIT_MS = 20000;
const MAX_PAUSE_S = 10;

function businessPhone(raw) {
  if (!/^\+?[\d() .-]{7,28}$/.test(raw)) return null;
  if (!raw.startsWith('+') || raw.startsWith('+1')) {
    const digits = nanpDigits(raw);
    return digits ? '+1' + digits : null;
  }
  const number = parsePhoneNumberFromString(raw);
  return number?.isValid() ? number.number : null;
}

function businessSocial(url, brand) {
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'linkedin.com' && /^\/company\/[\w-]{2,80}\/?$/i.test(url.pathname)) return true;
  if (!['facebook.com', 'instagram.com', 'x.com', 'twitter.com'].includes(host) ||
      !/^\/[a-z0-9][\w.-]{1,79}\/?$/i.test(url.pathname)) return false;
  const handle = url.pathname.toLowerCase().replace(/[^a-z0-9]/g, '');
  return brand.length >= 3 && handle.includes(brand);
}

function extract(html, url, add, links) {
  const $ = load(html);
  const domain = url.hostname.replace(/^www\./, '');
  const brand = domain.split('.')[0].replace(/-/g, '');
  const blocked = $('meta[name]').toArray().some(node =>
    ['robots', BUSINESS_BOT.toLowerCase()].includes($(node).attr('name').toLowerCase()) &&
    /\b(?:none|noindex|nofollow|nosnippet)\b/i.test($(node).attr('content') || ''));
  // An expired domain is often resold to an unrelated foreign site. A room in
  // this directory does not publish its own pages in another language.
  const foreign = !/^(?:en|es|fr)?(?:[-_]|$)/i.test(($('html').attr('lang') || '').trim());
  if (blocked || foreign || PRIVATE.test($('title,h1').text())) return false;
  const emit = (type, value) => { if (value) add(type, value, url.href); };
  const email = value => {
    const [role, host, extra] = value.trim().toLowerCase().split('@');
    if (extra === undefined && host === domain && ROLE.test(role)) emit('email', role + '@' + domain);
  };
  // The address a site states for its own organization in schema.org data. A
  // person's record, and everything inside it, is passed over.
  const records = [];
  $('script[type="application/ld+json"]').slice(0, 20).each((_, node) => {
    try { records.push([JSON.parse($(node).text()), 0]); } catch { /* unreadable data states nothing */ }
  });
  for (let read = 0; records.length && read < 2000; read++) {
    const [item, depth] = records.shift();
    if (!item || typeof item !== 'object' || depth > 6) continue;
    if (Array.isArray(item)) { records.push(...item.slice(0, 200).map(value => [value, depth + 1])); continue; }
    if ([item['@type']].flat().some(type => /(?:^|\/)Person$/i.test(type)) || PRIVATE.test([item.name, item.contactType].join(' '))) continue;
    for (const value of [item.email].flat()) if (typeof value === 'string') email(value.replace(/^mailto:/i, ''));
    for (const [key, value] of Object.entries(item)) {
      if (!/^(?:employees?|founders?|author|creator|members?|alumni|performers?|reviews?|comments?)$/i.test(key)) records.push([value, depth + 1]);
    }
  }
  $('script,style,noscript,template,iframe,[hidden],[aria-hidden="true"],[itemtype$="/Person"],.staff,.team,.author,.comments,.testimonials').remove();
  $('[style]').filter((_, node) => /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test($(node).attr('style'))).remove();
  // Check context across inline formatting. Bound both contacts and parsing
  // work on pages containing repeated or deeply nested navigation.
  const contexts = new Map();
  function context(node) {
    const block = $(node).closest('p,li,article,address,section,div,header,footer,nav,body')[0] || node.parent;
    if (!contexts.has(block)) contexts.set(block, $(block).text().trim());
    return contexts.get(block);
  }
  if (pageKind(url.pathname) === 0 || $('form:has(textarea):has(input[type=email])').length) {
    emit('contact', url.href);
  }
  $('a[href]').slice(0, 1000).each((_, node) => {
    const a = $(node);
    const href = a.attr('href').trim();
    if (href.length > 512 || PRIVATE.test(a.text() + ' ' + (a.attr('aria-label') || ''))) return;
    const parent = context(node);
    if (PRIVATE.test(parent)) return;
    if (/^mailto:/i.test(href)) {
      try { decodeURIComponent(href.slice(7).split('?')[0]).split(',').forEach(email); } catch { /* malformed mailto */ }
      return;
    }
    if (/^tel:/i.test(href)) {
      if (a.closest('header,footer,address,nav').length || /\b(?:call us|front desk|office|main|reservations|poker room|business phone)\b/i.test(parent)) {
        emit('phone', businessPhone(href.slice(4)));
      }
      return;
    }
    if (!href || /[\\\s]/.test(href) || !URL.canParse(href, url)) return;
    const target = new URL(href, url);
    if (target.protocol !== 'https:' || target.port || target.username || target.password) return;
    target.search = target.hash = '';
    // A link to the website's own www or bare twin is a page of this website, and
    // is kept under the address the directory lists.
    if (target.hostname.replace(/^www\./, '') === domain) target.hostname = url.hostname;
    if (target.origin === url.origin) {
      const kind = pageKind(target.pathname, a.text());
      if (kind >= 0 && !/\bnofollow\b/i.test(a.attr('rel') || '')) links.set(target.href, Math.min(kind, links.get(target.href) ?? kind));
    } else if (businessSocial(target, brand)) emit('social', target.href);
  });

  // Only visibly published role inboxes and clearly labeled business lines.
  // Decode human-readable [at]/(dot), never protected addresses or JS.
  // Count only text that could hold a contact, so that a long page still
  // reaches the footer, where most rooms print their address.
  const microdata = $('[itemprop="email"]').slice(0, 20).toArray().filter(node => !PRIVATE.test(context(node)));
  for (const node of microdata) email(($(node).attr('content') || '').replace(/^mailto:/i, ''));
  $('body').find('*').addBack().contents().filter((_, node) => node.type === 'text' && /[@({\[\d]|\bdot\b/i.test(node.data)).slice(0, 5000).each((_, node) => {
    if (node.data.length > 4096 || PRIVATE.test(context(node.parent))) return;
    const text = node.data.toLowerCase().replace(/\s*[\[({]\s*at\s*[\])}]\s*/g, '@').replace(/\s*[\[({]\s*dot\s*[\])}]\s*/g, '.')
      // Bare words only after "email" and with the dot spelled out as well:
      // "play poker at ourclub dot com" is a sentence and not an address.
      .replace(/(?<=\b(?:e-?mail(?: us)?(?: at)?|write to) ?:? ?)([a-z]{2,32}) at ([a-z0-9-]{1,63}(?: dot [a-z0-9-]{2,63}){1,3})(?![\w-])/g, (_match, role, host) => role + '@' + host.replaceAll(' dot ', '.'));
    for (const [address] of text.matchAll(/[\w.+-]{1,64}@[a-z0-9.-]{3,253}/g)) email(address.replace(/\.$/, ''));
    for (const [, phone] of text.matchAll(/\b(?:call us|front desk|main(?: phone| line)?|office|business phone|reservations|poker room)\s*[:.-]?\s*(\+?[\d(][\d() .-]{6,27})/g)) {
      emit('phone', businessPhone(phone.trim()));
    }
  });
  return true;
}

const rest = ms => new Promise(done => setTimeout(done, ms));
export async function collectOrganizerContacts({ website, kind, type }, wait = rest) {
  const eligible = kind === 'venue' ? VENUES.has(type) : ['lead', 'social'].includes(kind) && LEADS.has(type);
  if (!eligible) throw Error('Not a public business');
  const home = new URL(checkedSourceUrl(website));
  if (PLATFORM.test(home.hostname) || PRIVATE.test((home.hostname + decodeURIComponent(home.pathname)).replace(/[./_]/g, ' '))) {
    throw Error('Business website required');
  }
  home.pathname = '/';
  // Rules belong to the host that answers. When the website serves its pages from
  // its www or bare twin, that host's own rules are read before its page is used.
  const rulesOf = async origin => {
    const read = await readBusinessPage(origin + '/robots.txt');
    const policy = robotsPolicy(read.text);
    if (!policy.allowed('/')) throw Error('Website Disallows Collection');
    return { ...policy, host: read.host };
  };
  const policies = [await rulesOf(home.origin)];
  const allowed = path => policies.every(policy => policy.allowed(path));
  const paced = async () => { const pause = Math.max(...policies.map(policy => policy.pause)); if (pause) await wait(pause); };
  const contacts = [], pages = [], links = new Map();
  function add(type, value, sourceUrl) {
    // Phones and profiles repeat on every page. They never crowd out an email.
    if (contacts.length < (type === 'email' ? 20 : 14) && !contacts.some(c => c.type === type && c.value === value)) {
      contacts.push({ type, value, sourceUrl });
    }
  }
  const started = Date.now();
  await paced();
  const front = await readBusinessPage(home.href);
  if (front.host !== policies[0].host) policies.push(await rulesOf('https://' + front.host));
  const html = front.text;
  let bytes = Buffer.byteLength(html);
  add('website', home.href, home.href);
  if (!extract(html, home, add, links)) throw Error('Website unavailable for collection');
  pages.push(home.href);
  // The registered page of a casino is usually its poker room.
  const own = new URL(website).pathname;
  if (own !== '/' && PATH.test(own) && !PEOPLE_PAGE.test(own) && !(links.get(home.origin + own) < REGISTERED)) links.set(home.origin + own, REGISTERED);
  links.delete(home.href);
  const children = [...links].filter(([link]) => allowed(new URL(link).pathname)).sort((a, b) => a[1] - b[1]);
  for (const [link] of children.slice(0, MAX_PAGES - 1)) {
    if (Date.now() - started > MAX_VISIT_MS || bytes > MAX_TOTAL_BYTES) break;
    // One page that is missing, moved or refuses collection says nothing about
    // the others, and must not discard what they published.
    let content;
    await paced();
    try {
      const page = await readBusinessPage(link);
      if (page.host !== front.host) continue;
      content = page.text;
    } catch { continue; }
    bytes += Buffer.byteLength(content);
    if (extract(content, new URL(link), add, new Map())) pages.push(link);
  }
  return { contacts, pages };
}
