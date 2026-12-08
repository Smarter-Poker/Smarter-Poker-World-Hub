import { useState } from "react";
import styles from "./Passport.module.css";

const hands = [
  [
    "A♠ 9♠ 3♦ 2♥ K♣",
    "With Q♠ J♠ On The Flop, What Draw Do You Have?",
    "A Flush Draw. Another Spade Makes Five Spades.",
  ],
  [
    "K♣ K♦ 7♥ 4♠ 2♣",
    "What Changes When You See Two Kings On The Flop?",
    "The Board Is Paired. Every Remaining Player Can Use At Least The Pair Of Kings.",
  ],
  [
    "8♠ 9♦ T♣ 2♥ A♣",
    "What Can J♣ Q♥ Make On This Flop?",
    "A Queen-High Straight Using 8, 9, T, J And Q.",
  ],
  [
    "2♣ 5♦ 8♥ J♠ Q♣",
    "Could A Player Already Have A Flush On This Flop?",
    "No. The Flop Has Three Different Suits And A Hold’em Player Holds Two Hole Cards.",
  ],
  [
    "A♣ 2♦ 3♥ 9♣ K♠",
    "What Does 4♠ 5♠ Make On The Flop?",
    "A Five-High Straight. The Ace Is The Low End Of The Straight.",
  ],
  [
    "Q♣ 8♦ 8♥ Q♠ Q♦",
    "What Is The Best Five-Card Hand On The Final Board?",
    "A Full House, Queens Full Of Eights.",
  ],
  [
    "2♥ 6♥ T♥ 4♣ K♠",
    "What Does A♥ 8♥ Make On This Flop?",
    "An Ace-High Flush.",
  ],
];

const seats = [
  [
    "At A Conventional Nine-Handed Hold’em Table, Who Acts First Before The Flop?",
    "Under The Gun",
    "The Button",
  ],
  [
    "Which Position Sits Immediately To The Right Of The Cutoff?",
    "Hijack",
    "Small Blind",
  ],
  [
    "Which Position Acts Immediately Before The Button Before The Flop At A Full Table?",
    "Cutoff",
    "Big Blind",
  ],
  [
    "Who Ordinarily Acts Last After The Flop When Still In The Hand?",
    "The Button",
    "The Small Blind",
  ],
  [
    "In Heads-Up Hold’em, Who Posts The Small Blind?",
    "The Button",
    "The Non-Button Player",
  ],
  [
    "At A Full Table, Which Blind Acts Last Before The Flop When There Is No Further Raise?",
    "Big Blind",
    "Small Blind",
  ],
  [
    "Who Acts First On The Flop In Heads-Up Hold’em?",
    "The Non-Button Player",
    "The Button",
  ],
];

export default function PassportStudy({ slot }) {
  const [street, setStreet] = useState(3),
    [reveal, setReveal] = useState(false),
    [answer, setAnswer] = useState(null);
  if (slot < 15 || slot > 28) return null;
  if (slot <= 21) {
    const [runout, prompt, analysis] = hands[slot - 15];
    const cards = runout.split(" ").slice(0, street);
    return (
      <section className={styles.study}>
        <p className={styles.kicker}>
          Final Table · {["Flop", "Turn", "River"][street - 3]}
        </p>
        <h3>{prompt}</h3>
        <div className={styles.cards} aria-label="Community Cards">
          {cards.map((card) => (
            <b key={card}>{card}</b>
          ))}
        </div>
        {street < 5 && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setStreet(street + 1)}
          >
            {street === 3 ? "Deal The Turn" : "Deal The River"}
          </button>
        )}
        {(slot !== 20 || street === 5) && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setReveal(!reveal)}
          >
            {reveal ? "Hide Analysis" : "Reveal Analysis"}
          </button>
        )}
        {reveal && <p role="status">{analysis}</p>}
      </section>
    );
  }
  const [prompt, correct, other] = seats[slot - 22];
  return (
    <section className={styles.study}>
      <p className={styles.kicker}>Position Lab</p>
      <h3>{prompt}</h3>
      {(slot % 2 === 0 ? [other, correct] : [correct, other]).map((value) => (
        <button
          key={value}
          className={styles.secondary}
          onClick={() => setAnswer(value)}
          type="button"
        >
          {value}
        </button>
      ))}
      {answer && (
        <p role="status">
          {answer === correct
            ? "Correct. " + correct + "."
            : "Try The Other Position."}
        </p>
      )}
    </section>
  );
}
