// Server only. Staff review candidates from a verified business website.
// Never fetch author profiles, game ads, form actions or user-supplied links.
import { load } from 'cheerio';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { BUSINESS_BOT, checkedSourceUrl, readBusinessPage } from '../home-games/collectorSource.mjs';
import { nanpDigits } from './phoneNumbers.mjs';

const VENUES = new Set(['casino', 'poker_club', 'charity', 'poker_room']);
const LEADS = new Set(['charities', 'poker_clubs', 'bar_leagues', 'casino_vendors', 'college_corporate']);
const PLATFORM = /(?:^|\.)(?:facebook\.com|fb\.com|instagram\.com|linkedin\.com|twitter\.com|x\.com|reddit\.com|tiktok\.com|youtube\.com|discord\.gg|discord\.com|telegram\.me|t\.me|wa\.me|linktr\.ee|bit\.ly|goo\.gl|google\.com|github\.com|smarter\.poker)$/;
const PUBLIC_PAGE = /^\/(contact|about)(?:[-_]?us)?(?:\.html?)?\/?$/i;
const PRIVATE = /\b(?:home[\s-]*(?:poker[\s-]*)?games?|private[\s-]*(?:poker|games?|residence)|invite[\s-]*only|members[\s-]*only|personal|mobile|cell|staff|cellphone|direct line|whatsapp|text me)\b/i;
const ROLE = /^(?:info|hello|contact|contactus|office|admin|events?|inquiries|enquiries|support|sales|business|marketing|management|reservations?|partnerships?|bookings?|poker|pokerroom|tournaments?|charity|donations|reception|frontdesk|customerservice|guestservices)$/;

// Match only the few ASCII paths this collector can request. Do not compile
// third-party wildcard patterns as regexes. Ambiguous policies fail closed.
function matches(path, rule) {
  const exact = rule.endsWith('$');
  const parts = (exact ? rule.slice(0, -1) : rule).split('*');
  let pos = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const index = exact && i && i === parts.length - 1 ? path.length - part.length : path.indexOf(part, pos);
    if (index < pos || (!i && index) || !path.startsWith(part, index)) return false;
    pos = index + part.length;
  }
  return !exact || pos === path.length;
}

function robotsPolicy(text) {
  let relevant = false, inRules = false;
  const rules = [];
  for (const line of text.split(/[\r\n]/)) {
    const content = line.split('#', 1)[0].trim();
    if (!content) continue;
    const separator = content.indexOf(':');
    if (separator < 1) throw Error('Invalid website crawl policy');
    const name = content.slice(0, separator).trim().toLowerCase();
    const value = content.slice(separator + 1).trim();
    if (name === 'user-agent') {
      if (inRules) relevant = false;
      inRules = false;
      relevant ||= value === '*' || value.toLowerCase().split('/')[0] === BUSINESS_BOT.toLowerCase();
    } else if (['disallow', 'allow', 'crawl-delay', 'request-rate'].includes(name)) {
      inRules = true;
      if (!relevant || !value) continue;
      if (name === 'request-rate' || (name === 'crawl-delay' && Number(value) !== 0)) {
        throw Error('Website requires paced access');
      }
      if (name === 'disallow') rules.push(decodeURI(value));
    }
  }
  // Conservative: observe both wildcard and bot-specific restrictions even
  // when a site also lists a more permissive exception.
  return path => !rules.some(rule => matches(path, rule));
}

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
  if (blocked || PRIVATE.test($('title,h1').text())) return false;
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
  const emit = (type, value) => { if (value) add(type, value, url.href); };
  const email = value => {
    const [role, host, extra] = value.toLowerCase().split('@');
    if (extra === undefined && host === domain && ROLE.test(role)) emit('email', role + '@' + domain);
  };
  if (/^\/contact/i.test(url.pathname) || $('form:has(textarea):has(input[type=email])').length) {
    emit('contact', url.href);
  }
  $('a[href]').slice(0, 1000).each((_, node) => {
    const a = $(node);
    const href = a.attr('href').trim();
    if (href.length > 512 || PRIVATE.test(a.text() + ' ' + (a.attr('aria-label') || ''))) return;
    const parent = context(node);
    if (PRIVATE.test(parent)) return;
    if (/^mailto:/i.test(href)) {
      try { email(decodeURIComponent(href.slice(7).split('?')[0])); } catch { /* malformed mailto */ }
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
    if (target.origin === url.origin && PUBLIC_PAGE.test(target.pathname)) {
      if (!/\bnofollow\b/i.test(a.attr('rel') || '')) links.add(target.href);
    } else if (businessSocial(target, brand)) emit('social', target.href);
  });

  // Only visibly published role inboxes and clearly labeled business lines.
  // Decode human-readable [at]/(dot), never protected addresses or JS.
  $('body').find('*').addBack().contents().filter((_, node) => node.type === 'text').slice(0, 5000).each((_, node) => {
    if (node.data.length > 4096 || !/[@(\[\d]/.test(node.data) || PRIVATE.test(context(node.parent))) return;
    const text = node.data.toLowerCase().replace(/\s*[\[(]at[\])]\s*/g, '@').replace(/\s*[\[(]dot[\])]\s*/g, '.');
    for (const [address] of text.matchAll(/[\w.+-]{1,64}@[a-z0-9.-]{3,253}/g)) email(address.replace(/\.$/, ''));
    for (const [, phone] of text.matchAll(/\b(?:call us|front desk|main(?: phone| line)?|office|business phone|reservations|poker room)\s*[:.-]?\s*(\+?[\d(][\d() .-]{6,27})/g)) {
      emit('phone', businessPhone(phone.trim()));
    }
  });
  return true;
}

export async function collectOrganizerContacts({ website, kind, type }) {
  const eligible = kind === 'venue' ? VENUES.has(type) : ['lead', 'social'].includes(kind) && LEADS.has(type);
  if (!eligible) throw Error('Not a public business');
  const home = new URL(checkedSourceUrl(website));
  if (PLATFORM.test(home.hostname) || PRIVATE.test((home.hostname + decodeURIComponent(home.pathname)).replace(/[./_]/g, ' '))) {
    throw Error('Business website required');
  }
  home.pathname = '/';
  const allowed = robotsPolicy(await readBusinessPage(home.origin + '/robots.txt'));
  if (!allowed('/')) throw Error('Website Disallows Collection');
  const contacts = [], pages = [], links = new Set();
  function add(type, value, sourceUrl) {
    if (contacts.length < 20 && !contacts.some(c => c.type === type && c.value === value)) {
      contacts.push({ type, value, sourceUrl });
    }
  }
  const html = await readBusinessPage(home.href);
  add('website', home.href, home.href);
  if (!extract(html, home, add, links)) throw Error('Website unavailable for collection');
  pages.push(home.href);
  const children = [...links].map(link => new URL(link)).filter(link => allowed(link.pathname))
    .sort((a, b) => Number(/^\/contact/i.test(b.pathname)) - Number(/^\/contact/i.test(a.pathname)));
  for (const link of children.slice(0, 2)) {
    const content = await readBusinessPage(link.href);
    if (extract(content, link, add, new Set())) pages.push(link.href);
  }
  return { contacts, pages };
}
