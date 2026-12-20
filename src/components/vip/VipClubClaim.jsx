import { useEffect, useState } from 'react';
import { getAccessToken, getAuthUser } from '../../lib/authUtils';
import { lookupPendingJoinPath } from '../../lib/clubInvite';

// Only a current, unclaimed invitation can open its join page. Pending
// approvals and expired invitations fall back to the player's club list.
export function VipClubClaim({ accountId, className }) {
  const [invite, setInvite] = useState(null);
  useEffect(() => {
    if (!accountId || getAuthUser()?.id !== accountId) return;
    let active = true;
    lookupPendingJoinPath(getAccessToken()).then(path => {
      if (active && path && getAuthUser()?.id === accountId) setInvite({ accountId, path });
    });
    return () => { active = false; };
  }, [accountId]);
  const path = accountId && invite?.accountId === accountId ? invite.path : null;
  return (
    <a
      href={path || '/hub/club-arena/'}
      className={className}
      onClick={event => {
        if (path && getAuthUser()?.id !== accountId) event.preventDefault();
      }}
    >
      {path ? 'Finish Joining Your Invited Club' : 'Check Your Club Membership'}
    </a>
  );
}
