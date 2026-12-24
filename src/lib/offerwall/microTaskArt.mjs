/**
 * Hero art for Earn Diamonds / Micro Task cards.
 * Files live under /images/micro-tasks/. Subjects sit on the left, so the
 * title overlays the darker right side of the banner.
 */

export const MICRO_TASK_ART_BASE = '/images/micro-tasks';

export const FEATURED_SURVEY_SLUG = 'diamond-tiered-podium';
export const KINGS_CLUB_ART_SLUG = 'kings-club-crown-cushion-chip-wall';
export const QUICK_TASK_ART_SLUG = 'quick-task-lightning-chip-burst';
export const QUICK_SURVEY_ART_SLUG = 'survey-quick-stopwatch-chips';
export const MOBILE_GAME_INSTALL_ART_SLUG = 'app-install-phone-arcade-coins';
export const EMAIL_VERIFY_ART_SLUG = 'email-verify-envelope-burst';

export const QUICK_SURVEY_ART = Object.freeze([
  QUICK_SURVEY_ART_SLUG,
  'survey-quick-stopwatch-v2',
  'survey-quick-stopwatch-v4',
  'survey-quick-stopwatch-v6',
  'survey-quick-stopwatch-v8',
  'survey-quick-stopwatch-v10',
  'survey-quick-stopwatch-v12',
]);

export const MICRO_TASK_ART = Object.freeze({
  survey: Object.freeze([
    'survey-clipboard-checkmarks',
    'survey-holo-clipboard-checkmarks',
    'survey-holo-clipboard-v2',
    'survey-holo-clipboard-v4',
    'survey-holo-clipboard-v6',
    'survey-holo-clipboard-v8',
    'survey-holo-clipboard-v10',
    'survey-tablet-charts-diamonds',
    'survey-tablet-charts-v2',
    'survey-tablet-charts-v4',
    'survey-tablet-charts-v6',
    'survey-tablet-charts-v8',
    'survey-tablet-charts-v10',
    'survey-tablet-charts-v12',
    'survey-quick-stopwatch-chips',
    'survey-quick-stopwatch-v2',
    'survey-quick-stopwatch-v4',
    'survey-quick-stopwatch-v6',
    'survey-quick-stopwatch-v8',
    'survey-quick-stopwatch-v10',
    'survey-quick-stopwatch-v12',
    'survey-opinion-chest-speech-bubbles',
  ]),
  'app-install': Object.freeze([
    'download-arrow-cube-chips',
    'phone-diamond-chip-burst',
    'app-install-phone-download-arrow',
    'app-install-phone-download-v2',
    'app-install-phone-download-v4',
    'app-install-phone-arcade-coins',
  ]),
  video: Object.freeze([
    'play-button-spotlight-chips',
    'monitor-diamond-burst-skyline',
    'glass-play-button-screen',
  ]),
  game: Object.freeze([
    'game-controller-phone-chip-burst',
    'card-backs-lightning-table',
    'prize-wheel-flying-chips',
  ]),
  signup: Object.freeze(['rising-glass-bars-blank-card', 'signup-id-badge-avatar']),
  quiz: Object.freeze([
    'question-mark-statue-chips',
    'hologram-cube-king-piece',
    'quiz-question-mark-chips-cards',
  ]),
  daily: Object.freeze([
    'ace-of-spades-checkmark-crystal',
    'rising-chip-stacks-diamond',
    'blue-flame-chalice-chips',
    'calendar-checkmark-chips',
    'daily-flame-crystal-calendar',
  ]),
  refer: Object.freeze([
    'network-globe-rings-chips',
    'megaphone-network-skyline',
    'connected-medallions-lightning',
  ]),
  'phone-verify': Object.freeze(['security-shield-padlock-chips', 'shield-checkmark-chips']),
  'email-verify': Object.freeze([EMAIL_VERIFY_ART_SLUG]),
  featured: Object.freeze([
    'diamond-crown-chip-mountain-skyline',
    'diamond-pedestal-skyline',
    'championship-bracelet-chips',
    'star-energy-ring-skyline',
    'briefcase-three-stars-diamonds',
  ]),
  shopping: Object.freeze(['shopping-bag-diamonds-chips']),
  'kings-club': Object.freeze([KINGS_CLUB_ART_SLUG]),
  'quick-task': Object.freeze([QUICK_TASK_ART_SLUG]),
  generic: Object.freeze([
    'diamond-heart-pulse-chips',
    'steering-wheel-shield-night-city',
    'diamond-arches-chip-spill',
    'floating-diamond-chips-skyline',
    'holographic-growth-chart-chips',
    'compass-location-pin',
    'treasure-chest-open-glow',
    'vault-door-chip-spill',
  ]),
});

