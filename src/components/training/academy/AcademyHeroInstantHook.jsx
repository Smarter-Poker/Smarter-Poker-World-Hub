import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Coins } from 'lucide-react';
import { resolveArenaCardUrl } from '../../../lib/clubArenaTheme';
import { recordGuestHeroHook, useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import styles from './AcademyCourse.module.css';

const spots = [
  {
    id: 'one-chip-trap', title: 'Calling A Bet', correct: 'call',
    prompt: 'A player bets 15 chips in a tournament. Without saying anything, you put in one 100-chip piece. What does that mean?',
    choices: [['call', 'Call 15'], ['raise', 'Raise To 100'], ['wait', 'Wait To Decide'], ['raise-by', 'Raise By 100']],
    explain: 'This is a call. The dealer returns 85 chips in change. To raise with one larger chip, say “raise” before putting it in.',
  },
  {
    id: 'kicker-tiebreaker', title: 'Breaking A Tie', correct: 'you',
    prompt: 'You both have two pairs, aces and eights. Look at the fifth card in each hand. Who wins?',
    choices: [['you', 'My King Wins'], ['other', 'Their Jack Wins'], ['split', 'We Split The Pot'], ['next', 'Deal Another Card']],
    explain: 'You win. Both players use two aces and two eights. Your king beats their jack as the fifth card. This tie-breaking card is called a kicker.',
  },
];

const groups = [
  { name: 'Your Cards', cards: [['hearts', 'a', 'Ace'], ['diamonds', 'k', 'King']] },
  { name: 'Shared Cards', cards: [['clubs', 'a', 'Ace'], ['diamonds', '8', 'Eight'], ['spades', '8', 'Eight'], ['clubs', '4', 'Four'], ['hearts', '2', 'Two']] },
  { name: 'Their Cards', cards: [['spades', 'a', 'Ace'], ['spades', 'j', 'Jack']] },
];

export default function AcademyHeroInstantHook() {
  const [prefs] = useAcademyPrefs();
  const theme = useClubArenaTableTheme();
  const [position, setPosition] = useState(0);
  const [answers, setAnswers] = useState({});
  const spot = spots[position];
  const selectedId = answers[spot.id] ?? null;

  function answer(id) {
    if (selectedId !== null) return;
    setAnswers(previous => ({ ...previous, [spot.id]: id }));
    recordGuestHeroHook({ correct: id === spot.correct });
  }

  return (
    <section className={styles.exercise} aria-labelledby="instant-hook-h">
      <div className={styles.planHead}>
        <h3 id="instant-hook-h">Test Your Poker Instinct</h3>
        <span className={styles.eyebrow}>{spots.filter(item => answers[item.id] === item.correct).length} Of 2 Correct</span>
      </div>
      <div className={styles.toolRow} role="group" aria-label="Choose A Practice Question">
        {spots.map((item, index) => (
          <button type="button" className="sd-button" key={item.id}
            aria-pressed={position === index} onClick={() => setPosition(index)}>{item.title}</button>
        ))}
      </div>
      <div className={styles.example} style={theme?.feltLayers ? {
        backgroundImage: `linear-gradient(110deg, rgba(5,18,32,.92), rgba(5,18,32,.75)), ${theme.feltLayers}`,
      } : undefined}>
        {position === 0 ? (
          <div className={styles.wager}><Coins size={28} aria-hidden="true" />
            <span><small>The Bet</small><strong>15 Chips</strong></span>
            <span><small>Your Chip</small><strong>100 Chips</strong></span>
          </div>
        ) : groups.map(group => (
          <div className={styles.cardsGroup} key={group.name}><span>{group.name}</span>
            <div className={styles.cards}>{group.cards.map(([suit, rank, label]) => (
              <img key={suit + rank} width="50" height="70" draggable="false" alt={`${label} of ${suit}`}
                src={resolveArenaCardUrl(suit, rank, prefs.fourColorDeck ? '4color' : '2color')} />
            ))}</div>
          </div>
        ))}
      </div>
      <p data-preserve-case="true">{spot.prompt}</p>
      <div className={styles.toolRow} role="group" aria-label="Choose Your Answer">
        {spot.choices.map(([id, label]) => (
          <button key={id} type="button" className="sd-button" disabled={selectedId !== null}
            aria-pressed={selectedId === id} onClick={() => answer(id)}>{label}</button>
        ))}
      </div>
      {selectedId !== null && (
        <div role="status" className={styles.feedback}>
          <strong>{selectedId === spot.correct ? 'Correct' : 'Here’s The Rule'}</strong>
          <p data-preserve-case="true">{spot.explain}</p>
          <div className={styles.toolRow}>
            <button type="button" className="sd-button" onClick={() => setPosition(1 - position)}>Try The Other Question</button>
            <button type="button" className="sd-button" onClick={() => setAnswers(previous => ({ ...previous, [spot.id]: null }))}>Try Again</button>
          </div>
        </div>
      )}
      <Link href="/hub/training/academy/phase-1/course-1-1" className="sd-button">Start The First Lesson <ArrowRight size={16} aria-hidden="true" /></Link>
    </section>
  );
}
