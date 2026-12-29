import React from 'react';
import { TOURNAMENT_FORMATS } from '../../lib/poker-near-me/tournamentValue.mjs';

export default function TournamentFormatSelect({ value, onChange, className }) {
    return (
        <select className={className} aria-label="Tournament Format" value={value}
            onChange={event => onChange(event.target.value)}>
            <option value="all">All Formats</option>
            {Object.entries(TOURNAMENT_FORMATS).map(([key, label]) =>
                <option key={key} value={key}>{label}</option>)}
        </select>
    );
}
