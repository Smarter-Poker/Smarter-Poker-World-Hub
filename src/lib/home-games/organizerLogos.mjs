// The logos of organizers whose public nights we list, saved from each organizer's own
// website or its league page on Bar Poker Open and looked at one by one (2027-01-01).
// Each is a 256x160 plate on the background its logo reads on.
//
// Left out on purpose: the emblems of the American Legion and the VFW, whose use without
// permission federal law restricts, the Elks emblem, and city and county seals. A listing
// with no logo simply has none.
const LOGOS = {
  brainerdlakesareapokerleague: 'brainerd-lakes-area-poker-league',
  clancysirishsportspub: 'clancys-irish-sports-pub',
  deepstackspokerleague: 'deepstacks-poker-league',
  downersgroveparkdistrict: 'downers-grove-park-district',
  downtothefeltamateurpokerleague: 'down-to-the-felt',
  easternpokertour: 'eastern-poker-tour',
  freepokernetwork: 'free-poker-network',
  grinderspokertour: 'grinders-poker-tour',
  kbkingspoker: 'kb-kings-poker-company',
  kirbysbeerstore: 'kirbys-beer-store',
  kontenderspokerusa: 'kontenders-poker-usa',
  newyorkfreepoker: 'new-york-free-poker',
  nolimitnewyork: 'no-limit-new-york',
  nolimitpubpokertour: 'no-limit-pub-poker-tour',
  ontiltpokerutah: 'on-tilt-poker-utah',
  overthetoppokerleague: 'over-the-top-poker-league',
  pikespeakpoker: 'pikes-peak-poker',
  riverchasers: 'riverchasers',
  rocknrollpokerleague: 'rock-n-roll-poker-league',
  rockymountainpokervenues: 'rocky-mountain-poker-venues',
  silverton50center: 'silverton-senior-center',
  str8luckpokerleague: 'str8-luck-poker-league',
  sunshinepokerleague: 'sunshine-poker-league',
  thehistoriclobotheater: 'historic-lobo-theater',
  wickhamparkseniorcenter: 'wickham-park-senior-center',
};

/** The organizer's logo as a path on this site, or null. "(RnR)" and the like are not part of a name. */
export function organizerLogo(organizer) {
  const key = String(organizer || '').replace(/\s*\([^()]*\)/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.hasOwn(LOGOS, key) ? `/images/home-games/logos/${LOGOS[key]}.webp` : null;
}
