import { locationProblem } from './hostSchedule.mjs';
// A poster carries only the public directory URL or one public profile.
export function publicPosterUrl(value) {
  const match = String(value || '').trim().match(/^(?:https:\/\/smarter\.poker\/|\/?)hub\/home-games(?:\/([a-zA-Z0-9_-]{1,100}))?\/?$/i);
  if (!match) return null;
  return 'https://smarter.poker/hub/home-games' + (match[1] ? '/' + match[1] : '');
}
export function posterTextSafe(value) {
  return !locationProblem(value) && !/(?:\b\d{1,6}\s+(?:[\p{L}.'-]+\s+){1,5}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct|way|circle|cir|pl|place|parkway|pkwy|terrace|ter)\b|(?:gate|door|entry)\s*(?:code|pin)|\d+\.\d{3,}\s*[, ]\s*-?\d+\.\d{3,}|https?:\/\/)/iu.test(String(value || ''));
}
export function posterFromProfile(data) {
  const g = data?.group;
  if (!g || g.is_private || g.is_active === false) return null;
  const printable = value => typeof value === 'string' && posterTextSafe(value) ? value.trim() : '';
  return {
    name: printable(g.name).slice(0,64),
    area: [printable(data.page?.city ?? g.city),printable(data.page?.state ?? g.state)].filter(Boolean).join(', ').slice(0,48),
    format: [printable(g.default_stakes),printable(g.default_game_type)].filter(Boolean).join(' · ').slice(0,64),
  };
}
