/**
 * GET /api/training/preflop-multistack
 * -----------------------------------------------------------------------------
 * Multi-stack & multi-format preflop reference charts:
 *   - cash_6max: 40 BB, 60 BB, 100 BB, 200 BB
 *   - cash_9max_live: 200 BB Live Casino
 *   - mtt_bba: 30 BB, 50 BB Big Blind Ante
 *
 * Public reference endpoint (fail-closed on unsupported gameType/stackDepth/
 * scenario/position). Keeps `/api/training/preflop-ranges` 100% unchanged for
 * its existing 6-max 100BB authority contract.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getAllHands, getCombos, withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import {
  MULTI_STACK_PROFILES,
  resolveMultiStackProfile,
  getMultiStackHandFrequencies,
} from '../../../src/lib/training/multiStackPreflopRanges.mjs';

function singleQueryValue(value, fallback = '') {
  if (Array.isArray(value)) return null;
  return value == null || value === '' ? fallback : String(value);
}

export default async function handler(req, res) {
  try {
    withTiming(res);
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'GET only' });
    }

    const gameType = singleQueryValue(req.query.gameType, 'cash_6max');
    const rawStack = singleQueryValue(req.query.stackDepth, '100');
    const stackDepth = rawStack !== null && /^\d+$/.test(rawStack.trim()) ? Number.parseInt(rawStack.trim(), 10) : NaN;
    const scenario = singleQueryValue(req.query.scenario, 'rfi')?.toLowerCase() ?? null;
    const position = singleQueryValue(req.query.position, 'BTN')?.toUpperCase() ?? null;

    if (!gameType || !Number.isInteger(stackDepth) || stackDepth <= 0 || !scenario || !position) {
      return res.status(422).json({
        success: false,
        error: 'Invalid multi-stack query parameters.',
        supportedProfiles: Object.values(MULTI_STACK_PROFILES).map((p) => ({
          gameType: p.gameType,
          stackDepth: p.stackDepth,
          label: p.label,
        })),
      });
    }

    const profile = resolveMultiStackProfile(gameType, stackDepth);
    if (!profile) {
      return res.status(422).json({
        success: false,
        error: 'Unsupported multi-stack format or stack depth.',
        supportedProfiles: Object.values(MULTI_STACK_PROFILES).map((p) => ({
          gameType: p.gameType,
          stackDepth: p.stackDepth,
          label: p.label,
        })),
      });
    }

    const validPositions = Object.hasOwn(profile.positionsByScenario, scenario)
      ? profile.positionsByScenario[scenario]
      : null;
    if (!validPositions) {
      return res.status(422).json({ success: false, error: 'Unsupported scenario.' });
    }
    if (!validPositions.includes(position)) {
      return res.status(422).json({
        success: false,
        error: `Unsupported position ${position} for ${scenario}.`,
        validPositions,
      });
    }

    const actionLabels = scenario === 'rfi'
      ? [{ label: 'Raise', key: 'raise' }, { label: 'Fold', key: 'fold' }]
      : scenario === 'vs3bet'
        ? [{ label: '4-Bet', key: 'raise' }, { label: 'Call', key: 'call' }, { label: 'Fold', key: 'fold' }]
        : [{ label: '3-Bet', key: 'raise' }, { label: 'Call', key: 'call' }, { label: 'Fold', key: 'fold' }];

    const gridData = {};
    let totalCombos = 0;
    let pairCombos = 0;
    let suitedCombos = 0;
    let offsuitCombos = 0;
    let pureHands = 0;
    let mixedHands = 0;
    for (const hand of getAllHands()) {
      const f = getMultiStackHandFrequencies(profile, scenario, position, hand);
      const active = Math.max(0, 1 - f.fold);
      if (active <= 0.005) {
        gridData[hand] = null;
        continue;
      }
      const combos = getCombos(hand) * active;
      totalCombos += combos;
      if (hand.length === 2) pairCombos += combos;
      else if (hand.endsWith('s')) suitedCombos += combos;
      else offsuitCombos += combos;
      if (active >= 0.95) pureHands += 1;
      else if (active > 0.05) mixedHands += 1;
      gridData[hand] = Object.fromEntries(
        actionLabels.map(({ label, key }) => [label, Math.round((Number(f[key]) || 0) * 1000) / 10]),
      );
    }

    const activePct = +((totalCombos / 1326) * 100).toFixed(1);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
    return res.status(200).json({
      success: true,
      profile: {
        gameType: profile.gameType,
        stackDepth: profile.stackDepth,
        label: profile.label,
        subtitle: profile.subtitle,
      },
      scenario,
      position,
      actions: actionLabels.map((a) => a.label),
      gridData,
      stats: {
        totalCombos: Math.round(totalCombos),
        maxCombos: 1326,
        rfiPct: activePct,
        activePct,
        pairCombos: Math.round(pairCombos),
        suitedCombos: Math.round(suitedCombos),
        offsuitCombos: Math.round(offsuitCombos),
        pureHands,
        mixedHands,
      },
      provenance: {
        authority: 'authored_reference',
        solverExact: false,
        corpus: `multistack_${profile.gameType}_${profile.stackDepth}bb`,
        disclosure: `${profile.rakeDisclosure}. Multi-stack study reference derived from the 100 BB equilibrium baseline.`,
      },
      availableProfiles: Object.values(MULTI_STACK_PROFILES).map((p) => ({
        gameType: p.gameType,
        stackDepth: p.stackDepth,
        label: p.label,
        subtitle: p.subtitle,
      })),
    });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
