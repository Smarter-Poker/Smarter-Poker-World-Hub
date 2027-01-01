/**
 * P5-24 — "Verified by Club Commander" Bankroll Seal Badge Component
 *
 * Displays the tamper-evident verification badge for Club Commander sessions
 * auto-synced into World Hub Bankroll with an HMAC-signed `verification_seal_v1`.
 */
import { ShieldCheck } from 'lucide-react';

export default function VerifiedCommanderSeal({
  sealVersion = 'verification_seal_v1',
  compact = false,
  className = '',
}) {
  return (
    <span
      data-testid="verified-commander-seal"
      data-seal-version={sealVersion}
      title="Session Buy-In And Cash-Out Verified By Club Commander Floor Ledger"
      className={`inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/50 bg-[#38BDF8]/15 text-[#38BDF8] font-bold tracking-wide ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
      } ${className}`}
    >
      <ShieldCheck className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} aria-hidden="true" />
      <span>Verified By Club Commander</span>
    </span>
  );
}
