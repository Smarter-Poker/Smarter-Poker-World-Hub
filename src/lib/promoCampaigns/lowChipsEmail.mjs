/**
 * The words and the look of the low chips notice (Dan, 2026-12-24).
 *
 * The look follows the lead welcome email he approved on 2026-12-17: official
 * Smarter.Poker logo, gunmetal card, chrome and blue light, no gold, no flat
 * colour buttons. Buttons are hosted pictures of bevelled metal inside a real
 * link; with pictures off the same words show as text on a dark blue pill.
 */
import { POSTAL_ADDRESS } from '../email/postalAddress.mjs';

export const SUPPORT_TEXT_LINE = '708-886-3172';
export const LOW_CHIPS_REPLY_TO = 'Support@Smarter.Poker';

export const BUTTONS = Object.freeze({
    agent: { file: 'btn-text-my-agent.png', label: 'Text My Agent', skin: 'blue' },
    club: { file: 'btn-text-my-club-owner.png', label: 'Text My Club Owner', skin: 'blue' },
    bonus: { file: 'btn-first-deposit-bonus.png', label: 'See My First Deposit Bonus', skin: 'blue' },
    walletMain: { file: 'btn-open-wallet-blue.png', label: 'Open My Club Wallet', skin: 'blue' },
    play: { file: 'btn-play-now.png', label: 'Play Now', skin: 'blue' },
    wallet: { file: 'btn-open-wallet-chrome.png', label: 'Open My Club Wallet', skin: 'chrome' },
});

/** Shown in the admin preview, the test send and any render without a player. */
export const LOW_CHIPS_SAMPLE = Object.freeze({
    stage: 'out', chips: 0, clubId: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', clubName: 'KINGS CLUB',
    bonusPercent: 0, bonusMax: 0, hostKind: null, code: null, promo: null, timezone: null,
});

