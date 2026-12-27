import { readVipEntitlement } from '../gates/serverFeatureGate.js';

// Only Lifetime has unlimited throws and time banks. A trial, pass or monthly
// membership must not strand a buyer who has exhausted their allowance.
export async function shopPackRefusal(db, userId) {
  const entitlement = await readVipEntitlement(db, userId);
  if (!entitlement) return 'verification_unavailable';
  return entitlement.state === 'lifetime' ? 'lifetime_included' : null;
}
