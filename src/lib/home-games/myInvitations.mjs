// The invitations hg_my_nights returns to the signed-in player, and how each
// is answered through the existing path. Seat offers and swap requests go
// through hg_lineup_action; an addressed one-time invitation is opened from
// the Messenger link it was sent with (the key is never stored server side).

export const INVITATION_ACTIONS = Object.freeze({
  seat_offer: { accept: 'accept', decline: 'decline', input: (i) => ({ offer: i.id }) },
  seat_swap: { accept: 'cmd_accept_swap', decline: 'cmd_decline_swap', input: (i) => ({ swap: i.id }) },
});

export function invitationTitle(i) {
  if (i.kind === 'seat_offer') return 'Seat Offer · ' + (i.title || 'Home Game');
  if (i.kind === 'seat_swap') return 'Seat Swap Request · ' + (i.title || 'Home Game');
  return 'Invitation To Join · ' + (i.name || 'Home Game');
}

export function invitationDetail(i) {
  const place = i.table != null && i.seat != null ? 'Table ' + i.table + ' · Seat ' + i.seat : i.seat != null ? 'Seat ' + i.seat : '';
  return [i.name, i.date && (i.date + (i.time ? ' ' + String(i.time).slice(0, 5) : '') + (i.zone ? ' ' + i.zone : '')), place]
    .filter(Boolean).join(' · ');
}

/** Keep only well-formed, still-open invitations; never trust a shape the server did not send. */
export function openInvitations(list, now = Date.now()) {
  const seen=new Set();
  return (Array.isArray(list) ? list : []).filter((i) => i && typeof i.id === 'string' && i.id.trim()
    && ['seat_offer', 'seat_swap', 'one_time'].includes(i.kind)
    && (!i.until || Date.parse(i.until) > now)
    && (i.kind === 'one_time' || (typeof i.game === 'string' && i.game.trim())))
    .sort((a,b)=>(Date.parse(a.until)||Infinity)-(Date.parse(b.until)||Infinity))
    .filter(item=>{
      const key=item.kind+':'+item.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function invitationRequest(i, answer) {
  const plan = INVITATION_ACTIONS[i?.kind];
  if (!plan || !['accept', 'decline'].includes(answer)) return null;
  return { p_game: i.game, p_action: plan[answer], p_input: plan.input(i) };
}
