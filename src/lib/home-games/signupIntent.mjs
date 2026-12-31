import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../commanderPlans.mjs';

export const HOME_GAME_HOST = '/hub/commander/home-games?host=1';
export const HOME_GAME_PRICE = `Free Player Account. Listing Your Home Game Costs $${FIRST_MONTH_CENTS / 100} A Month For The First ${COMMANDER_PLANS.home_game.introMonths} Months, Then $${COMMANDER_PLANS.home_game.cents / 100} Monthly.`;
export const HOME_GAME_BENEFITS = [
    'Schedule Games And Manage RSVPs',
    'Show Only A General Area On The Map',
    'Players Contact The Host Directly For The Address',
];

/** Where a host with no plan starts one. Commander sends them back to `path`. */
export const homeGameSignupPath = (path = '/hub/commander/home-games/create') =>
    '/commander/register?tier=home_game&from=club_commander&return=' + encodeURIComponent(path);

// Only an explicit local game return can take precedence over an earlier
// invitation. Never unwrap a welcome or verification step for navigation.
export function homeGameDestination(path) {
    if (typeof path !== 'string') return null;
    const target = /^\/hub\/(?:verify-phone|welcome)\?/.test(path)
        ? new URLSearchParams(path.slice(path.indexOf('?') + 1)).get('next')
        : path;
    if (target === HOME_GAME_HOST || target === '/hub/commander/home-games?join=1') return target;
    return /^\/hub\/(?:commander\/)?home-games(?:\/[a-zA-Z0-9_-]+)?\/?$/.test(target) ? target : null;
}

export const HOME_GAME_OFFER = '$' + FIRST_MONTH_CENTS / 100 +
  '/Month For ' + COMMANDER_PLANS.home_game.introMonths + ' Months, Then $' + COMMANDER_PLANS.home_game.cents / 100 + '/Month';

// A failed read is not evidence that an existing host needs a subscription.
// The API keeps its legacy 200 envelope for the World Hub carousel.
export async function checkCommanderAccess(accessToken, request=fetch) {
  if (!accessToken) return false;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await request('/api/check-access',{
      headers:{Authorization:'Bearer '+accessToken},credentials:'same-origin',
      cache:'no-store',signal:controller.signal,
    });
    if(!response.ok) return null;
    const data=await response.json();
    if(data?.confirmed!==true || typeof data.hasAccess!=='boolean') return null;
    return data.hasAccess;
  } catch { return null; }
  finally { clearTimeout(timer); }
}
