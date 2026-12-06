// Amounts are chips. A raise is a street total, while a call is the extra chips owed.
export function preflopContributions(hand) {
  const hero = hand.heroPos === 'BB' ? 2 : hand.heroPos === 'SB' ? 1 : 0;
  const opponent = hero + hand.streets.preflop.facingBet;
  return { hero, opponent };
}

export function feltWagerLimits({ heroStack, villainStack, posted = 0, opponentBet = 0, preflop = false }) {
  const owed = Math.max(0, opponentBet - posted);
  const call = Math.min(heroStack, owed);
  const maximum = Math.min(posted + heroStack, opponentBet + villainStack);
  const increment = preflop ? Math.max(2, opponentBet - 2) : Math.max(2, opponentBet);
  const minimum = Math.min(maximum, opponentBet + increment);
  return { call, minimum, maximum, canRaise: maximum > opponentBet };
}
