// "Verified Host": the host confirmed a phone number before listing the game
// publicly. Shown only when the listing projection says `host_verified` is
// true; a missing or false value shows nothing (never a "not verified" mark).
// Pinned by __tests__/home-game-verified-host.test.mjs.
import { hostVerified } from '../../lib/home-games/hostVerification.mjs';

const badge = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 6px', borderRadius: 999,
  fontWeight: 800, fontSize: '0.8rem', letterSpacing: '0.02em', color: '#eaf6ff',
  background: 'linear-gradient(180deg,#3d5a78 0%,#1a2c42 55%,#24405e 100%)',
  border: '1px solid #9fc6ea', boxShadow: 'inset 0 1px 0 #e6f4ff88, 0 0 10px #2f8cff66',
  textShadow: '0 1px 0 #000a',
};
const seal = {
  width: 16, height: 16, borderRadius: '50%', display: 'inline-grid', placeItems: 'center', fontSize: 11,
  background: 'radial-gradient(circle at 35% 30%,#bfe8ff,#2f8cff 60%,#0b3c7a)', boxShadow: '0 0 6px #4fb3ff',
};

export default function VerifiedHostBadge({ row, size }) {
  if (!hostVerified(row)) return null;
  return <span style={size === 'large' ? { ...badge, fontSize: '0.95rem' } : badge}
    title="This Host Confirmed A Phone Number With Smarter.Poker" aria-label="Phone Verified">
    <span style={seal} aria-hidden="true">&#10003;</span>Phone Verified
  </span>;
}
