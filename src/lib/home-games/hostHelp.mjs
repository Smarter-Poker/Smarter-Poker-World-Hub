// Help And Troubleshooting for hosts. Each answer is a check against the
// host's own data (listing, delivery report, alert settings, open tables,
// seat counts, the next game's address rule, roles), stated as a result with
// the one button that fixes it. "unknown" is never reported as fine.

export const HELP_TOPICS = Object.freeze([
  { id: 'alert', title: 'Why Didn\u2019t My Player Get The Alert' },
  { id: 'reserve', title: 'Why Can\u2019t A Player Reserve A Seat' },
  { id: 'listing', title: 'Why Isn\u2019t My Game In Poker Near Me' },
  { id: 'seats', title: 'How Do I Change Seats' },
  { id: 'address', title: 'How Do I Hide My Address' },
  { id: 'stream', title: 'How Do I Start Streaming' },
  { id: 'handoff', title: 'How Do I Hand Hosting To Someone Else' },
]);

// The discovery inactivity rule in hg_listing: a group is fresh when it was
// created or last active within 45 days, or has a visibility override.
export const DISCOVERY_INACTIVE_DAYS = 45;

const result = (status, finding, fix = null) => ({ status, finding, fix });
const link = (label, href) => ({ label, href });

function sum(rows, key) {
  return (Array.isArray(rows) ? rows : []).reduce((n, r) => n + (Number(r?.[key]) || 0), 0);
}

