import { toast } from '../../../stores/toastStore';
import { getAccessToken } from '../../../lib/authUtils';

// Phase 41/audit-sweep-B-mgmt: idempotency-token generator used by the DM,
// escrow and ScheduleEventModal POSTs so a network timeout-then-retry doesn't
// double-send / double-create. Falls back to a time+random suffix when
// crypto.randomUUID is unavailable.
export function makeIdemKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'idem_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Start a direct message with a user
// Phase 41/audit-sweep-B-mgmt: idempotency-protected. If the server
// doesn't dedupe (host_user_id, target_user_id), a network retry could
// create a second DM session; the header lets a future server-side fix
// collapse retries deterministically.
export async function startDirectMessage(id, targetUserId, router) {
  if (!targetUserId) return;
  try {
    const token = await getAccessToken();
    const res = await fetch(`/api/commander/home-games/groups/${id}/dm-player`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Idempotency-Key': makeIdemKey(),
      },
      body: JSON.stringify({ target_user_id: targetUserId })
    });
    const data = await res.json();
    if (res.ok && data.success === true && !data.error && typeof data.dm_url === 'string' && /^\/hub\/messenger\?conversation=[^&?#\s]+$/.test(data.dm_url)) {
      router.push(data.dm_url);
    } else {
      toast.error(data.error?.message || data.error || 'Failed To Start Message');
    }
  } catch (err) {
    console.warn('DM start failed:', err);
    toast.error('Failed To Start Message');
  }
}