const CATEGORY_TO_ART = Object.freeze({
  surveys: 'survey',
  survey: 'survey',
  'app-installs': 'app-install',
  'app-install': 'app-install',
  app_install: 'app-install',
  videos: 'video',
  video: 'video',
  games: 'game',
  game: 'game',
  signups: 'signup',
  signup: 'signup',
  quizzes: 'quiz',
  quiz: 'quiz',
  shopping: 'shopping',
  daily: 'daily',
  refer: 'refer',
  'phone-verify': 'phone-verify',
  phone_verify: 'phone-verify',
  'email-verify': 'email-verify',
  email_verify: 'email-verify',
  email: 'email-verify',
  featured: 'featured',
  kings_club: 'kings-club',
  'kings-club': 'kings-club',
  other: 'generic',
});

function offerText(offer) {
  return `${offer?.title || ''} ${offer?.description || ''} ${offer?.category || ''} ${offer?.provider || ''} ${offer?.clubId || ''} ${offer?.club || ''}`.toLowerCase();
}

export function hashPick(seed, list) {
  const rows = Array.isArray(list) ? list : [];
  if (!rows.length) return '';
  let hash = 2166136261;
  const text = String(seed || '');
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return rows[(hash >>> 0) % rows.length];
}

export function isFeaturedSmarterSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (
    provider === 'smarterpoker'
    || provider === 'smarter'
    || provider === 'player-survey'
    || provider === 'smarter-survey'
  ) {
    return true;
  }
  return /smarter\.?poker\s+player\s+survey/i.test(String(offer.title || ''));
}

export function claimedMinutesOf(offer) {
  const estimated = Number(offer?.estimatedMinutes);
  if (Number.isFinite(estimated) && estimated > 0) return estimated;
  const measured = Number(offer?.measuredMinutes);
  if (Number.isFinite(measured) && measured > 0) return measured;
  const text = `${offer?.title || ''} ${offer?.description || ''}`.toLowerCase();
  const seconds = text.match(/(\d+(?:\.\d+)?)\s*(?:seconds?|secs?)\b/);
  if (seconds) return Number(seconds[1]) / 60;
  if (/\b(?:under|less than|<)\s*1\s*(?:minute|min)\b/.test(text)) return 0.5;
  const minutes = text.match(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?)\b/);
  if (minutes) return Number(minutes[1]);
  return 0;
}

export function isKingsClubOffer(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const category = String(offer.category || '').trim().toLowerCase();
  if (category === 'kings_club' || category === 'kings-club' || category === 'club') return true;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (provider === 'kings-club' || provider === 'kingsclub' || provider === 'kings_club') return true;
  const club = String(offer.clubId || offer.club || '').trim().toLowerCase();
  if (club === 'kings-club' || club === 'kingsclub') return true;
  const text = offerText(offer);
  return /\bkings\s*club\b/.test(text)
    || /\bjoin(?:ing)?(?:\s+a)?\s+club\b/.test(text)
    || /\bclub\s+promos?\b/.test(text)
    || /\bclub\s+promotions?\b/.test(text);
}

function isEmailVerifyOffer(offer) {
  const category = String(offer?.category || '').trim().toLowerCase();
  if (category === 'email_verify' || category === 'email-verify' || category === 'email') return true;
  const text = offerText(offer);
  return /\b(e-?mail)\b.*\b(verif|confirm)/i.test(text)
    || /\b(verif|confirm).*\b(e-?mail)\b/i.test(text);
}

function isMobileGameInstall(offer) {
  const text = offerText(offer);
  const category = String(offer?.category || '').trim().toLowerCase();
  const install = category.includes('install') || /\binstall\b/.test(text);
  const game = category.includes('game') || /\b(game|arcade|mobile game)\b/.test(text);
  if (!install || !game) return false;
  const devices = Array.isArray(offer?.devices) ? offer.devices.map((device) => String(device).toLowerCase()) : [];
  if (!devices.length) return true;
  return devices.some((device) => device === 'ios' || device === 'android' || device === 'mobile');
}

export function artCategoryForOffer(offer) {
  if (isFeaturedSmarterSurvey(offer)) return 'featured-survey';
  if (isKingsClubOffer(offer)) return 'kings-club';
  const minutes = claimedMinutesOf(offer);
  if (minutes > 0 && minutes < 1) return 'quick-task';
  const text = offerText(offer);
  if (/\b(phone|sms|mobile)\b.*\b(verif|confirm)/i.test(text) || /\bverify (your )?phone\b/i.test(text)) {
    return 'phone-verify';
  }
  if (isEmailVerifyOffer(offer)) return 'email-verify';
  if (/\b(refer|invite|referral)\b/i.test(text)) return 'refer';
  if (/\b(daily|streak|check[- ]?in)\b/i.test(text)) return 'daily';
  if (offer?.featured === true) return 'featured';
  const mapped = CATEGORY_TO_ART[String(offer?.category || '').trim().toLowerCase()];
  return mapped || 'generic';
}