export function diagnose(topic, facts = {}) {
  const { groupId = '', owner = false, staff = false, listing, report, hostMuted, game, openTables, counts, coHosts } = facts;
  const base = '/hub/commander/home-games/' + encodeURIComponent(groupId) + '/manage';
  switch (topic) {
    case 'alert': {
      if (!Array.isArray(report)) return result('unknown', 'The Delivery Report Could Not Be Read. Refresh And Try Again.', link('Refresh Details', base + '?tab=night'));
      if (!report.length) return result('action', 'No Alerts Were Sent In The Last 30 Days.', link('Message Everyone', base + '?tab=night'));
      const created = sum(report, 'created'), skipped = sum(report, 'skipped'), unconfirmed = sum(report, 'unconfirmed'), pending = sum(report, 'pending');
      if (Array.isArray(hostMuted) && hostMuted.length) {
        return result('action', 'Your Host Alert Settings Mute ' + hostMuted.length + ' Alert ' + (hostMuted.length === 1 ? 'Type' : 'Types') + '.', link('Review Host Alert Settings', base + '?tab=night'));
      }
      if (skipped || unconfirmed) {
        return result('action', created + ' Alerts In 30 Days · ' + skipped + ' Held By A Player\u2019s Quiet Hours Or Settings · ' + unconfirmed + ' Without A Phone Push. Those Players See Them In Their Notifications.', link('Ask Players To Turn On Push', base + '?tab=night'));
      }
      if (pending) return result('ok', pending + ' Alerts Are Still Being Delivered.', null);
      return result('ok', 'All ' + created + ' Alerts In 30 Days Were Accepted For Delivery. A Player Who Muted This Group Or Turned Off Notifications On Their Phone Will Not See A Push.', null);
    }
    case 'reserve': {
      if (!game) return result('action', 'There Is No Upcoming Game To Reserve.', link('Schedule A Game', base + '?tab=events&action=schedule'));
      if (openTables == null) return result('unknown', 'Open Tables Could Not Be Read.', link('Refresh Details', base + '?tab=night'));
      if (openTables === 0) return result('action', 'No Table Is Open For Reservations For ' + (game.title || 'The Next Game') + '.', link('Manage Seating', base + '?tab=night#game-desk-seating'));
      const max = Number(counts?.max ?? game.max_players), yes = Number(counts?.yes);
      if (Number.isFinite(max) && max > 0 && Number.isFinite(yes) && yes >= max) {
        return result('action', 'The Game Is Full · ' + yes + ' Of ' + max + ' Seats Taken. New Players Join The Waitlist.', link('Open Second Table', base + '?tab=night#game-desk-seating'));
      }
      return result('ok', openTables + ' ' + (openTables === 1 ? 'Table Is' : 'Tables Are') + ' Open' + (Number.isFinite(max) && Number.isFinite(yes) ? ' · ' + Math.max(0, max - yes) + ' Seats Left' : '') + '. The Player Must Be An Approved Member.', link('Review Members', base + '?tab=members'));
    }
    case 'listing': {
      if (!listing) return result('unknown', owner ? 'The Listing Could Not Be Read. Refresh And Try Again.' : 'Only The Owner Can Check The Poker Near Me Listing.', owner ? link('Open Listing Settings', base + '?tab=settings') : null);
      if (listing.private) return result('action', 'Private Groups Never Appear In Poker Near Me.', link('Open Group Settings', base + '?tab=settings'));
      if (!listing.listed) return result('action', 'Public Discovery Is Paused For This Group.', link('Open Listing Settings', base + '?tab=settings'));
      if (!listing.fresh) return result('action', 'Hidden After ' + DISCOVERY_INACTIVE_DAYS + ' Days Without Group Activity.', link('Post A Group Update', base + '?tab=members'));
      return result('ok', 'Listed In Poker Near Me' + (listing.verified ? ' With A Verified Page' : '') + '. Players See It When They Search Your Area.', null);
    }
    case 'seats': {
      if (!game) return result('action', 'Schedule A Game First. Seats Belong To A Game.', link('Schedule A Game', base + '?tab=events&action=schedule'));
      if (openTables === 0) return result('action', 'Open A Table Before Assigning Seats.', link('Manage Seating', base + '?tab=night#game-desk-seating'));
      return result('ok', 'Open Manage Seating, Choose The Player And Pick The New Seat.', link('Manage Seating', base + '?tab=night#game-desk-seating'));
    }
    case 'address': {
      if (!game) return result('unknown', 'Schedule A Game To Set Who Sees Its Address.', link('Schedule A Game', base + '?tab=events&action=schedule'));
      const rule = game.address_visible_to;
      if (rule === 'all' || rule === 'public') return result('action', 'Anyone Who Can See ' + (game.title || 'The Next Game') + ' Can See Its Address.', link('Edit The Game', base + '?tab=events'));
      if (rule === 'approved' || rule === 'members') return result('ok', 'Only Approved Members See The Address. Choose Confirmed Players To Limit It Further.', link('Edit The Game', base + '?tab=events'));
      if (rule === 'rsvp' || rule === 'rsvpd') return result('ok', 'Only Players Who Said Yes See The Address.', null);
      return result('unknown', 'No Address Rule Is Recorded For This Game.', link('Edit The Game', base + '?tab=events'));
    }
    case 'stream': {
      if (!staff) return result('action', 'Only The Owner And Co-Hosts Can Start The Room Camera.', null);
      return result('ok', 'Open Stream The Room, Confirm Filming Consent And Start The Camera. Approved Members Get A Live Alert.', link('Stream The Room', '/room-live?group=' + encodeURIComponent(groupId)));
    }
    case 'handoff': {
      if (!owner) return result('action', 'Only The Owner Can Transfer Hosting.', null);
      if (coHosts == null) return result('unknown', 'The Member Roles Could Not Be Read.', link('Review Members', base + '?tab=members'));
      if (coHosts === 0) return result('action', 'Make A Trusted Member An Admin First. Ownership Can Only Go To An Admin.', link('Review Members', base + '?tab=members'));
      return result('ok', coHosts + (coHosts === 1 ? ' Admin Can' : ' Admins Can') + ' Take Over. Use Transfer Ownership On Their Row In Members. You Stay An Admin.', link('Review Members', base + '?tab=members'));
    }
    default:
      return result('unknown', 'Unknown Topic.', null);
  }
}
