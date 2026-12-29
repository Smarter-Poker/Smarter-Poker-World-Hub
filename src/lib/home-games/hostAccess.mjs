import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../commanderPlans.mjs';

export const HOME_GAME_OFFER = 'New Plans · $' + FIRST_MONTH_CENTS / 100 +
  ' First Month, Then $' + COMMANDER_PLANS.home_game.cents / 100 + '/Month';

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
