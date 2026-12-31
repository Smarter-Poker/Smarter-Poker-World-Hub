import { usingProAccount } from '../email/resendAccount.mjs';

const OUTREACH_DOMAIN = 'outreach.smarter.poker';
/** Organizer outreach leaves from its own domain, so a complaint cannot hurt sign-in and receipt mail. */
export function outreachSender(trackingToken, env = process.env) {
  if (!usingProAccount(env)) return { replyTo: 'organizers@smarter.poker' };
  const rawCode = /^ao_([0-9a-f]{20,40})$/i.exec(String(trackingToken || ''))?.[1];
  const code = rawCode ? rawCode.toLowerCase() : '';
  return { from: `Dan at Smarter.Poker <dan@${OUTREACH_DOMAIN}>`, replyTo: `organizers${code ? '+' + code : ''}@${OUTREACH_DOMAIN}` };
}
/** The queue row a reply belongs to, even when a colleague answers from another address. */
export function outreachTokenFromRecipients(to) {
  for (const item of Array.isArray(to) ? to : [to]) {
    const code = /organizers\+([0-9a-f]{20,40})@outreach\.smarter\.poker/i.exec(String(item?.email || item || ''))?.[1];
    if (code) return 'ao_' + code.toLowerCase();
  }
  return null;
}
