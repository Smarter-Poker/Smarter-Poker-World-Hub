/**
 * THE ONE LIST OF THROWAWAY INBOXES (2026-12-31).
 *
 * Four files each kept their own, and they had drifted: an address one gate
 * called throwaway, the next one texted and paid. mail.tm, where a real signup
 * came from, was in neither list that guards the free 25 chips and the 500
 * Diamonds. Every gate asks this file now.
 *
 * A subdomain counts (x.mailinator.com). Forwarding services real people use
 * (privaterelay.appleid.com, icloud.com, Firefox Relay, SimpleLogin, DuckDuckGo)
 * never belong here. CommonJS, and it imports nothing, so a page can use it too.
 */
const DISPOSABLE_DOMAINS = Object.freeze(new Set([
    '10minmail.com', '10minutemail.com', '10minutemail.net', 'anonbox.net', 'anonymbox.com',
    'binkmail.com', 'bugmenot.com', 'burnermail.io', 'cool.fr.nf', 'courriel.fr.nf',
    'crazymailing.com', 'discard.email', 'discardmail.com', 'discardmail.de', 'dispostable.com',
    'dropmail.me', 'emailondeck.com', 'fakeinbox.com', 'fakemail.net', 'fakemailgenerator.com',
    'filzmail.com', 'getairmail.com', 'getnada.com', 'greensloth.com', 'grr.la',
    'guerrillamail.biz', 'guerrillamail.com', 'guerrillamail.de', 'guerrillamail.net',
    'guerrillamail.org', 'guerrillamailblock.com', 'harakirimail.com', 'inboxbear.com',
    'incognitomail.org', 'jetable.fr.nf', 'jetable.org', 'mail.tm', 'mailcatch.com', 'maildrop.cc',
    'mailexpire.com', 'mailforspam.com', 'mailinater.com', 'mailinator.com', 'mailnator.com',
    'mailnesia.com', 'mailnull.com', 'mega.zik.dj', 'meltmail.com', 'mintemail.com',
    'minutemail.com', 'mohmal.com', 'moncourrier.fr.nf', 'monemail.fr.nf', 'mytemp.email',
    'mytrashmail.com', 'nada.email', 'nada.ltd', 'nomail.xl.cx', 'nospam.ze.tc', 'pokemail.net',
    'safetymail.info', 'sharklasers.com', 'spam4.me', 'spamavert.com', 'spambox.us',
    'spamfree24.org', 'spamgourmet.com', 'speed.1s.fr', 'temp-mail.io', 'temp-mail.org',
    'temp-mail.ru', 'tempail.com', 'tempinbox.com', 'tempmail.com', 'tempmail.net', 'tempmail.org',
    'tempmailo.com', 'tempomail.fr', 'tempr.email', 'throwaway.com', 'throwaway.email',
    'throwawaymail.com', 'tmpmail.net', 'tmpmail.org', 'trashmail.com', 'trashmail.io',
    'trashmail.me', 'trashmail.net', 'trashmail.org', 'trashymail.com', 'trashymail.net',
    'wegwerfmail.de', 'yopmail.com', 'yopmail.fr', 'yopmail.net',
]));

/** The domain of an address, or '' when it is not one. */
function emailDomain(email) {
    if (typeof email !== 'string') return '';
    const clean = email.trim().toLowerCase();
    const at = clean.lastIndexOf('@');
    return at > 0 ? clean.slice(at + 1).replace(/\.+$/, '') : '';
}

/** Is this domain, or any parent of it, a listed throwaway provider? */
function isDisposableDomain(domain) {
    const labels = String(domain || '').trim().toLowerCase().split('.');
    for (let i = 0; i < labels.length - 1; i++) {
        if (DISPOSABLE_DOMAINS.has(labels.slice(i).join('.'))) return true;
    }
    return false;
}

function isDisposableEmail(email) {
    return isDisposableDomain(emailDomain(email));
}

module.exports = { DISPOSABLE_DOMAINS, isDisposableDomain, isDisposableEmail };
