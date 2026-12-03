import SandboxPokerTable from '../../sandbox/SandboxPokerTable';

function codes(cards) {
  return cards.map(card => typeof card === 'string' ? card : card.rank + card.suit);
}

// Authored examples contain only the players, cards and street shown to the learner.
export default function AcademyHandDiagram({
  hero = [], board = [], heroPosition = 'BTN', opponents = ['BB'], opponentCards, opponentFolded,
  fourColorDeck, variant = 'nlh', acting, dealerPosition = 'BTN', theme,
}) {
  const street = ({ 0: 'preflop', 3: 'flop', 4: 'turn', 5: 'river' })[board.length];
  const actorIndex = opponents.indexOf(acting);
  const activeActorKey = acting === true || acting === heroPosition ? 'hero' :
    actorIndex >= 0 ? `villain_${actorIndex}` : null;
  return (
    <SandboxPokerTable readOnly diagramOnly simpleMode variant={variant} heroPosition={heroPosition}
      heroCards={codes(hero)} communityCards={codes(board)} street={street}
      villains={opponents.map(position => ({ position, archetype: { name: 'Opponent' } }))}
      villainHoleCards={opponentCards && { villain_0: codes(opponentCards) }}
      foldedSeats={opponentFolded ? { villain_0: true } : undefined}
      activeActorKey={activeActorKey} dealerPosition={dealerPosition}
      deckStyle={fourColorDeck === false ? '2color' : '4color'}
      tableSkinId={theme?.tableId} roomBgId={theme?.backgroundId}
      cardBackId={theme?.cardsId} dealerButtonId={theme?.buttonId} />
  );
}