export function microTaskArtSlug(offer) {
  const category = artCategoryForOffer(offer);
  if (category === 'featured-survey') return FEATURED_SURVEY_SLUG;
  if (category === 'kings-club') return KINGS_CLUB_ART_SLUG;
  if (category === 'quick-task') return QUICK_TASK_ART_SLUG;
  if (category === 'email-verify') return EMAIL_VERIFY_ART_SLUG;
  if (category === 'survey') {
    const minutes = claimedMinutesOf(offer);
    if (minutes > 0 && minutes < 5) {
      return hashPick(offer?.id || offer?.title || category, QUICK_SURVEY_ART);
    }
  }
  if (category === 'app-install' && isMobileGameInstall(offer)) {
    return MOBILE_GAME_INSTALL_ART_SLUG;
  }
  const pool = MICRO_TASK_ART[category] || MICRO_TASK_ART.generic;
  return hashPick(offer?.id || offer?.title || category, pool);
}

function extractFirstPartySlug(rawImage) {
  const src = String(rawImage || '').trim();
  if (!src) return '';
  const match = src.match(/\/images\/micro-tasks\/([a-z0-9-]+?)(?:@600)?\.webp(?:\?.*)?$/i);
  return match ? match[1] : '';
}

export function microTaskArtSrc(offer, width = 1200) {
  const slug = extractFirstPartySlug(offer?.image) || microTaskArtSlug(offer);
  const suffix = Number(width) <= 600 ? '@600' : '';
  return `${MICRO_TASK_ART_BASE}/${slug}${suffix}.webp`;
}

export function microTaskArtSrcSet(offer) {
  const slug = extractFirstPartySlug(offer?.image) || microTaskArtSlug(offer);
  return `${MICRO_TASK_ART_BASE}/${slug}@600.webp 600w, ${MICRO_TASK_ART_BASE}/${slug}.webp 1200w`;
}

function poolForOffer(offer) {
  const category = artCategoryForOffer(offer);
  if (category === 'featured-survey') return [FEATURED_SURVEY_SLUG];
  if (category === 'kings-club') return [KINGS_CLUB_ART_SLUG];
  if (category === 'quick-task') return [QUICK_TASK_ART_SLUG];
  if (category === 'email-verify') return [EMAIL_VERIFY_ART_SLUG];
  if (category === 'survey') {
    const minutes = claimedMinutesOf(offer);
    if (minutes > 0 && minutes < 5) return QUICK_SURVEY_ART;
  }
  return MICRO_TASK_ART[category] || MICRO_TASK_ART.generic;
}

/**
 * Ensure no two consecutive cards in the visible feed share the exact same hero
 * image path when the offer's category pool has at least 2 images.
 */
export function dedupeAdjacentOfferArt(offers) {
  const rows = Array.isArray(offers) ? offers : [];
  if (rows.length <= 1) return rows.slice();
  const out = [];
  let prevSrc = '';

  for (let i = 0; i < rows.length; i += 1) {
    const offer = rows[i];
    if (!offer || typeof offer !== 'object') {
      out.push(offer);
      prevSrc = '';
      continue;
    }
    const currentSlug = extractFirstPartySlug(offer.image) || microTaskArtSlug(offer);
    const currentSrc = `${MICRO_TASK_ART_BASE}/${currentSlug}.webp`;
    if (prevSrc && currentSrc === prevSrc) {
      const pool = poolForOffer(offer);
      if (pool.length >= 2) {
        const currentIdx = pool.indexOf(currentSlug);
        const startIdx = currentIdx >= 0 ? currentIdx : 0;
        let chosenSlug = currentSlug;
        for (let step = 1; step < pool.length; step += 1) {
          const candidate = pool[(startIdx + step) % pool.length];
          if (`${MICRO_TASK_ART_BASE}/${candidate}.webp` !== prevSrc) {
            chosenSlug = candidate;
            break;
          }
        }
        const nextSrc = `${MICRO_TASK_ART_BASE}/${chosenSlug}.webp`;
        out.push(chosenSlug !== currentSlug ? { ...offer, image: nextSrc } : offer);
        prevSrc = nextSrc;
        continue;
      }
    }
    out.push(offer);
    prevSrc = currentSrc;
  }
  return out;
}
