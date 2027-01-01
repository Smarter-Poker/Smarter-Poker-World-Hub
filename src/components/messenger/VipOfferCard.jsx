/**
 * The $1 VIP offer inside a conversation (Dan, 2026-12-31): "this same image should
 * be used inside the messenger nudge as well, with a clickable button link to take
 * them directly to the page to sign up."
 *
 * The art is the email's (public/images/email). The page address is written here and
 * never read from the message, so no sender can point the button anywhere else.
 * Club Arena's dock carries its own copy: src/components/messenger/dock/VipOfferCard.jsx.
 */
const SITE = 'https://smarter.poker';
const ART = `${SITE}/images/email/`;
export const VIP_OFFER_URL = `${SITE}/hub/vip-membership/monthly?entry=vip_nudge_message&next=%2Fhub%2Fmessenger`;
export const VIP_OFFER_48H_URL = `${SITE}/hub/vip-membership/monthly?entry=vip_nudge_48h_message&next=%2Fhub%2Fmessenger`;
export const VIP_OFFER_RECOVERY_URL = `${SITE}/hub/vip-membership/monthly?entry=vip_checkout_recovery&next=%2Fhub%2Fmessenger`;

export function vipOfferHref(message) {
    const kind = (message?.media_metadata || message?.metadata)?.welcome_kind;
    if (kind === 'vip_signup_48h') return VIP_OFFER_48H_URL;
    if (kind === 'vip_checkout_abandoned') return VIP_OFFER_RECOVERY_URL;
    return VIP_OFFER_URL;
}

/** The message the $1 VIP nudge or checkout recovery sent (vipSignupNudge.mjs, vipAbandonedCheckoutNudge.mjs). */
export function isVipOfferMessage(message) {
    const meta = message?.media_metadata || message?.metadata;
    return !message?.is_deleted && (
        meta?.welcome_kind === 'vip_signup_20m'
        || meta?.welcome_kind === 'vip_signup_48h'
        || meta?.welcome_kind === 'vip_checkout_abandoned'
    );
}

const REWARDS = [['vip-reward-chips.jpg', '25', 'Chips'], ['vip-reward-diamonds.jpg', '500', 'Diamonds'], ['vip-reward-month.jpg', '1', 'Month Of VIP']];

function VipOfferButton({ href: VIP_OFFER_URL }) {
    return (
        <a href={VIP_OFFER_URL} target="_blank" rel="noopener" onClick={(event) => event.stopPropagation()} style={{ display: 'block', maxWidth: 260, margin: '0 auto', borderRadius: 29, boxShadow: '0 0 20px rgba(64,160,255,.55)' }}>
            <img src={`${ART}btn-join-vip.png`} alt="Join VIP For $1" width={600} height={116} style={{ display: 'block', width: '100%', height: 'auto', cursor: 'inherit' }} />
        </a>
    );
}

export default function VipOfferCard({ message } = {}) {
    return (
        <div data-vip-offer-card style={{ width: 'min(320px, 70vw)', maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden', borderRadius: 16, color: '#fff', textAlign: 'center', background: 'linear-gradient(180deg,#263140 0%,#121a24 34%,#0a0e14 100%)', border: '1px solid #38465a', borderTopColor: '#9fb0c4' }}>
            <img src={`${ART}vip-pass-hero.jpg`} alt="VIP Membership Pass" width={1200} height={803} style={{ display: 'block', width: '100%', height: 'auto', cursor: 'inherit' }} />
            <div style={{ padding: '12px 12px 14px' }}>
                <div style={{ fontSize: 21, lineHeight: '26px', fontWeight: 700 }}>Join VIP For $1</div>
                <div style={{ display: 'flex', gap: 6, margin: '10px 0 14px', padding: 8, borderRadius: 12, background: 'linear-gradient(180deg,#05080c 0%,#0f1620 60%,#1a2431 100%)', border: '1px solid #2c3949', borderBottomColor: '#7c8ea3' }}>
                    {REWARDS.map(([file, amount, name]) => (
                        <div key={name} style={{ flex: '1 1 0', minWidth: 0 }}>
                            <img src={ART + file} alt="" width={320} height={200} style={{ display: 'block', width: '100%', height: 'auto', cursor: 'inherit', borderRadius: 7 }} />
                            <div style={{ fontSize: 19, lineHeight: '24px', fontWeight: 700, marginTop: 4 }}>{amount}</div>
                            <div style={{ fontSize: 11, lineHeight: '14px', color: '#9fb0c4' }}>{name}</div>
                        </div>
                    ))}
                </div>
                <VipOfferButton href={vipOfferHref(message)} />
                <div style={{ marginTop: 12, fontSize: 12, lineHeight: '17px', color: '#b4c0ce' }}>Next Month Your Card Is Charged $20. Every $20 Charge Includes 25 Promo Chips, 500 Diamonds And 1 Month Of VIP. Cancel Anytime After The First 10 Days Of Activation.</div>
            </div>
        </div>
    );
}