/** 3.4 reads 3.40; 250 stays 250. */
export function chipsText(value) {
    const n = Number(value || 0);
    const digits = Number.isInteger(n) ? 0 : 2;
    return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const GSM = /^[A-Za-z0-9 @$_!"#%&'()*+,\-./:;<=>?\r\n]*$/;

/** How many texts a carrier bills: 160 plain characters, or 153 each when joined; 70 and 67 once any other character is in it. */
export function smsSegments(text) {
    const [one, joined] = GSM.test(text) ? [160, 153] : [70, 67];
    return text.length <= one ? 1 : Math.ceil(text.length / joined);
}

const PROMO_SAMPLE = { locked: 25, next_fees: 5, next_chips: 1.25, fee_target: 100, fee_progress: 0, open_grants: 1, expires_at: null };

/** The date a promo ends, on the player's own calendar. */
export function expiryDate(iso, timezone, month = 'long') {
    if (!iso) return null;
    const as = (timeZone) => new Intl.DateTimeFormat('en-US', { month, day: 'numeric', ...(month === 'long' ? { year: 'numeric' } : {}), timeZone }).format(new Date(iso));
    try { return as(timezone || 'America/Chicago'); } catch { return as('America/Chicago'); }
}

/**
 * Where the notice's own link goes, naming the channel so an open can be counted
 * there. A text carries it bare. The page picks the place when it is tapped.
 */
const noticeLink = (code, via) => (code ? `/go/c/${encodeURIComponent(code)}${via ? `?via=${via}` : ''}` : null);

/** Promo chips in the wallet and never a buy-in. The figure is the wallet's own. */
function firstPlayCopy(c, club, site) {
    const chips = chipsText(c.chips);
    const until = expiryDate(c.promo?.expires_at, c.timezone);
    const when = expiryDate(c.promo?.expires_at, c.timezone, 'short');
    const lobby = `/hub/club-arena/clubs/${encodeURIComponent(c.clubId)}`;
    const headline = `Your ${chips} Free Chips Are Ready To Play`;
    const offer = 'They Are Already In Your Club Wallet. No Deposit Needed.';
    const how = `Play Now Opens A Table Your Chips Can Buy Into, Or Your Club Lobby.${until ? ` Your Chips Expire ${until}.` : ''}`;
    return {
        club, headline, offer, how, path: noticeLink(c.code, 'push') || lobby, wallet: `/hub/club-arena/wallet?club=${encodeURIComponent(c.clubId)}`,
        main: BUTTONS.play, second: null, mainPath: noticeLink(c.code, 'email') || lobby,
        body: `${club}: ${offer} ${how}`,
        sms: `Smarter.Poker: ${headline} In ${GSM.test(club) ? club : 'Your Club'}.${when ? ` They Expire ${when}.` : ''} Play Now: ${site}${noticeLink(c.code) || '/hub/club-arena/'} Reply STOP To Opt Out`,
    };
}

/** Locked promo chips and no play for a week. Every figure is the wallet's own. */
function promoCopy(c, club, site) {
    const p = { ...PROMO_SAMPLE, ...c.promo };
    const n = (k) => Number(p[k]) || 0;
    const fees = chipsText(n('next_fees'));
    const chips = chipsText(n('next_chips'));
    // "Every" is true only for one promo with nothing paid yet whose steps are all
    // the same size. How many steps there are is the wallet's to say, never ours.
    const steps = n('next_fees') > 0 ? n('fee_target') / n('next_fees') : 0;
    const even = n('open_grants') === 1 && n('fee_progress') === 0 && steps >= 1 && Math.abs(steps - Math.round(steps)) < 0.01
        && Math.abs(n('next_chips') * Math.round(steps) - n('locked')) < 0.0125 * Math.round(steps);
    const until = expiryDate(p.expires_at, c.timezone);
    const several = n('open_grants') > 1;
    const headline = `You Have ${chipsText(p.locked)} Free Chip${n('locked') === 1 ? '' : 's'} Waiting`;
    const offer = even ? `Every ${fees} You Pay In Fees Unlocks ${chips}.` : `Pay ${fees} More In Fees To Unlock ${chips}.`;
    const how = until ? `${several ? 'The First Of Them Expire' : 'They Expire'} ${until}.` : 'Take A Seat And Put Them To Work.';
    const lobby = `/hub/club-arena/clubs/${encodeURIComponent(c.clubId)}`;
    const when = expiryDate(p.expires_at, c.timezone, 'short');
    return {
        club, headline, offer, how, path: noticeLink(c.code, 'push') || lobby, wallet: `/hub/club-arena/wallet?club=${encodeURIComponent(c.clubId)}`,
        main: BUTTONS.play, second: null, mainPath: noticeLink(c.code, 'email') || lobby,
        body: `${club}: ${offer} ${how}`,
        sms: `Smarter.Poker: ${headline}. ${fees} In Fees Unlocks ${chips}.${when ? ` Expires ${when}.` : ''} Play Now: ${site}${noticeLink(c.code) || '/hub/club-arena/'} Reply STOP To Opt Out`,
    };
}

/** Every word the notice uses, for the email, the text and the push. */
export function buildLowChipsCopy(lowChips, siteUrl = 'https://smarter.poker') {
    const c = { ...LOW_CHIPS_SAMPLE, ...lowChips };
    const site = String(siteUrl).replace(/\/+$/, '');
    const out = c.stage === 'out';
    const club = String(c.clubName || 'Your Club').slice(0, 40);
    if (c.stage === 'promo') return promoCopy(c, club, site);
    if (c.stage === 'first_play') return firstPlayCopy(c, club, site);
    const bonus = c.bonusPercent > 0;
    const host = c.code && c.hostKind ? (c.hostKind === 'agent' ? 'Agent' : 'Club Owner') : null;
    const headline = out ? 'You Are Out Of Chips' : `You Are Down To ${chipsText(c.chips)} Chip${Number(c.chips) === 1 ? '' : 's'}`;
    const offer = bonus
        ? `Make Your First Deposit And Get ${chipsText(c.bonusPercent)}% More Chips${c.bonusMax > 0 ? `, Up To ${chipsText(c.bonusMax)} Bonus Chips` : ''}.`
        : 'Re-Up Or Deposit To Get More Chips.';
    const how = host ? `Text Your ${host}. Your Message Is Already Written.` : 'Contact Your Agent Or Club Owner.';
    const wallet = `/hub/club-arena/wallet?club=${encodeURIComponent(c.clubId)}`;
    const direct = bonus ? `/hub/club-arena/clubs/${encodeURIComponent(c.clubId)}/promotions` : wallet;
    const smsBonus = bonus ? ` First Deposit Gets ${chipsText(c.bonusPercent)}% More.` : '';
    // A club name a phone cannot send in plain characters would triple the cost.
    const smsClub = GSM.test(club) ? club : 'Your Club';
    return {
        club, headline, offer, how,
        path: noticeLink(c.code, 'push') || direct,
        wallet,
        main: host ? BUTTONS[c.hostKind === 'agent' ? 'agent' : 'club'] : bonus ? BUTTONS.bonus : BUTTONS.walletMain,
        second: host || bonus ? BUTTONS.wallet : null,
        mainPath: noticeLink(c.code, 'email') || direct,
        body: `${club}: ${offer} ${how}`,
        sms: `Smarter.Poker: ${headline} In ${smsClub}.${smsBonus} ${host ? `Text Your ${host}` : 'Re-Up Here'}: ${site}${noticeLink(c.code) || '/hub/club-arena/wallet'} Reply STOP To Opt Out`,
    };
}

/** What the player's own phone says to the agent or owner; the bonus words match the promotions page. */
export function hostMessage({ stage, bonusPercent = 0, playerNumber = null }) {
    const who = playerNumber ? ` I Am Player ${playerNumber} On Smarter.Poker.` : '';
    if (bonusPercent > 0) return `Hi, I Would Like To Make My First Deposit And Get The ${chipsText(bonusPercent)}% First Deposit Bonus.${who}`;
    return `Hi, I Am ${stage === 'low' ? 'Low On' : 'Out Of'} Chips And Would Like To Re-Up.${who}`;
}

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const F = 'font-family:Helvetica,Arial,sans-serif;';

/** The picture covers the pill exactly; with pictures off the pill and its words remain. Outlook gets no pill behind it, since it cannot round corners. */
function button({ file, label, skin }, href, art) {
    const [bg, ink, glow] = skin === 'blue' ? ['#1767c4', '#ffffff', '0 0 22px rgba(64,160,255,.55)'] : ['#aeb9c6', '#0a1220', '0 0 12px rgba(140,190,240,.28)'];
    const type = `color:${ink};${F}font-size:18px;line-height:58px;font-weight:bold;text-align:center;`;
    return `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td class="sp-btn" align="center" style="background:${bg};border-radius:29px;box-shadow:${glow};">`
        + `<a href="${esc(href)}" style="display:block;text-decoration:none;${type}">`
        + `<img src="${esc(art + file)}" width="300" height="58" alt="${esc(label)}" border="0" style="display:block;width:300px;height:58px;border:0;outline:none;${type}"></a></td></tr></table>`;
}

export function renderLowChipsEmail({ lowChips = null, username = '', siteUrl = 'https://smarter.poker', unsubscribeUrl = '', preferencesUrl = '', subjectPrefix = '', artBase = null, link = (u) => u } = {}) {
    const site = String(siteUrl).replace(/\/+$/, '');
    const art = artBase || `${site}/images/email/`;
    const c = { ...LOW_CHIPS_SAMPLE, ...lowChips };
    const copy = buildLowChipsCopy(c, site);
    const out = c.stage === 'out';
    const name = username && !/^Player[0-9a-f]{8,}$/i.test(username) ? username : 'There';
    const firstPlay = c.stage === 'first_play';
    const promo = c.stage === 'promo' || firstPlay;
    const lead = firstPlay ? `Hi ${name}, Your Free Chips In ${copy.club} Are Waiting For You To Take A Seat.` : promo ? `Hi ${name}, Your Free Chips In ${copy.club} Are Still Here.` : out ? `Hi ${name}, Your Chips In ${copy.club} Are All Gone.` : `Hi ${name}, Your Chips In ${copy.club} Are Running Low.`;
    const readout = promo && !firstPlay ? { ...PROMO_SAMPLE, ...c.promo }.locked : c.chips;
    const help = `Questions? For The Fastest Response, Text Our Customer Service Number At ${SUPPORT_TEXT_LINE} Or Just Reply To This Email.`;
    const why = 'You Are Receiving This Because You Have A Smarter.Poker Account.';
    const subject = `${subjectPrefix ? `${subjectPrefix} ` : ''}${copy.headline} In ${copy.club}`;
    const mainUrl = link(site + copy.mainPath);
    const walletUrl = link(site + copy.wallet);
    const unsub = unsubscribeUrl || `${site}/api/news/subscribe?unsubscribe=preview`;
    const prefs = preferencesUrl || `${site}/hub/email-preferences`;
    const hero = promo || c.bonusPercent > 0 ? 'first-deposit-hero.jpg' : 'low-chips-hero.jpg';

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(subject)}</title>
<!--[if mso]><style>.sp-btn{background:#121a24 !important}.sp-btn a,.sp-btn img{color:#ffffff !important}</style><![endif]--></head>
<body style="margin:0;padding:0;background:#06080c;color:#ffffff;">
<div style="display:none;font-size:1px;color:#06080c;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(`${copy.offer} ${copy.how}`)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06080c" style="background:#06080c;"><tr><td align="center" style="padding:28px 10px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#121a24" style="max-width:600px;width:100%;background:#121a24;background-image:linear-gradient(180deg,#263140 0%,#121a24 34%,#0a0e14 100%);border:1px solid #38465a;border-top:1px solid #9fb0c4;border-bottom:1px solid #04060a;border-radius:18px;">
<tr><td height="3" style="font-size:0;line-height:0;background:#2f8dea;background-image:linear-gradient(90deg,#121a24 0%,#2f8dea 28%,#d9f1ff 50%,#2f8dea 72%,#121a24 100%);border-radius:18px 18px 0 0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:24px 24px 14px;"><img src="${esc(art)}smarter-poker-logo.png" width="150" alt="Smarter.Poker" border="0" style="display:block;width:150px;height:auto;border:0;color:#ffffff;${F}font-size:22px;font-weight:bold;"></td></tr>
<tr><td align="center" style="padding:0 1px;"><img src="${esc(art)}${hero}" width="598" alt="" border="0" style="display:block;width:100%;max-width:598px;height:auto;border:0;"></td></tr>
<tr><td align="center" style="padding:8px 24px 4px;${F}font-size:28px;line-height:34px;font-weight:bold;color:#ffffff;">${esc(copy.headline)}</td></tr>
<tr><td align="center" style="padding:4px 34px 18px;${F}font-size:15px;line-height:23px;color:#b4c0ce;">${esc(lead)}</td></tr>
<tr><td style="padding:0 22px 20px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0b1017" style="background:#0b1017;background-image:linear-gradient(180deg,#05080c 0%,#0f1620 60%,#1a2431 100%);border:1px solid #2c3949;border-top:1px solid #04060a;border-bottom:1px solid #7c8ea3;border-radius:14px;">
<tr><td align="center" style="padding:16px 14px 0;${F}font-size:12px;line-height:16px;letter-spacing:2px;font-weight:bold;color:#8cc8ff;">${esc(copy.club)}</td></tr>
<tr><td align="center" style="padding:4px 14px 0;${F}font-size:44px;line-height:50px;font-weight:bold;color:#ffffff;">${chipsText(readout)}</td></tr>
<tr><td align="center" style="padding:0 14px 16px;${F}font-size:13px;line-height:18px;letter-spacing:1px;color:#9fb0c4;">${Number(readout) === 1 ? 'Chip' : 'Chips'} ${promo ? 'Waiting' : 'Left'}</td></tr>
</table></td></tr>
<tr><td align="center" style="padding:0 30px 6px;${F}font-size:18px;line-height:26px;font-weight:bold;color:#ffffff;">${esc(copy.offer)}</td></tr>
<tr><td align="center" style="padding:0 30px 18px;${F}font-size:15px;line-height:23px;color:#b4c0ce;">${esc(copy.how)}</td></tr>
<tr><td align="center" style="padding:4px 12px 14px;">${button(copy.main, mainUrl, art)}</td></tr>
${copy.second ? `<tr><td align="center" style="padding:0 12px 10px;">${button(copy.second, walletUrl, art)}</td></tr>` : ''}
<tr><td align="center" style="padding:18px 36px 20px;${F}font-size:14px;line-height:22px;color:#b4c0ce;">${esc(help).replace(SUPPORT_TEXT_LINE, `<span style="white-space:nowrap;color:#ffffff;font-weight:bold;">${SUPPORT_TEXT_LINE}</span>`)}</td></tr>
<tr><td align="center" style="padding:16px 30px 24px;border-top:1px solid #243040;${F}font-size:12px;line-height:19px;color:#8493a5;">${why}<br>Smarter.Poker, ${POSTAL_ADDRESS}<br>
<a href="${esc(prefs)}" style="color:#8cc8ff;text-decoration:underline;">Email Preferences</a> &middot; <a href="${esc(unsub)}" style="color:#8cc8ff;text-decoration:underline;">Unsubscribe</a> &middot; <a href="${esc(site)}/hub/wire" style="color:#8cc8ff;text-decoration:underline;">Web Archive</a></td></tr>
</table></td></tr></table></body></html>`;

    const text = [copy.headline, '', lead, '', `${copy.offer} ${copy.how}`, '', `${copy.main.label}: ${site}${copy.mainPath}`,
        ...(copy.second ? [`${copy.second.label}: ${site}${copy.wallet}`] : []), '', help, '', why, `Smarter.Poker, ${POSTAL_ADDRESS}`,
        `Email Preferences: ${prefs}`, `Unsubscribe: ${unsub}`].join('\n');
    return { subject, preheader: copy.offer, headline: copy.headline, ctaUrl: site + copy.mainPath, html, text };
}
