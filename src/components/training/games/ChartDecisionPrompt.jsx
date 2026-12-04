import React, { useId, useState } from 'react';
import { readablePokerCard, SUIT_SYMBOL } from '../../../lib/pokerCardMarkup';
import styles from './ChartDecisionPrompt.module.css';

const positions = {
    UTG: 'under the gun', 'UTG+1': 'one seat after under the gun',
    MP: 'middle position', 'MP+1': 'one seat after middle position',
    'BTN/SB': 'button and small blind', HJ: 'hijack', CO: 'cutoff', BTN: 'button', SB: 'small blind', BB: 'big blind',
};
const definitions = {
    ...positions,
    BB: 'Big blind. One BB is the size of the larger forced bet.',
    ante: 'The big blind posts this extra amount for the table before the hand. It goes straight into the pot.',
};

export function chartPositionName(seat) {
    return positions[seat] || seat;
}

export function cardName(card) {
    const code = String(card || '');
    return readablePokerCard(code.slice(0, -1).toUpperCase().replace(/^10$/, 'T'), code.slice(-1).toLowerCase()) || code;
}

export default function ChartDecisionPrompt({ table, cards, scenario, history }) {
    const [definition, setDefinition] = useState(null);
    const definitionId = useId();
    const term = (key) => (
        <button type="button" className={styles.term} aria-label={`Define ${key}`}
            aria-description={definitions[key]} aria-expanded={definition === key} aria-controls={definitionId}
            onClick={() => setDefinition(definition === key ? null : key)}>{key}</button>
    );
    const facingJam = table.chartNode === 'facing_jam';
    const behind = table.seatsBehind.length;
    const hero = chartPositionName(table.heroSeat);
    const decision = facingJam ? 'Call or fold?' : 'All-in or fold?';
    const action = facingJam ? 'moves all-in' : `raises to ${table.raiseToBb} BB`;
    const firstIn = table.foldedSeats.length ? 'Everyone folds to you.' : 'You act first.';
    const spokenAction = table.openerSeat ? `${chartPositionName(table.openerSeat)} ${action.replace(' BB', ' big blinds')}.` : firstIn;
    return (
        <div className={styles.prompt} data-training-chart-question="true"
            onKeyDown={event => { if (event.target.closest('button, summary')) event.stopPropagation(); }}>
            <h2 data-training-question-text="true" tabIndex={-1}
                aria-label={`${spokenAction} You hold ${cards.map(cardName).join(' and ')} (${hero}). ${decision}`}>
                {table.openerSeat
                    ? <>{term(table.openerSeat)} {action}.</>
                    : firstIn}
                {' '}You hold{' '}
                {cards.map((card, index) => (
                    <React.Fragment key={card}>{index ? ' ' : ''}
                        <span role="img" aria-label={cardName(card)}>{card[0] === 'T' ? '10' : card[0]}{SUIT_SYMBOL[card[1]]}</span>
                    </React.Fragment>
                ))} ({hero}). {decision}
            </h2>
            <div data-training-question-context="true" className={styles.facts}>
                {table.tableSize}-Handed · {table.equalStackBb} {term('BB')} Stacks · {table.anteBb ? <>{table.anteBb} BB {term('ante')}</> : 'No ante'}
                {scenario?.isPKO && <> · +{scenario.bountyBb} BB Bounty Per Knockout</>}
            </div>
            <div className={styles.details}>
                {behind ? `${behind} ${behind === 1 ? 'player' : 'players'} behind you` : 'You close the action'}
                <details><summary>Hand History</summary><p>{history}</p></details>
            </div>
            <div id={definitionId} role="status" data-training-term-definition="true">
                {definition && <p>{definitions[definition]}</p>}
            </div>
        </div>
    );
}
