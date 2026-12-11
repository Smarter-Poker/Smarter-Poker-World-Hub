import SandboxPokerTable, { WinningCardsContext } from '../../sandbox/SandboxPokerTable';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { handDiagramAccessibleName } from './cardAccessibleName.mjs';

function codes(cards) {
  return cards.map(card => typeof card === 'string' ? card : card.rank + card.suit);
}

// Authored examples contain only the players, cards and street shown to the learner.
export default function AcademyHandDiagram({
  hero = [], board = [], heroPosition = 'BTN', opponents = ['BB'], opponentCards, opponentFolded,
  pot, winningCards = null, fourColorDeck, colorBlindDeck, deckStyle, variant = 'nlh', acting, dealerPosition = 'BTN', theme,
}) {
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle =
    deckStyle ||
    resolveAcademyDeckStyle({
      fourColorDeck: fourColorDeck !== undefined ? fourColorDeck : prefs.fourColorDeck,
      colorBlindDeck: colorBlindDeck !== undefined ? colorBlindDeck : prefs.colorBlindDeck,
    });
  const street = ({ 0: 'preflop', 3: 'flop', 4: 'turn', 5: 'river' })[board.length];
  const actorIndex = opponents.indexOf(acting);
  const activeActorKey = acting === true || acting === heroPosition ? 'hero' :
    actorIndex >= 0 ? `villain_${actorIndex}` : null;
  // The table is a picture: one image whose name says every card in words, so
  // a screen reader never meets the seat art or a bare card code.
  const label = handDiagramAccessibleName({
    hero: codes(hero), board: codes(board), heroPosition, opponents,
    opponentCards: opponentCards && codes(opponentCards), opponentFolded, pot,
  });
  return (
    <div role="img" aria-label={label} data-academy-hand-diagram="" style={{ minWidth: 0 }}>
    <div aria-hidden="true">
    <WinningCardsContext.Provider value={winningCards}>
      <SandboxPokerTable readOnly diagramOnly simpleMode variant={variant}
        showDiagramPot={Number.isFinite(pot)} pot={pot} stakesDisplay="chips" heroPosition={heroPosition}
        heroCards={codes(hero)} communityCards={codes(board)} street={street}
        villains={opponents.map(position => ({ position, archetype: { name: 'Opponent' } }))}
        villainHoleCards={opponentCards && { villain_0: codes(opponentCards) }}
        foldedSeats={opponentFolded ? { villain_0: true } : undefined}
        activeActorKey={activeActorKey} dealerPosition={dealerPosition}
        deckStyle={resolvedDeckStyle}
        tableSkinId={theme?.tableId} roomBgId={theme?.backgroundId}
        cardBackId={theme?.cardsId} dealerButtonId={theme?.buttonId} />
    </WinningCardsContext.Provider>
    </div>
    </div>
  );
}
