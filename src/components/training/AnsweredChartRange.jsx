import React, { useEffect, useState } from 'react';
import { authedFetch } from '../../lib/authUtils';
import RangeGrid from './RangeGrid';
import { getAllHands } from '../../utils/trainingApiUtils';
import { chartHandMix, chartJamOpenerSeat, chartReferenceMatrix } from '../../lib/training/chartHandMix.mjs';

const presentation = {
    call: { label: 'Call', short: 'Call', color: '#2978da' },
    all_in: { label: 'All-In', short: 'All-In', color: '#2978da' },
    fold: { label: 'Fold', short: 'Fold', color: '#64798a' },
};

export default function AnsweredChartRange({ scenario, heroHand }) {
    const identity = scenario.chartScenarioHash;
    const artifact = scenario.chartArtifactId;
    const [range, setRange] = useState(null);
    const [failed, setFailed] = useState(false);
    const [request, setRequest] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            setRange(null);
            setFailed(false);
            const [kind, gameType, villainAction, heroPosition, stackDepth] = String(identity).split('|');
            if (kind !== 'chart' || !artifact || !stackDepth) throw new Error('Missing chart identity');
            const query = new URLSearchParams({ gameType, villainAction, heroPosition, stackDepth });
            const response = await authedFetch('/api/training/pushfold-chart-library?' + query, { signal: controller.signal });
            if (!response.ok) throw new Error('Chart unavailable');
            const payload = await response.json();
            const row = payload.authority === 'CHART_AUDITED' && payload.charts?.find(chart =>
                (chart.chart_id || identity) === artifact && chart.game_type === gameType &&
                chart.hero_position === heroPosition && chart.villain_action === villainAction &&
                String(chart.stack_depth) === stackDepth);
            const facingJam = chartJamOpenerSeat(row?.villain_action) !== null;
            const matrix = chartReferenceMatrix(row?.hand_matrix, facingJam, gameType);
            if (!matrix) throw new Error('Missing chart');
            const action = facingJam ? 'call' : 'all_in';
            const grid = Object.fromEntries(getAllHands().map(hand => {
                if (matrix[hand]?.withheld) return [hand, null];
                const mix = chartHandMix(matrix[hand], facingJam);
                return [hand, { [action]: mix.play * 100, fold: mix.fold * 100 }];
            }));
            if (!controller.signal.aborted) setRange({ grid, action, identity, artifact });
        }
        load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
        return () => controller.abort();
    }, [identity, artifact, request]);

    if (failed) return <p role="status">The Chart For This Hand Is Unavailable. <button type="button" onClick={() => setRequest(value => value + 1)}>Retry Chart</button></p>;
    if (!range || range.identity !== identity || range.artifact !== artifact) return <p role="status">Loading The Chart For This Hand…</p>;
    return <div data-training-answered-chart={identity}>
        {Object.values(range.grid).includes(null) && <p>Blank Cells Have No Confirmed Recommendation.</p>}
        <RangeGrid gridData={range.grid} actions={[range.action, 'fold']} actionPresentation={presentation}
            compact cellSize={27} heroHand={heroHand} />
    </div>;
}
