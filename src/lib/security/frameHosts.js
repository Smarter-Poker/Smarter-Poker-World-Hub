/* One list of the sites our pages may frame, used by two things that must never
   disagree: the enforced frame-src in next.config.js, and the Micro Tasks launch
   answer, which opens a task in its own tab when a frame would be refused.

   A browser checks frame-src on every redirect and every later page inside the
   frame, not only on the first address. Until 2026-12-25 the launch route looked
   only at the partner's own headers, so a task whose link moved on to an
   advertiser was answered as framable and the player saw a blank page.

   CommonJS on purpose: next.config.js requires it at build time. */

const FRAME_SOURCES = Object.freeze([
    "'self'",
    'https://www.youtube-nocookie.com',
    'https://www.youtube.com',
    'https://www.facebook.com',
    'https://accounts.google.com/gsi/',
    'https://web.bitlabs.ai',
    'https://offerwall.ayet.io',
    'https://offers.cpx-research.com',
    'https://theoremreach.com',
    'https://api.adgem.com',
    'https://wall.lootably.com',
    'https://offerwall.gg',
    'https://wall.torox.io',
    'https://wall.adgaterewards.com',
    'https://wall.revenueuniverse.com',
    'https://rewards.monlix.com',
    'https://www.inbrain.ai',
    'https://surveys.inbrain.ai',
    'https://timewall.io',
    'https://www.timewall.io',
    'https://surveys.primesurveys.com',
    'https://www.tapresearch.com',
    'https://www.rapidoreach.com',
    'https://rewardtym.online',
    'https://www.admantum.com',
    'https://admantum.com',
    'https://trkoffer.org',
    'https://www.trkoffer.org',
    'https://appcomplete.org',
    'https://www.appcomplete.org',
    'https://ogads.com',
    'https://www.ogads.com',
    'https://ogtrk.net',
    'https://*.ogtrk.net',
    'https://api.wall.torox.io',
    'https://partners.primeearn.com',
    'https://monetize.primeearn.com',
    'https://wall.bradium.com',
    'https://wall.perkox.com',
    'https://tracking.perkox.com',
]);

/** The directive exactly as the policy states it. */
function frameSrcDirective() {
    return `frame-src ${FRAME_SOURCES.join(' ')}`;
}

/** Would the browser load this address in a frame on our pages? */
function frameUrlAllowed(raw, sources = FRAME_SOURCES) {
    let url;
    try {
        url = new URL(String(raw || ''));
    } catch {
        return false;
    }
    if (url.protocol !== 'https:' || url.port) return false;
    return sources.some((source) => {
        const match = /^https:\/\/(\*\.)?([^/]+)(\/.*)?$/.exec(source);
        if (!match) return false;
        const [, wild, host, path] = match;
        if (wild ? !url.hostname.endsWith(`.${host}`) : url.hostname !== host) return false;
        if (!path) return true;
        return path.endsWith('/') ? url.pathname.startsWith(path) : url.pathname === path;
    });
}

module.exports = { FRAME_SOURCES, frameSrcDirective, frameUrlAllowed };
