import { useEffect, useState } from 'react';
import { authedFetch } from '../../../lib/authUtils';
import { buildSecondChanceModel } from './secondChanceModel.mjs';

/**
 * Second Chance (Best Early Exit) panel inside My Run. Renders nothing while
 * the server switch is off and the viewer holds no award, so with the switch
 * off the page is unchanged.
 */
export default function SecondChancePanel({ tournamentId, signedIn = false, refreshKey = '' }) {
    const [dto, setDto] = useState(null);

    useEffect(() => {
        if (!tournamentId) return undefined;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        let active = true;
        (async () => {
            try {
                const url = `/api/trivia/nightly/second-chance?tournamentId=${encodeURIComponent(tournamentId)}`;
                const response = signedIn
                    ? await authedFetch(url, { method: 'GET', signal: controller?.signal })
                    : await fetch(url, { method: 'GET', signal: controller?.signal });
                const payload = await response.json().catch(() => null);
                if (active) setDto(response.ok ? payload : null);
            } catch {
                // Optional panel: a failed read shows nothing rather than a wrong standing.
                if (active) setDto(null);
            }
        })();
        return () => {
            active = false;
            controller?.abort();
        };
    }, [tournamentId, signedIn, refreshKey]);

    const model = buildSecondChanceModel(dto);
    if (!model) return null;
    return (
        <div className="tt-second-chance" data-second-chance="true" aria-label="Second Chance">
            <span className="tc-label">{model.headline}</span>
            {model.freeEntry ? <p className="tt-second-chance__free tc-ink--green">{model.freeEntry.line}</p> : null}
            {model.winnerLine ? <p className="tt-second-chance__winner tc-ink--green">{model.winnerLine}</p> : null}
            {model.note ? <p className="tt-second-chance__note">{model.note}</p> : null}
            {model.rows.length > 0 ? (
                <ol className="tt-second-chance__rows">
                    {model.rows.map((row) => (
                        <li key={row.key} data-mine={row.mine ? 'true' : undefined}>
                            <span className="tt-second-chance__rank">{row.rank}</span>
                            <span className="tt-second-chance__name" data-preserve-case="true">{row.name}</span>
                            <span className="tt-second-chance__detail">{row.detail}</span>
                        </li>
                    ))}
                </ol>
            ) : null}
            {model.viewerLine ? <p className="tt-second-chance__viewer tc-ink--blue">{model.viewerLine}</p> : null}
        </div>
    );
}
