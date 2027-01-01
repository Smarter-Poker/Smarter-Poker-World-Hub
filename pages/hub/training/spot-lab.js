/**
 * PRO SPOT & RANGE LAB
 * Route: /hub/training/spot-lab
 * Combines 3 solver-exact study engines backed directly by `public.solved_spots_gold`:
 *   1. Side-by-Side Equilibrium Vs Node-Locked Exploit Diff Viewer (/api/training/nodelock-diff)
 *   2. Audited Board-Texture & Runout Aggregate Explorer (/api/training/texture-aggregate)
 *   3. Interactive "Paint The Range" & "Find The Indifferent Combo" Drill (/api/training/node-range-matrix)
 */
import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { authedFetch, getFreshAccessToken } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import {
  POPULATION_NODELOCK_PRESETS,
  applyPopulationExploitOverlay,
  computeEquityDistributionCDF,
  parseSolverRangeString,
  formatSolverRangeString,
} from '../../../src/lib/training/wave13Engines.mjs';
import {
  computeRangeAdvantageAndEQR,
  computeSolverCoverageGaps,
} from '../../../src/lib/training/wave16Core.mjs';
import { buildTrainingSeoMeta } from '../../../src/lib/training/trainingSeoSchema.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import at from '../../../src/styles/training/analysis-tools.module.css';

const ArenaMultiStreetSimModal = dynamic(
  () => import('../../../src/components/training/games/ArenaMultiStreetSimModal'),
  { ssr: false }
);

const SPOT_LAB_SEO_META = buildTrainingSeoMeta({
  pageKey: 'spot-lab',
  title: 'Pro Spot & Range Lab | Smarter.Poker',
  description: 'Explore Side-By-Side Node-Lock Exploit Diffs, OOP Vs IP Equity Curves, PioSOLVER Range Import/Export, And Interactive Paint-The-Range Drills.',
  path: '/hub/training/spot-lab',
});

const DEFAULT_BASELINE_GRID = Object.freeze({
  AA: { bet: 75, check: 25 },
  KK: { bet: 70, check: 30 },
  QQ: { bet: 65, check: 35 },
  JJ: { bet: 55, check: 45 },
  TT: { bet: 50, check: 50 },
  AKs: { bet: 80, check: 20 },
  AQs: { bet: 72, check: 28 },
  AJs: { bet: 60, check: 40 },
  KQs: { bet: 68, check: 32 },
  QJs: { bet: 55, check: 45 },
  JTs: { bet: 50, check: 50 },
  A5s: { bet: 62, check: 38 },
  AKo: { bet: 66, check: 34 },
  AQo: { bet: 54, check: 46 },
  KQo: { bet: 48, check: 52 },
  '98s': { bet: 42, check: 58 },
  '76s': { bet: 38, check: 62 },
});

const RANKS_DESC = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUITS_META = [
  { code: 's', symbol: '♠', label: 'Spades', color: '#e2e8f0' },
  { code: 'h', symbol: '♥', label: 'Hearts', color: '#f87171' },
  { code: 'd', symbol: '♦', label: 'Diamonds', color: '#38bdf8' },
  { code: 'c', symbol: '♣', label: 'Clubs', color: '#6ee7b7' },
];

function computeAggFreq(cell, actions) {
  if (!cell?.frequencies || !Array.isArray(actions)) return null;
  const aggIds = actions.filter((a) => ['bet', 'raise', 'all_in'].includes(a.family)).map((a) => a.id);
  const targetIds = aggIds.length > 0 ? aggIds : actions.slice(0, 1).map((a) => a.id);
  return +targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0).toFixed(1);
}

const RUNOUT_CLASS_LABELS = {
  overcard: 'Overcard Turn',
  flush_completing: 'Flush Completing',
  board_pairing: 'Board Pairing',
  straight_completing: 'Straight Completing',
  brick: 'Low Brick',
};

const RUNOUT_FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'overcard', label: 'Overcards' },
  { id: 'flush_completing', label: 'Flush-Completing' },
  { id: 'board_pairing', label: 'Board-Pairing' },
  { id: 'straight_completing', label: 'Straight-Completing' },
];

function computeSuitBlockerBreakdown(handClass, boardCards) {
  const cls = String(handClass || '').trim();
  const dead = new Set((Array.isArray(boardCards) ? boardCards : []).map((c) => `${String(c)[0]?.toUpperCase() || ''}${String(c)[1]?.toLowerCase() || ''}`));
  const suits = ['s', 'h', 'd', 'c'];
  if (cls.length < 2) return { totalCombos: 0, liveCombos: 0, blockedCombos: 0, blockers: [] };
  const r1 = cls[0].toUpperCase();
  const r2 = cls[1].toUpperCase();
  const isPair = cls.length === 2;
  const isSuited = cls.endsWith('s');
  const combos = [];
  if (isPair) {
    for (let i = 0; i < suits.length; i += 1) {
      for (let j = i + 1; j < suits.length; j += 1) {
        combos.push([`${r1}${suits[i]}`, `${r2}${suits[j]}`]);
      }
    }
  } else if (isSuited) {
    for (const s of suits) {
      combos.push([`${r1}${s}`, `${r2}${s}`]);
    }
  } else {
    for (const s1 of suits) {
      for (const s2 of suits) {
        if (s1 !== s2) combos.push([`${r1}${s1}`, `${r2}${s2}`]);
      }
    }
  }
  const blockers = new Set();
  let liveCombos = 0;
  for (const [c1, c2] of combos) {
    if (dead.has(c1) || dead.has(c2)) {
      if (dead.has(c1)) blockers.add(c1);
      if (dead.has(c2)) blockers.add(c2);
    } else {
      liveCombos += 1;
    }
  }
  return {
    totalCombos: combos.length,
    liveCombos,
    blockedCombos: combos.length - liveCombos,
    blockers: [...blockers],
  };
}

function classifyRunoutTextureForCard(cardKey, flopCards) {
  const rankOrder = '23456789TJQKA';
  const r = cardKey[0]?.toUpperCase() || '';
  const s = cardKey[1]?.toLowerCase() || '';
  const flopRanks = flopCards.map((c) => c[0]?.toUpperCase() || '');
  const flopSuits = flopCards.map((c) => c[1]?.toLowerCase() || '');
  const flopIdx = flopRanks.map((fr) => rankOrder.indexOf(fr)).filter((idx) => idx >= 0);
  const cardIdx = rankOrder.indexOf(r);
  const maxFlopIdx = flopIdx.length > 0 ? Math.max(...flopIdx) : -1;
  const suitCounts = flopSuits.reduce((acc, fs) => ({ ...acc, [fs]: (acc[fs] || 0) + 1 }), {});
  const tags = new Set();
  if (flopRanks.includes(r)) tags.add('board_pairing');
  if (cardIdx > maxFlopIdx && maxFlopIdx >= 0) tags.add('overcard');
  if ((suitCounts[s] || 0) >= 2) tags.add('flush_completing');
  const distinctIdx = [...new Set([...flopIdx, cardIdx])].sort((a, b) => a - b);
  if (distinctIdx.length >= 3 && (distinctIdx[distinctIdx.length - 1] - distinctIdx[0] <= 4)) {
    tags.add('straight_completing');
  }
  return tags;
}

const TEXTURE_FAMILIES = [
  { id: 'gto_v31_training_cash', label: '6-Max 100BB Cash' },
  { id: 'gto_v31_training_cash_raked', label: 'Raked Cash Tiers' },
  { id: 'gto_v31_training_cash_live', label: 'Live Casino 200BB' },
  { id: 'gto_v31_training_mtt_icm', label: 'MTT ICM Postflop' },
  { id: 'gto_v31_training_mtt', label: 'MTT Squeeze & Stop-Go' },
  { id: 'gto_v31_training_spin', label: '3-Max Spins' },
  { id: 'gto_v31_training_multistreet', label: 'Multi-Street Chains' },
];

export default function SpotLabPage() {
  useTrainingBus('spot-lab');
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('nodelock');
  const [nodelockData, setNodelockData] = useState(null);
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [selectedSampleId, setSelectedSampleId] = useState('');
  const [diffMatrices, setDiffMatrices] = useState({ sampleId: '', nl: null, eq: null, loading: false });
  const [hoveredDiffClass, setHoveredDiffClass] = useState(null);
  const [textureGameType, setTextureGameType] = useState('gto_v31_training_cash');
  const [textureData, setTextureData] = useState(null);
  const [paintMatrix, setPaintMatrix] = useState(null);
  const [paintedCells, setPaintedCells] = useState({});
  const [paintGraded, setPaintGraded] = useState(null);
  const [runoutFlop, setRunoutFlop] = useState('');
  const [runoutFlopQuery, setRunoutFlopQuery] = useState('');
  const [runoutData, setRunoutData] = useState(null);
  const [flipBusy, setFlipBusy] = useState(false);
  const [flipNotice, setFlipNotice] = useState('');
  const [matrixLoading, setMatrixLoading] = useState(false);
  const [matrixError, setMatrixError] = useState('');
  const [textureError, setTextureError] = useState('');
  const [selectedExploitPresetId, setSelectedExploitPresetId] = useState(POPULATION_NODELOCK_PRESETS[0].id);
  const [rangeIoFormat, setRangeIoFormat] = useState('pio');
  const [rangeIoInput, setRangeIoInput] = useState('AA:1.00,KK:1.00,QQ:0.85,AKs:1.00,AQs:0.75,KQs:0.65,JTs:0.50');
  const [rangeIoNotice, setRangeIoNotice] = useState('');
  const [multiStreetSimOpen, setMultiStreetSimOpen] = useState(false);
  const [hoveredPaintClass, setHoveredPaintClass] = useState(null);
  const [handSearchInput, setHandSearchInput] = useState('');
  useEffect(() => {
    setHandSearchInput('');
    setRunoutFlopQuery('');
  }, [activeTab]);
  const [runoutTextureFilter, setRunoutTextureFilter] = useState('all');
  const [savedRanges, setSavedRanges] = useState([]);
  const [savedRangeSignedOut, setSavedRangeSignedOut] = useState(false);
  const [selectedSavedRangeKey, setSelectedSavedRangeKey] = useState('');
  const [coverageGaps, setCoverageGaps] = useState(null);
  const [hydratedQueryContext, setHydratedQueryContext] = useState(null);
  const matrixAbortRef = useRef(null);
  const matrixReqIdRef = useRef(0);
  const lastMatrixQueryRef = useRef({ artifactId: '', scenarioHash: '' });
  const dragBrushRef = useRef({ active: false, paintValue: true, pointerHandled: false });

  const loadMatrixByQuery = useCallback(({ artifactId = '', scenarioHash = '' } = {}) => {
    const cleanArt = String(artifactId || '').trim();
    const cleanHash = String(scenarioHash || '').trim();
    if (!cleanArt && !cleanHash) return;
    lastMatrixQueryRef.current = { artifactId: cleanArt, scenarioHash: cleanHash };
    if (matrixAbortRef.current) matrixAbortRef.current.abort();
    const ctrl = new AbortController();
    matrixAbortRef.current = ctrl;
    const reqId = ++matrixReqIdRef.current;
    setMatrixLoading(true);
    setMatrixError('');
    setFlipNotice('');
    const qs = new URLSearchParams();
    if (cleanArt) qs.set('artifactId', cleanArt);
    if (cleanHash) qs.set('scenarioHash', cleanHash);
    authedFetch(`/api/training/node-range-matrix?${qs.toString()}`, { signal: ctrl.signal })
      .then((mr) => (mr.ok ? mr.json() : null))
      .then((mJson) => {
        if (ctrl.signal.aborted || reqId !== matrixReqIdRef.current) return;
        if (mJson?.success && mJson.matrix) {
          setPaintMatrix(mJson);
          setPaintedCells({});
          setPaintGraded(null);
        } else {
          setMatrixError('Requested PioSOLVER 3.8.0 Matrix Could Not Be Loaded.');
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted && reqId === matrixReqIdRef.current) {
          setMatrixError('Unable To Reach The Solver Matrix Service Right Now.');
        }
      })
      .finally(() => {
        if (!ctrl.signal.aborted && reqId === matrixReqIdRef.current) {
          setMatrixLoading(false);
        }
      });
  }, []);

  const loadMatrixByArtifactId = useCallback((artId) => {
    loadMatrixByQuery({ artifactId: artId });
  }, [loadMatrixByQuery]);

  const handleRetryMatrix = useCallback(() => {
    const last = lastMatrixQueryRef.current;
    if (last?.artifactId || last?.scenarioHash) {
      loadMatrixByQuery(last);
    }
  }, [loadMatrixByQuery]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const SPOT_LAB_TABS = ['nodelock', 'aggregate', 'paint', 'runouts'];
    const onSpotLabKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = String(e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (e.key === '[' || e.key === ']') {
        e.preventDefault();
        const idx = SPOT_LAB_TABS.indexOf(activeTab);
        const cur = idx >= 0 ? idx : 0;
        const next = e.key === ']'
          ? SPOT_LAB_TABS[(cur + 1) % SPOT_LAB_TABS.length]
          : SPOT_LAB_TABS[(cur - 1 + SPOT_LAB_TABS.length) % SPOT_LAB_TABS.length];
        setActiveTab(next);
      } else if ((e.key === 'r' || e.key === 'R') && matrixError) {
        e.preventDefault();
        handleRetryMatrix();
      }
    };
    window.addEventListener('keydown', onSpotLabKeyDown);
    return () => window.removeEventListener('keydown', onSpotLabKeyDown);
  }, [activeTab, matrixError, handleRetryMatrix]);

  useEffect(() => () => {
    if (matrixAbortRef.current) matrixAbortRef.current.abort();
  }, []);

  useEffect(() => {
    if (!router.isReady) return;
    const qArt = typeof router.query.artifactId === 'string' ? router.query.artifactId.trim() : '';
    const qHash = typeof router.query.scenarioHash === 'string' ? router.query.scenarioHash.trim() : '';
    const qTab = typeof router.query.tab === 'string' ? router.query.tab.trim().toLowerCase() : '';
    const qBoard = typeof router.query.board === 'string' ? router.query.board.trim() : '';
    const qQuery = typeof router.query.q === 'string' ? router.query.q.trim() : '';
    const qStreet = typeof router.query.street === 'string' ? router.query.street.trim().toLowerCase() : '';
    const qStack = typeof router.query.stack === 'string' ? router.query.stack.trim() : '';
    const qPosition = typeof router.query.position === 'string' ? router.query.position.trim().toUpperCase() : '';

    if (qBoard || qQuery || qStreet || qStack || qPosition) {
      const rawBoardSource = qBoard || qQuery;
      const extractedCards = (rawBoardSource.match(/(?:10|[2-9TJQKA])[shdc]/gi) || [])
        .map((token) => {
          const norm = token.replace(/^10/, 'T');
          return `${norm[0].toUpperCase()}${norm[1].toLowerCase()}`;
        })
        .slice(0, 5);
      const compactFlop = extractedCards.length >= 3 ? extractedCards.slice(0, 3).join('') : '';
      if (compactFlop) {
        setRunoutFlopQuery(compactFlop);
        setRunoutFlop(compactFlop);
      } else if (qBoard) {
        setRunoutFlopQuery(qBoard.replace(/\s+/g, ''));
      } else if (qQuery) {
        setRunoutFlopQuery(qQuery);
      }
      const parsedStack = parseInt(qStack, 10);
      if (Number.isFinite(parsedStack)) {
        if (parsedStack >= 180) setTextureGameType('gto_v31_training_cash_live');
        else if (parsedStack <= 40) setTextureGameType('gto_v31_training_mtt_icm');
      }
      setHydratedQueryContext({
        board: extractedCards.length > 0 ? extractedCards.join(' ') : qBoard,
        q: qQuery,
        street: qStreet,
        stack: qStack,
        position: qPosition,
      });
    } else {
      setHydratedQueryContext(null);
    }

    if (qArt || qHash) {
      setActiveTab('paint');
      loadMatrixByQuery({ artifactId: qArt, scenarioHash: qHash });
    } else if (['nodelock', 'aggregate', 'paint', 'runouts'].includes(qTab)) {
      setActiveTab(qTab);
    } else if (qBoard || qQuery) {
      setActiveTab('runouts');
    }
  }, [
    router.isReady,
    router.query.artifactId,
    router.query.scenarioHash,
    router.query.tab,
    router.query.board,
    router.query.q,
    router.query.street,
    router.query.stack,
    router.query.position,
    loadMatrixByQuery,
  ]);

  useEffect(() => {
    if (!router.isReady) return undefined;
    const controller = new AbortController();
    const hasDeepLink = (
      (typeof router.query.artifactId === 'string' && router.query.artifactId.trim().length > 0)
      || (typeof router.query.scenarioHash === 'string' && router.query.scenarioHash.trim().length > 0)
    );
    authedFetch('/api/training/nodelock-diff', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setNodelockData(json);
          if (json.profiles?.[0]) setSelectedProfileId(json.profiles[0].profileId);
          const firstArt = json.profiles?.[0]?.samples?.[0]?.eqArtifactId || json.profiles?.[0]?.samples?.[0]?.artifactId;
          if (!hasDeepLink && firstArt) {
            loadMatrixByArtifactId(firstArt);
          }
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [router.isReady, loadMatrixByArtifactId, router.query.artifactId, router.query.scenarioHash]);

  useEffect(() => {
    if (runoutFlop && runoutData?.flop === runoutFlop) return undefined;
    const controller = new AbortController();
    const q = runoutFlop ? `&flop=${encodeURIComponent(runoutFlop)}` : '';
    authedFetch(`/api/training/node-chain?mode=runouts${q}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setRunoutData(json);
          if (!runoutFlop && json.flop) setRunoutFlop(json.flop);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [runoutFlop, runoutData?.flop]);

  const handleFlipSeat = async () => {
    const currentId = paintMatrix?.artifactId;
    if (!currentId) return;
    setFlipBusy(true);
    setFlipNotice('');
    try {
      const res = await authedFetch(`/api/training/node-chain?mode=flip&artifactId=${encodeURIComponent(currentId)}`);
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.target?.artifactId) {
        loadMatrixByArtifactId(json.target.artifactId);
      } else {
        setFlipNotice('No Opposing-Seat Mirror Node Exists For This Tree.');
      }
    } catch {
      setFlipNotice('Unable To Load Opposing-Seat Mirror Right Now.');
    }
    setFlipBusy(false);
  };

  useEffect(() => {
    const controller = new AbortController();
    setTextureError('');
    authedFetch(`/api/training/texture-aggregate?gameType=${encodeURIComponent(textureGameType)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setTextureData(json);
        } else {
          setTextureData(null);
          setTextureError('Unable To Load Texture Aggregate For This Family.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setTextureData(null);
          setTextureError('Unable To Reach The Texture Aggregate Service.');
        }
      });
    return () => controller.abort();
  }, [textureGameType]);

  const activeProfile = useMemo(() => {
    if (!nodelockData?.profiles?.length) return null;
    return nodelockData.profiles.find((p) => p.profileId === selectedProfileId) || nodelockData.profiles[0];
  }, [nodelockData, selectedProfileId]);

  const activeSample = useMemo(() => {
    const samples = activeProfile?.samples || [];
    if (!samples.length) return null;
    return samples.find((s) => s.artifactId === selectedSampleId)
      || samples.find((s) => Boolean(s.eqArtifactId))
      || samples[0];
  }, [activeProfile, selectedSampleId]);

  useEffect(() => {
    const endDrag = () => {
      dragBrushRef.current.active = false;
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    return () => {
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  useEffect(() => {
    if (!activeSample?.artifactId) {
      setDiffMatrices({ sampleId: '', nl: null, eq: null, loading: false });
      return undefined;
    }
    const ctrl = new AbortController();
    setDiffMatrices({ sampleId: activeSample.artifactId, nl: null, eq: null, loading: true });
    const reqs = [
      authedFetch(`/api/training/node-range-matrix?artifactId=${encodeURIComponent(activeSample.artifactId)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      activeSample.eqArtifactId
        ? authedFetch(`/api/training/node-range-matrix?artifactId=${encodeURIComponent(activeSample.eqArtifactId)}`, { signal: ctrl.signal })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ];
    Promise.all(reqs).then(([nlJson, eqJson]) => {
      if (ctrl.signal.aborted) return;
      setDiffMatrices({
        sampleId: activeSample.artifactId,
        nl: nlJson?.success ? nlJson.matrix : null,
        eq: eqJson?.success ? eqJson.matrix : null,
        loading: false,
      });
    });
    return () => ctrl.abort();
  }, [activeSample?.artifactId, activeSample?.eqArtifactId]);

  const nodelockDeltaGrid = useMemo(() => {
    const map = {};
    if (diffMatrices.nl?.grid && diffMatrices.eq?.grid) {
      const nlActions = diffMatrices.nl.actions || [];
      const eqActions = diffMatrices.eq.actions || [];
      for (const [cls, nlCell] of Object.entries(diffMatrices.nl.grid)) {
        const eqCell = diffMatrices.eq.grid[cls];
        if (!eqCell) continue;
        const nlAgg = computeAggFreq(nlCell, nlActions);
        const eqAgg = computeAggFreq(eqCell, eqActions);
        if (nlAgg !== null && eqAgg !== null) {
          map[cls] = {
            handClass: cls,
            nodelockAggPct: nlAgg,
            equilibriumAggPct: eqAgg,
            deltaAggPct: +(nlAgg - eqAgg).toFixed(1),
          };
        }
      }
    } else if (activeSample?.topShifts?.length) {
      for (const sh of activeSample.topShifts) {
        map[sh.handClass] = {
          handClass: sh.handClass,
          nodelockAggPct: sh.nodelockAggPct,
          equilibriumAggPct: sh.equilibriumAggPct,
          deltaAggPct: sh.deltaAggPct,
        };
      }
    }
    return map;
  }, [diffMatrices.nl, diffMatrices.eq, activeSample]);

  const filteredAvailableFlops = useMemo(() => {
    const all = runoutData?.availableFlops || [];
    const q = runoutFlopQuery.trim().toLowerCase().replace(/\s+/g, '');
    if (!q) return all;
    return all.filter((fl) => fl.toLowerCase().includes(q));
  }, [runoutData?.availableFlops, runoutFlopQuery]);

  const runoutCardLookup = useMemo(() => {
    const byCard = new Map();
    for (const c of runoutData?.cards || []) {
      const raw = String(c.card || '').trim();
      if (raw.length === 2) {
        byCard.set(`${raw[0].toUpperCase()}${raw[1].toLowerCase()}`, c);
      }
    }
    const dead = new Set();
    const fl = String(runoutData?.flop || runoutFlop || '').replace(/\s+/g, '');
    for (let idx = 0; idx + 1 < fl.length; idx += 2) {
      dead.add(`${fl[idx].toUpperCase()}${fl[idx + 1].toLowerCase()}`);
    }
    return { byCard, dead };
  }, [runoutData?.cards, runoutData?.flop, runoutFlop]);

  const activeArtifactId = paintMatrix?.artifactId
    || activeSample?.artifactId
    || activeSample?.eqArtifactId
    || '';

  useEffect(() => {
    const ctrl = new AbortController();
    authedFetch('/api/training/health', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (ctrl.signal.aborted || !json) return;
        if (json.coverageGaps && typeof json.coverageGaps === 'object') {
          setCoverageGaps(json.coverageGaps);
        } else if (Array.isArray(json.coverageRows)) {
          setCoverageGaps(computeSolverCoverageGaps(json.coverageRows));
        } else if (Array.isArray(json.slo?.gamesBelowFloor)) {
          setCoverageGaps(computeSolverCoverageGaps(
            json.slo.gamesBelowFloor.map((g) => ({
              gameType: g.gameId || 'solver',
              stackDepth: 100,
              street: 'postflop',
              count: Number(g.count || 0),
            })),
          ));
        }
      })
      .catch(() => {});

    (async () => {
      const token = await getFreshAccessToken();
      if (ctrl.signal.aborted) return;
      if (!token) {
        setSavedRangeSignedOut(true);
        return;
      }
      setSavedRangeSignedOut(false);
      authedFetch('/api/training/range-library', { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (ctrl.signal.aborted) return;
          if (json?.success) {
            const list = Array.isArray(json.ranges)
              ? json.ranges
              : Array.isArray(json.records)
                ? json.records
                : Array.isArray(json.items)
                  ? json.items
                  : [];
            setSavedRanges(list);
            const qSaved = typeof router.query.savedRange === 'string' ? router.query.savedRange.trim() : '';
            if (qSaved) {
              setSelectedSavedRangeKey(qSaved);
            } else if (list[0]) {
              setSelectedSavedRangeKey(list[0].record_key || list[0].recordKey || list[0].key || list[0].id || '');
            }
          }
        })
        .catch(() => {});
    })();
    return () => ctrl.abort();
  }, [router.query.savedRange]);

  const activeBoardCards = useMemo(() => {
    if (Array.isArray(paintMatrix?.matrix?.board) && paintMatrix.matrix.board.length >= 3) {
      return paintMatrix.matrix.board;
    }
    if (typeof activeSample?.board === 'string' && activeSample.board.trim()) {
      const compact = activeSample.board.replace(/\s+/g, '');
      const parsed = [];
      for (let i = 0; i + 1 < compact.length; i += 2) {
        parsed.push(compact.slice(i, i + 2));
      }
      if (parsed.length >= 3) return parsed;
    }
    return ['Ks', '8d', '3c'];
  }, [paintMatrix?.matrix?.board, activeSample?.board]);

  const exploitOverlayResult = useMemo(() => {
    const sourceGrid = {};
    if (paintMatrix?.matrix?.grid && Object.keys(paintMatrix.matrix.grid).length > 0) {
      const actions = paintMatrix.matrix.actions || [];
      for (const [handClass, cell] of Object.entries(paintMatrix.matrix.grid)) {
        const agg = computeAggFreq(cell, actions);
        const betPct = agg !== null ? agg : 50;
        sourceGrid[handClass] = { bet: betPct, check: Math.max(0, +(100 - betPct).toFixed(1)) };
      }
    }
    const baseGrid = Object.keys(sourceGrid).length > 0 ? sourceGrid : DEFAULT_BASELINE_GRID;
    return applyPopulationExploitOverlay(baseGrid, selectedExploitPresetId);
  }, [paintMatrix?.matrix, selectedExploitPresetId]);

  const equityCdf = useMemo(
    () => computeEquityDistributionCDF({ boardCards: activeBoardCards }),
    [activeBoardCards],
  );

  const rangeAdvantageEqr = useMemo(() => {
    const ipNut = 50 + (Number(equityCdf?.nutAdvantagePct || 0) / 2);
    const oopNut = 100 - ipNut;
    return computeRangeAdvantageAndEQR({
      oopEquityPct: equityCdf?.oopAvgEquityPct ?? 50,
      ipEquityPct: equityCdf?.ipAvgEquityPct ?? 50,
      oopNutSharePct: oopNut,
      ipNutSharePct: ipNut,
      heroPosition: paintMatrix?.matrix?.heroPosition || activeSample?.heroPosition || 'BTN',
      street: activeSample?.street || 'flop',
    });
  }, [equityCdf, paintMatrix?.matrix?.heroPosition, activeSample?.heroPosition, activeSample?.street]);

  const savedRangeComparison = useMemo(() => {
    if (!selectedSavedRangeKey || savedRanges.length === 0) return null;
    const entry = savedRanges.find((item) => (
      (item?.record_key || item?.recordKey || item?.key || item?.id) === selectedSavedRangeKey
    ));
    if (!entry) return null;
    const payload = entry?.data || entry || {};
    let customHands = [];
    if (payload.grid && typeof payload.grid === 'object' && !Array.isArray(payload.grid)) {
      customHands = Object.keys(payload.grid).filter((k) => {
        const v = payload.grid[k];
        if (typeof v === 'number') return v > 0;
        return Boolean(v && typeof v === 'object' && Object.values(v).some((n) => Number(n) > 0));
      });
    } else if (Array.isArray(payload.hands) && payload.hands.length > 0) {
      customHands = payload.hands;
    } else if (payload.weights && typeof payload.weights === 'object') {
      customHands = Object.keys(payload.weights).filter((k) => Number(payload.weights[k]) > 0);
    } else if (typeof payload.rangeString === 'string' && payload.rangeString.trim()) {
      customHands = Object.keys(parseSolverRangeString(payload.rangeString).weights);
    }
    const customSet = new Set(customHands);
    const pioSet = new Set();
    if (paintMatrix?.matrix?.grid) {
      const actions = paintMatrix.matrix.actions || [];
      for (const [cls, cell] of Object.entries(paintMatrix.matrix.grid)) {
        const agg = computeAggFreq(cell, actions);
        if (agg !== null && agg >= 35) pioSet.add(cls);
      }
    } else {
      Object.keys(DEFAULT_BASELINE_GRID).forEach((cls) => pioSet.add(cls));
    }
    const overlap = [...customSet].filter((h) => pioSet.has(h));
    const extraCustom = [...customSet].filter((h) => !pioSet.has(h));
    const missingFromCustom = [...pioSet].filter((h) => !customSet.has(h));
    const unionSize = new Set([...customSet, ...pioSet]).size;
    const overlapPct = unionSize > 0 ? Math.round((overlap.length / unionSize) * 100) : 0;
    return {
      name: payload.name || 'Saved Range',
      tag: payload.tag || 'Custom',
      customCount: customSet.size,
      pioCount: pioSet.size,
      overlapCount: overlap.length,
      overlapPct,
      extraCustom: extraCustom.slice(0, 8),
      missingFromCustom: missingFromCustom.slice(0, 8),
    };
  }, [selectedSavedRangeKey, savedRanges, paintMatrix?.matrix]);

  const activeComboPopover = useMemo(() => {
    const cls = hoveredPaintClass || hoveredDiffClass;
    if (!cls) return null;
    const breakdown = computeSuitBlockerBreakdown(cls, activeBoardCards);
    const paintCell = paintMatrix?.matrix?.grid?.[cls] || null;
    const paintActions = paintMatrix?.matrix?.actions || [];
    const deltaCell = nodelockDeltaGrid[cls] || null;
    const actionFreqs = paintCell?.frequencies
      ? Object.entries(paintCell.frequencies)
          .map(([id, pct]) => {
            const label = paintActions.find((a) => a.id === id)?.label || id;
            return { id, label, pct: +Number(pct || 0).toFixed(1) };
          })
          .sort((a, b) => b.pct - a.pct)
      : (deltaCell
        ? [
            { id: 'nl', label: 'Node-Lock Agg', pct: deltaCell.nodelockAggPct },
            { id: 'eq', label: 'Equilibrium Agg', pct: deltaCell.equilibriumAggPct },
          ]
        : []);
    return {
      handClass: cls,
      ...breakdown,
      actionFreqs,
      evBb: paintCell?.evBb ?? null,
    };
  }, [hoveredPaintClass, hoveredDiffClass, activeBoardCards, paintMatrix?.matrix, nodelockDeltaGrid]);

  const runoutFilterSummary = useMemo(() => {
    const flopCards = [];
    const fl = String(runoutData?.flop || runoutFlop || '').replace(/\s+/g, '');
    for (let i = 0; i + 1 < fl.length; i += 2) {
      flopCards.push(`${fl[i].toUpperCase()}${fl[i + 1].toLowerCase()}`);
    }
    const matchingKeys = new Set();
    let betSum = 0;
    let betCount = 0;
    for (const suit of SUITS_META) {
      for (const rank of RANKS_DESC) {
        const cardKey = `${rank}${suit.code}`;
        if (runoutCardLookup.dead.has(cardKey)) continue;
        const c = runoutCardLookup.byCard.get(cardKey);
        const apiClass = String(c?.runoutClass || '').toLowerCase();
        const inferredTags = classifyRunoutTextureForCard(cardKey, flopCards);
        const matches = runoutTextureFilter === 'all'
          || apiClass === runoutTextureFilter
          || inferredTags.has(runoutTextureFilter);
        if (matches) {
          matchingKeys.add(cardKey);
          if (c?.avgBetPct !== null && c?.avgBetPct !== undefined && Number.isFinite(Number(c.avgBetPct))) {
            betSum += Number(c.avgBetPct);
            betCount += 1;
          }
        }
      }
    }
    const avgBetPct = betCount > 0 ? Math.round(betSum / betCount) : null;
    return {
      matchingKeys,
      matchedCount: matchingKeys.size,
      avgBetPct,
      avgCheckPct: avgBetPct !== null ? Math.max(0, 100 - avgBetPct) : null,
    };
  }, [runoutData?.flop, runoutFlop, runoutCardLookup, runoutTextureFilter]);

  const parsedRangeIo = useMemo(
    () => parseSolverRangeString(rangeIoInput),
    [rangeIoInput],
  );

  const exportActiveRangeString = useCallback((fmt) => {
    const weightMap = {};
    const paintedKeys = Object.keys(paintedCells).filter((k) => paintedCells[k]);
    if (paintedKeys.length > 0) {
      for (const k of paintedKeys) weightMap[k] = 100;
    } else if (paintMatrix?.matrix?.grid) {
      const actions = paintMatrix.matrix.actions || [];
      for (const [cls, cell] of Object.entries(paintMatrix.matrix.grid)) {
        const agg = computeAggFreq(cell, actions);
        if (agg !== null && agg > 0) weightMap[cls] = agg;
      }
    } else {
      Object.assign(weightMap, parsedRangeIo.weights);
    }
    return formatSolverRangeString(weightMap, fmt);
  }, [paintedCells, paintMatrix?.matrix, parsedRangeIo.weights]);

  const handleCopyRangeIo = useCallback(async () => {
    const formatted = exportActiveRangeString(rangeIoFormat);
    setRangeIoInput(formatted);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(formatted);
        setRangeIoNotice(`Copied ${rangeIoFormat.toUpperCase()} Range String To Clipboard.`);
      } else {
        setRangeIoNotice(`Formatted ${rangeIoFormat.toUpperCase()} Range String Ready Below.`);
      }
    } catch {
      setRangeIoNotice(`Formatted ${rangeIoFormat.toUpperCase()} Range String Ready Below.`);
    }
  }, [exportActiveRangeString, rangeIoFormat]);

  const handleApplyParsedRange = useCallback(() => {
    const nextPainted = {};
    for (const [handClass, pct] of Object.entries(parsedRangeIo.weights)) {
      if (pct >= 25) nextPainted[handClass] = true;
    }
    setPaintedCells(nextPainted);
    setPaintGraded(null);
    setRangeIoNotice(`Parsed ${parsedRangeIo.totalCombos} Combos (${parsedRangeIo.pctOfAllHands}% Of All Hands) Into Paint Grid.`);
  }, [parsedRangeIo]);

  const indifferentCombos = useMemo(() => {
    if (!paintMatrix?.matrix?.grid) return [];
    const actions = paintMatrix.matrix.actions || [];
    const aggActions = actions.filter((a) => ['bet', 'raise', 'all_in'].includes(a.family));
    const targetIds = aggActions.length > 0
      ? aggActions.map((a) => a.id)
      : actions.filter((a) => a.family === 'call').map((a) => a.id);
    if (targetIds.length === 0) return [];
    return Object.entries(paintMatrix.matrix.grid)
      .map(([cls, cell]) => ({
        handClass: cls,
        freq: +targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0).toFixed(1),
        evBb: cell.evBb,
      }))
      .filter((x) => x.freq >= 35 && x.freq <= 65)
      .sort((a, b) => Math.abs(a.freq - 50) - Math.abs(b.freq - 50))
      .slice(0, 6);
  }, [paintMatrix]);

  const handleGradePaint = () => {
    if (!paintMatrix?.matrix?.grid) return;
    const grid = paintMatrix.matrix.grid;
    const actions = paintMatrix.matrix.actions || [];
    if (actions.length === 0) return;
    const aggActions = actions.filter((a) => ['bet', 'raise', 'all_in'].includes(a.family));
    const targetActions = aggActions.length > 0 ? aggActions : [actions[0]];
    const targetIds = targetActions.map((a) => a.id);
    let matched = 0;
    let total = 0;
    let tp = 0;
    let fp = 0;
    let fn = 0;
    let tn = 0;
    const cellDiffs = {};
    for (const [cls, cell] of Object.entries(grid)) {
      const totalAggFreq = +targetIds.reduce((sum, id) => sum + Number(cell.frequencies?.[id] || 0), 0).toFixed(1);
      const solverWantsAgg = totalAggFreq >= 50;
      const userPainted = Boolean(paintedCells[cls]);
      if (solverWantsAgg && userPainted) {
        matched += 1;
        tp += 1;
        cellDiffs[cls] = { status: 'tp', freq: totalAggFreq };
      } else if (!solverWantsAgg && userPainted) {
        fp += 1;
        cellDiffs[cls] = { status: 'fp', freq: totalAggFreq };
      } else if (solverWantsAgg && !userPainted) {
        fn += 1;
        cellDiffs[cls] = { status: 'fn', freq: totalAggFreq };
      } else {
        matched += 1;
        tn += 1;
        cellDiffs[cls] = { status: 'tn', freq: totalAggFreq };
      }
      total += 1;
    }
    setPaintGraded({
      accuracyPct: total > 0 ? +((matched / total) * 100).toFixed(1) : 0,
      matched,
      total,
      tp,
      fp,
      fn,
      tn,
      cellDiffs,
      targetAction: aggActions.length > 1 ? 'Bet / Raise (All Sizes)' : (targetActions[0]?.label || 'Bet'),
    });
  };

  return (
    <>
      <SEOHead
        title="Pro Spot & Range Lab"
        description="Explore Side-By-Side Node-Lock Exploit Diffs, Audited Board-Texture Aggregates, And Interactive Paint-The-Range Drills Backed By PioSOLVER 3.8.0."
        canonical="/hub/training/spot-lab"
        ogImage={SPOT_LAB_SEO_META.ogImage}
        jsonLd={SPOT_LAB_SEO_META.jsonLd}
      />
      <div className={at.shell}>
        <TrainingPageHead
          slug="training-spot-trainer"
          title="Pro Spot & Range Lab"
          note="PioSOLVER 3.8.0 Node-Lock Diffs, Texture Aggregates, And Range Painting"
        />
        <div className={at.page} data-spot-lab="true">
          {hydratedQueryContext && (
            <div
              data-spot-lab-query-context="true"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                padding: '8px 12px',
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.08)',
                border: '1px solid rgba(0, 212, 255, 0.3)',
                fontSize: 12,
                color: '#E4E6EB',
              }}
            >
              <span>
                <strong style={{ color: '#00D4FF' }}>Loaded Spot Filter: </strong>
                {[
                  hydratedQueryContext.position ? `Position ${hydratedQueryContext.position}` : '',
                  hydratedQueryContext.street ? `Street ${hydratedQueryContext.street.toUpperCase()}` : '',
                  hydratedQueryContext.stack ? `Stack ${hydratedQueryContext.stack}BB` : '',
                  hydratedQueryContext.board ? `Board ${hydratedQueryContext.board}` : '',
                  !hydratedQueryContext.board && hydratedQueryContext.q ? hydratedQueryContext.q : '',
                ].filter(Boolean).join(' · ')}
              </span>
              <button
                type="button"
                className="sd-button"
                onClick={() => {
                  setHydratedQueryContext(null);
                  setRunoutFlopQuery('');
                }}
                style={{ fontSize: 12, padding: '4px 10px' }}
              >
                Clear Filter
              </button>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className={at.segmented} role="tablist" aria-label="Spot Lab Modes">
              {[
                { id: 'nodelock', label: 'Node-Lock Exploit Diff' },
                { id: 'aggregate', label: 'Texture & Runout Aggregate' },
                { id: 'paint', label: 'Paint The Range Drill' },
                { id: 'runouts', label: '52-Card Runout Shift Matrix' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  className="sd-button"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="sd-button sd-primary"
                data-spot-lab-play-pio="true"
                onClick={() => setMultiStreetSimOpen(true)}
              >
                Play Full Hand Vs. Pio
              </button>
              {activeArtifactId && (
                <Link
                  href={`/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(activeArtifactId)}`}
                  className="sd-button"
                  data-drill-spot-in-arena="true"
                  style={{ textDecoration: 'none' }}
                >
                  Drill This Exact Spot In Arena →
                </Link>
              )}
              <Link
                href={`/hub/training/jarvis?context=spot&source=spot-lab&position=${encodeURIComponent(hydratedQueryContext?.position || 'BTN')}&street=${encodeURIComponent(hydratedQueryContext?.street || 'flop')}${hydratedQueryContext?.board ? `&board=${encodeURIComponent(hydratedQueryContext.board)}` : ''}`}
                className="sd-button"
                data-spot-lab-ask-jarvis="true"
                style={{ textDecoration: 'none' }}
              >
                Ask Jarvis About Spot
              </Link>
            </div>
          </div>

          {/* Range Advantage / Nut Advantage / EQR Strip */}
          <section
            className={`sd-panel ${at.panel}`}
            data-spot-lab-eqr-strip="true"
            aria-label="Range Advantage Nut Advantage And Equity Realization"
          >
            <div className={`${at.metrics} ${at.metrics3}`}>
              <div className={`sd-metric ${at.metric}`}>
                <span className={at.metricLabel}>Range Advantage</span>
                <strong className={at.metricValue} data-tone="ice">
                  {rangeAdvantageEqr.rangeAdvantageLeader} (+{rangeAdvantageEqr.rangeAdvantageDeltaPct}%)
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`}>
                <span className={at.metricLabel}>Nut Advantage</span>
                <strong className={at.metricValue} data-tone="up">
                  {rangeAdvantageEqr.nutAdvantageLeader} (+{rangeAdvantageEqr.nutAdvantageDeltaPct}%)
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`}>
                <span className={at.metricLabel}>Hero Equity Realization (EQR)</span>
                <strong className={at.metricValue} data-tone="ice">
                  {rangeAdvantageEqr.heroEqrPct}%
                </strong>
              </div>
            </div>
            <p className={at.small} style={{ margin: '6px 0 0', color: '#E4E6EB' }}>
              {rangeAdvantageEqr.summary}
            </p>
          </section>

          {/* 13x13 Suit-Combo Hover Popover Detail Card + Wave X Hand-Class Search */}
          <section
            className={`sd-panel ${at.panel}`}
            data-spot-lab-combo-popover="true"
            aria-live="polite"
            style={{ padding: '10px 14px', display: 'grid', gap: 8 }}
          >
            <div
              data-spot-lab-hand-search="true"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const raw = String(handSearchInput || '').trim().toUpperCase();
                  const norm = raw.length === 3 ? `${raw.slice(0, 2)}${raw[2].toLowerCase()}` : raw;
                  if (/^(?:[AKQJT98765432]{2}|[AKQJT98765432]{2}[so])$/.test(norm)) {
                    setHoveredDiffClass(norm);
                    setHoveredPaintClass(norm);
                  }
                }}
                style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}
              >
                <input
                  type="text"
                  value={handSearchInput}
                  onChange={(e) => setHandSearchInput(e.target.value.slice(0, 4))}
                  placeholder="Jump To Hand (AKs, QQ, 76s)"
                  aria-label="Jump To Hand Class"
                  style={{
                    minHeight: 32,
                    width: 190,
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    background: 'rgba(6, 18, 32, 0.85)',
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                />
                <button type="submit" className="sd-button" style={{ fontSize: 12, padding: '4px 10px' }}>
                  Inspect
                </button>
              </form>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                {['AA', 'AKs', 'QQ', 'JTs', '76s', 'A5s'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="sd-button"
                    onClick={() => {
                      setHandSearchInput(preset);
                      setHoveredDiffClass(preset);
                      setHoveredPaintClass(preset);
                    }}
                    style={{ fontSize: 12, padding: '3px 8px' }}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            {activeComboPopover ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'grid', gap: 2 }}>
                  <strong style={{ fontSize: 14, color: '#00D4FF' }}>
                    {activeComboPopover.handClass} · {activeComboPopover.totalCombos} Total Combos ({activeComboPopover.liveCombos} Live / {activeComboPopover.blockedCombos} Board-Blocked)
                  </strong>
                  <span className={at.small}>
                    {activeComboPopover.blockers.length > 0
                      ? `Board Card Removal: ${activeComboPopover.blockers.join(', ')}`
                      : `Zero Board Removal On [${activeBoardCards.join(' ')}]`}
                    {activeComboPopover.evBb !== null ? ` · Solver EV ${activeComboPopover.evBb >= 0 ? `+${activeComboPopover.evBb}` : activeComboPopover.evBb} BB` : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {activeComboPopover.actionFreqs.length > 0 ? activeComboPopover.actionFreqs.slice(0, 4).map((af) => (
                    <span
                      key={af.id}
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: '4px 8px',
                        borderRadius: 6,
                        background: 'rgba(15, 23, 42, 0.84)',
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        color: '#E4E6EB',
                      }}
                    >
                      {af.label}: {af.pct}%
                    </span>
                  )) : (
                    <span className={at.small}>No Active Action Breakdown For This Cell.</span>
                  )}
                </div>
              </div>
            ) : (
              <p className={at.small} style={{ margin: 0 }}>
                Hover Or Focus Any 13x13 Matrix Cell Below To Inspect Suit Combos (6/4/12), Board Blockers, And Primary Action Frequencies.
              </p>
            )}
          </section>

          {/* Compare Saved Custom Range Vs. PioSOLVER GTO */}
          <section
            className={`sd-panel ${at.panel}`}
            data-spot-lab-saved-range-compare="true"
            aria-labelledby="saved-range-compare-heading"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h2 id="saved-range-compare-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  Compare Saved Custom Range Vs. PioSOLVER GTO
                </h2>
                <p className={at.small} style={{ margin: 0 }}>
                  Select Any Saved Range From Your Range Builder Library To Measure Exact Overlap And Delta Against The Active PioSOLVER Node.
                </p>
              </div>
              <Link href="/hub/training/range-builder" className="sd-button" style={{ textDecoration: 'none', fontSize: 12 }}>
                Open Range Builder →
              </Link>
            </div>
            {savedRangeSignedOut ? (
              <p className={at.small} style={{ marginTop: 8 }}>
                Sign In To Load Your Saved Personal Ranges And Compare Them Side-By-Side Against PioSOLVER GTO.
              </p>
            ) : savedRanges.length === 0 ? (
              <p className={at.small} style={{ marginTop: 8 }}>
                No Saved Custom Ranges Found Yet. Save A Named Range In Range Builder To Compare It Here.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                <select
                  value={selectedSavedRangeKey}
                  onChange={(e) => setSelectedSavedRangeKey(e.target.value)}
                  aria-label="Select Saved Custom Range"
                  style={{
                    maxWidth: 340,
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    background: '#0f172a',
                    color: '#E4E6EB',
                    fontSize: 13,
                  }}
                >
                  {savedRanges.map((entry, idx) => {
                    const key = entry?.record_key || entry?.recordKey || entry?.key || entry?.id || `sr-${idx}`;
                    const payload = entry?.data || entry || {};
                    return (
                      <option key={key} value={key}>
                        {payload.name || 'Saved Range'} ({payload.tag || 'Custom'})
                      </option>
                    );
                  })}
                </select>
                {savedRangeComparison && (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <div className={`${at.metrics} ${at.metrics3}`}>
                      <div className={`sd-metric ${at.metric}`}>
                        <span className={at.metricLabel}>GTO Overlap</span>
                        <strong className={at.metricValue} data-tone="up">
                          {savedRangeComparison.overlapPct}% ({savedRangeComparison.overlapCount})
                        </strong>
                      </div>
                      <div className={`sd-metric ${at.metric}`}>
                        <span className={at.metricLabel}>Custom Range Classes</span>
                        <strong className={at.metricValue} data-tone="ice">
                          {savedRangeComparison.customCount}
                        </strong>
                      </div>
                      <div className={`sd-metric ${at.metric}`}>
                        <span className={at.metricLabel}>PioSOLVER Active Classes</span>
                        <strong className={at.metricValue}>
                          {savedRangeComparison.pioCount}
                        </strong>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
                      <span>
                        <strong style={{ color: '#EF4444' }}>Over-Included Vs GTO:</strong>{' '}
                        {savedRangeComparison.extraCustom.length > 0 ? savedRangeComparison.extraCustom.join(', ') : 'None'}
                      </span>
                      <span>
                        <strong style={{ color: '#38BDF8' }}>Missing From Custom:</strong>{' '}
                        {savedRangeComparison.missingFromCustom.length > 0 ? savedRangeComparison.missingFromCustom.join(', ') : 'None'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 4 Population Exploit / Nodelock Presets */}
          <section className={`sd-panel ${at.panel}`} data-population-exploit-presets="true" aria-labelledby="population-exploit-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h2 id="population-exploit-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  Population Exploit Nodelock Presets
                </h2>
                <p className={at.small} style={{ margin: 0 }}>
                  Select A Player Pool Tendency To Measure Counter-Strategy EV Gain Versus GTO Baseline.
                </p>
              </div>
              <Link
                href={`/hub/training/arena/adv-003?preset=${encodeURIComponent(selectedExploitPresetId)}`}
                className="sd-button sd-primary"
                data-drill-exploit-preset="true"
                style={{ textDecoration: 'none' }}
              >
                Drill This Exploit →
              </Link>
            </div>
            <div className={at.segmented} role="group" aria-label="Population Exploit Presets">
              {POPULATION_NODELOCK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="sd-button"
                  aria-pressed={selectedExploitPresetId === preset.id}
                  onClick={() => setSelectedExploitPresetId(preset.id)}
                >
                  {preset.name}
                </button>
              ))}
            </div>
            {exploitOverlayResult?.preset && (
              <div style={{ display: 'grid', gap: 10 }}>
                <div className={`${at.metrics} ${at.metrics3}`}>
                  <div className={`sd-metric ${at.metric}`}>
                    <span className={at.metricLabel}>EV Gain Vs. GTO</span>
                    <strong className={at.metricValue} data-tone="up">
                      +{exploitOverlayResult.estimatedEvGainBb100.toFixed(1)} BB/100
                    </strong>
                  </div>
                  <div className={`sd-metric ${at.metric}`}>
                    <span className={at.metricLabel}>Avg Strategy Shift</span>
                    <strong className={at.metricValue} data-tone="ice">
                      {exploitOverlayResult.avgShiftPct}%
                    </strong>
                  </div>
                  <div className={`sd-metric ${at.metric}`}>
                    <span className={at.metricLabel}>Pool Profile</span>
                    <strong className={at.metricValue}>
                      {exploitOverlayResult.preset.shortLabel}
                    </strong>
                  </div>
                </div>
                <p className={at.small} style={{ margin: 0 }}>{exploitOverlayResult.preset.summary}</p>
                <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
                  {exploitOverlayResult.keyAdjustments.map((adj) => (
                    <li key={adj}>{adj}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* OOP Vs. IP Range/Nut Advantage & Equity-CDF Curve */}
          <section className={`sd-panel ${at.panel}`} data-spot-lab-equity-cdf="true" aria-labelledby="equity-cdf-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h2 id="equity-cdf-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  OOP Vs. IP Range Advantage &amp; Equity-CDF Curve
                </h2>
                <p className={at.small} style={{ margin: 0 }}>
                  Active Board [{activeBoardCards.join(' ')}] · Polarization Index {equityCdf.polarizationIndex}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 12, fontSize: 12, fontWeight: 700 }}>
                <span style={{ color: '#38bdf8' }}>■ IP Curve ({equityCdf.ipAvgEquityPct}%)</span>
                <span style={{ color: '#f4f8ff' }}>■ OOP Curve ({equityCdf.oopAvgEquityPct}%)</span>
              </div>
            </div>
            <div className={`${at.metrics} ${at.metrics3}`}>
              <div className={`sd-metric ${at.metric}`}>
                <span className={at.metricLabel}>Range Advantage</span>
                <strong className={at.metricValue} data-tone="ice">
                  {equityCdf.rangeAdvantageLeader} ({equityCdf.rangeAdvantagePct >= 0 ? `+${equityCdf.rangeAdvantagePct}` : equityCdf.rangeAdvantagePct}%)
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`}>
                <span className={at.metricLabel}>Nut Advantage (85%+ Eq)</span>
                <strong className={at.metricValue} data-tone="up">
                  {equityCdf.nutAdvantageLeader} ({equityCdf.nutAdvantagePct >= 0 ? `+${equityCdf.nutAdvantagePct}` : equityCdf.nutAdvantagePct}%)
                </strong>
              </div>
              <div className={`sd-metric ${at.metric}`}>
                <span className={at.metricLabel}>OOP / IP Combos</span>
                <strong className={at.metricValue}>
                  {Math.round(equityCdf.oopTotalCombos)} / {Math.round(equityCdf.ipTotalCombos)}
                </strong>
              </div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: 'rgba(15, 23, 42, 0.78)', border: '1px solid rgba(56, 189, 248, 0.24)' }}>
              {(() => {
                const w = 440;
                const h = 190;
                const padL = 42;
                const padR = 16;
                const padT = 16;
                const padB = 34;
                const plotW = w - padL - padR;
                const plotH = h - padT - padB;
                const xFor = (pct) => +(padL + (pct / 100) * plotW).toFixed(1);
                const yFor = (pct) => +(padT + plotH - (pct / 100) * plotH).toFixed(1);
                const ipPts = [`${xFor(0)},${yFor(0)}`, ...equityCdf.buckets.map((b) => `${xFor(b.equityThreshold)},${yFor(b.ipCumulativePct)}`)].join(' ');
                const oopPts = [`${xFor(0)},${yFor(0)}`, ...equityCdf.buckets.map((b) => `${xFor(b.equityThreshold)},${yFor(b.oopCumulativePct)}`)].join(' ');
                return (
                  <svg
                    viewBox={`0 0 ${w} ${h}`}
                    width="100%"
                    style={{ maxWidth: 640, height: 'auto', display: 'block' }}
                    role="img"
                    aria-label={`OOP Vs IP Equity Distribution CDF Curve On Board ${activeBoardCards.join(' ')}`}
                  >
                    {[0, 25, 50, 75, 100].map((tick) => (
                      <g key={tick}>
                        <line x1={padL} y1={yFor(tick)} x2={w - padR} y2={yFor(tick)} stroke="rgba(148, 163, 184, 0.2)" strokeWidth="1" />
                        <text x={padL - 6} y={yFor(tick) + 4} textAnchor="end" fill="#94a3b8" fontSize="12">{tick}%</text>
                      </g>
                    ))}
                    {[0, 20, 40, 60, 80, 100].map((tick) => (
                      <text key={tick} x={xFor(tick)} y={h - 10} textAnchor="middle" fill="#94a3b8" fontSize="12">{tick}%</text>
                    ))}
                    <polyline fill="none" stroke="#f4f8ff" strokeWidth="2.5" points={oopPts} />
                    <polyline fill="none" stroke="#38bdf8" strokeWidth="2.5" points={ipPts} />
                  </svg>
                );
              })()}
            </div>
          </section>

          {/* PioSOLVER / Flopzilla / Equilab Range String Import & Export */}
          <section className={`sd-panel ${at.panel}`} data-spot-lab-range-io="true" aria-labelledby="spot-lab-range-io-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h2 id="spot-lab-range-io-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  PioSOLVER / Flopzilla / Equilab Range String Import &amp; Export
                </h2>
                <p className={at.small} style={{ margin: 0 }}>
                  Parsed {parsedRangeIo.totalCombos} Combos ({parsedRangeIo.pctOfAllHands}% Of All Hands) · {parsedRangeIo.parsedTokens} Valid Tokens
                </p>
              </div>
              <div className={at.segmented} role="group" aria-label="Range Export Format">
                {[
                  { id: 'pio', label: 'PioSOLVER' },
                  { id: 'flopzilla', label: 'Flopzilla' },
                  { id: 'equilab', label: 'Equilab' },
                ].map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    className="sd-button"
                    aria-pressed={rangeIoFormat === fmt.id}
                    onClick={() => {
                      setRangeIoFormat(fmt.id);
                      setRangeIoInput(exportActiveRangeString(fmt.id));
                    }}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>
            <textarea
              value={rangeIoInput}
              onChange={(e) => {
                setRangeIoInput(e.target.value);
                setRangeIoNotice('');
              }}
              rows={2}
              aria-label="Solver Range String Input"
              placeholder="Paste PioSOLVER (AA:1.00,KK:0.75) Or Flopzilla/Equilab (QQ+, AKs, AQs-ATs) Range String..."
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 6,
                border: '1px solid rgba(56, 189, 248, 0.3)',
                background: '#0f172a',
                color: '#e2e8f0',
                fontSize: 13,
                resize: 'vertical',
              }}
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="sd-button sd-primary" onClick={handleApplyParsedRange}>
                Parse Into Paint Grid
              </button>
              <button type="button" className="sd-button" onClick={handleCopyRangeIo}>
                Copy Range String
              </button>
              {rangeIoNotice && <span role="status" className={at.small} style={{ color: '#f4f8ff' }}>{rangeIoNotice}</span>}
              {parsedRangeIo.invalidTokens.length > 0 && (
                <span className={at.small} style={{ color: '#f87171' }}>
                  Skipped Tokens: {parsedRangeIo.invalidTokens.slice(0, 5).join(', ')}
                </span>
              )}
            </div>
          </section>

          {activeTab === 'nodelock' && (
            <section className={`sd-panel ${at.panel}`} data-nodelock-diff-viewer="true">
              <h2 className={at.sectionTitle}>Equilibrium Vs Node-Locked Live &amp; Online Exploits</h2>
              <p className={at.small}>
                Select A Villain Archetype To Inspect Measured PioSOLVER 3.8.0 Strategy Shifts Against Zero-Rake Equilibrium On Identical Flops.
              </p>
              <div className={at.segmented} role="group" aria-label="Villain Archetype">
                {(nodelockData?.profiles || []).map((p) => (
                  <button
                    key={p.profileId}
                    type="button"
                    className="sd-button"
                    aria-pressed={activeProfile?.profileId === p.profileId}
                    onClick={() => {
                      setSelectedProfileId(p.profileId);
                      setSelectedSampleId('');
                      setHoveredDiffClass(null);
                    }}
                  >
                    {p.profileId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} ({p.nodesAnalyzed})
                  </button>
                ))}
              </div>
              {activeProfile && (
                <div style={{ display: 'grid', gap: 12 }}>
                  <p className={at.copy}>{activeProfile.summary}</p>
                  <div className={`${at.metrics} ${at.metrics3}`}>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Exploit Bet Freq</span>
                      <strong className={at.metricValue} data-tone="ice">{activeProfile.nodelock.betPct}%</strong>
                    </div>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Equilibrium Bet Freq</span>
                      <strong className={at.metricValue}>{activeProfile.equilibrium ? `${activeProfile.equilibrium.betPct}%` : 'N/A'}</strong>
                    </div>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Delta Vs Equilibrium</span>
                      <strong className={at.metricValue} data-tone="up">
                        {activeProfile.deltaBetPct !== null ? `${activeProfile.deltaBetPct >= 0 ? `+${activeProfile.deltaBetPct}` : activeProfile.deltaBetPct}%` : 'N/A'}
                      </strong>
                    </div>
                  </div>

                  {activeSample && (
                    <div
                      data-nodelock-delta-matrix="true"
                      style={{
                        display: 'grid',
                        gap: 8,
                        padding: 12,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        borderRadius: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong className={at.subTitle}>
                          13x13 Equilibrium Vs Node-Lock Aggression Delta: {activeSample.board} ({activeSample.heroPosition})
                        </strong>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          <span className={at.small} style={{ color: '#f4f8ff' }}>White Rim = More Bet (+)</span>
                          <span className={at.small} style={{ color: '#f87171' }}>Red = Less Bet (-)</span>
                          <button
                            type="button"
                            className="sd-button"
                            onClick={() => {
                              loadMatrixByArtifactId(activeSample.artifactId);
                              setActiveTab('paint');
                            }}
                          >
                            Paint This Node
                          </button>
                        </div>
                      </div>
                      {hoveredDiffClass && nodelockDeltaGrid[hoveredDiffClass] && (
                        <div className={at.small} style={{ color: '#e2e8f0' }}>
                          <strong>{hoveredDiffClass}</strong>: Node-Lock {nodelockDeltaGrid[hoveredDiffClass].nodelockAggPct}% Vs Equilibrium {nodelockDeltaGrid[hoveredDiffClass].equilibriumAggPct}% (Delta {nodelockDeltaGrid[hoveredDiffClass].deltaAggPct >= 0 ? `+${nodelockDeltaGrid[hoveredDiffClass].deltaAggPct}` : nodelockDeltaGrid[hoveredDiffClass].deltaAggPct}%)
                        </div>
                      )}
                      {diffMatrices.loading && (
                        <span className={at.small}>Computing Full 13x13 Solver Delta...</span>
                      )}
                      <div style={{ overflowX: 'auto' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(13, minmax(26px, 1fr))', gap: 2, minWidth: 340 }}>
                          {RANKS_DESC.flatMap((r1, i) => RANKS_DESC.map((r2, j) => {
                            const cls = i === j ? `${r1}${r2}` : i < j ? `${r1}${r2}s` : `${r2}${r1}o`;
                            const d = nodelockDeltaGrid[cls];
                            const delta = d?.deltaAggPct ?? 0;
                            const mag = Math.min(0.82, Math.max(0.18, Math.abs(delta) / 60));
                            const bg = !d
                              ? 'rgba(15, 23, 42, 0.35)'
                              : delta >= 8
                                ? `rgba(3, 105, 161, ${mag.toFixed(2)})`
                                : delta <= -8
                                  ? `rgba(239, 68, 68, ${mag.toFixed(2)})`
                                  : 'rgba(30, 41, 59, 0.78)';
                            const border = !d
                              ? '1px solid rgba(148, 163, 184, 0.12)'
                              : delta >= 8
                                ? '1px solid #f4f8ff'
                                : delta <= -8
                                  ? '1px solid #ef4444'
                                  : '1px solid rgba(148, 163, 184, 0.25)';
                            return (
                              <button
                                key={cls}
                                type="button"
                                onMouseEnter={() => setHoveredDiffClass(cls)}
                                onFocus={() => setHoveredDiffClass(cls)}
                                onClick={() => setHoveredDiffClass(cls)}
                                title={d ? `${cls}: Exploit ${d.nodelockAggPct}% vs Eq ${d.equilibriumAggPct}% (${delta >= 0 ? `+${delta}` : delta}%)` : `${cls}: Not In Paired Range`}
                                style={{
                                  padding: '3px 0',
                                  borderRadius: 3,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  border,
                                  background: bg,
                                  color: d ? '#f8fafc' : '#64748b',
                                  cursor: d ? 'pointer' : 'default',
                                  lineHeight: 1.15,
                                }}
                              >
                                <div>{cls}</div>
                                <div style={{ fontSize: 12, opacity: 0.9 }}>
                                  {d ? (delta >= 0 ? `+${Math.round(delta)}` : `${Math.round(delta)}`) : ''}
                                </div>
                              </button>
                            );
                          }))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeProfile.samples?.map((sample) => {
                    const isSelectedSample = activeSample?.artifactId === sample.artifactId;
                    return (
                      <div
                        key={sample.artifactId}
                        className={at.listRow}
                        style={{
                          display: 'grid',
                          gap: 6,
                          borderColor: isSelectedSample ? '#38bdf8' : undefined,
                        }}
                      >
                        <div className={at.barHead} style={{ margin: 0, flexWrap: 'wrap', gap: 8 }}>
                          <strong>Board {sample.board} ({sample.heroPosition} {sample.street.toUpperCase()})</strong>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className={at.ice}>Exploit Bet {sample.nodelock.betPct}% · Check {sample.nodelock.checkPct}%</span>
                            <button
                              type="button"
                              className="sd-button"
                              aria-pressed={isSelectedSample}
                              onClick={() => {
                                setSelectedSampleId(sample.artifactId);
                                setHoveredDiffClass(null);
                              }}
                            >
                              {isSelectedSample ? 'Viewing 13x13 Diff' : 'Compare 13x13'}
                            </button>
                          </div>
                        </div>
                        {sample.topShifts?.length > 0 && (
                          <span className={at.small}>
                            Largest Hand Shifts: {sample.topShifts.slice(0, 5).map((sh) => `${sh.handClass} (${sh.deltaAggPct >= 0 ? `+${sh.deltaAggPct}` : sh.deltaAggPct}%)`).join(' · ')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'aggregate' && (
            <section className={`sd-panel ${at.panel}`} data-texture-aggregate-viewer="true">
              <h2 className={at.sectionTitle}>Audited Board-Texture &amp; Runout Aggregate Frequencies</h2>
              <div className={at.segmented} role="group" aria-label="Solver Family">
                {TEXTURE_FAMILIES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="sd-button"
                    aria-pressed={textureGameType === f.id}
                    onClick={() => setTextureGameType(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              {textureError && <p className={at.small}>{textureError}</p>}
              {textureData && (
                <div style={{ display: 'grid', gap: 12 }}>
                  <p className={at.small}>
                    Aggregated Across {textureData.analyzedNodes} Validated PioSOLVER 3.8.0 Nodes ({textureData.gameType}).
                  </p>
                  <div className={at.list}>
                    {(textureData.textures || []).map((t) => (
                      <div key={t.key} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                        <div className={at.barHead} style={{ margin: 0 }}>
                          <strong>{t.key} Flops ({t.spots} Nodes)</strong>
                          <span className={at.ice}>Bet {t.betPct}% · Check {t.checkPct}% · Raise {t.raisePct}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {(textureData.runoutShifts || []).length > 0 && (
                    <div className={at.list}>
                      <h3 className={at.subTitle}>Turn &amp; River Runout Shift Impact</h3>
                      {textureData.runoutShifts.map((r) => (
                        <div key={r.key} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                          <div className={at.barHead} style={{ margin: 0 }}>
                            <strong>{r.key} Runouts ({r.spots} Nodes)</strong>
                            <span className={at.ice}>Bet {r.betPct}% · Check {r.checkPct}% · Fold {r.foldPct}%</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {activeTab === 'paint' && (
            <section className={`sd-panel ${at.panel}`} data-paint-range-drill="true">
              <h2 className={at.sectionTitle}>Paint The Range &amp; Indifferent Combos Drill</h2>
              {matrixError && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                    background: 'rgba(239, 68, 68, 0.12)',
                    marginBottom: 8,
                  }}
                >
                  <span style={{ fontSize: 12, color: '#fecaca' }}>{matrixError}</span>
                  <button
                    type="button"
                    data-spot-lab-retry="true"
                    className="sd-button"
                    onClick={handleRetryMatrix}
                  >
                    Retry Matrix
                  </button>
                </div>
              )}
              {flipNotice && <p className={at.small}>{flipNotice}</p>}
              {matrixLoading && !paintMatrix && <p className={at.small}>Loading Validated PioSOLVER 3.8.0 Matrix...</p>}
              <p className={at.small}>
                {paintMatrix?.matrix
                  ? `Board [${paintMatrix.matrix.board.join(' ')}] (${paintMatrix.matrix.heroPosition} Vs ${paintMatrix.matrix.villainPosition}, Pot ${paintMatrix.matrix.potBb}BB). Click Or Drag Across Hand Classes You Believe Belong In The Primary Aggressive Range, Then Grade Against PioSOLVER 3.8.0.`
                  : 'Loading Validated PioSOLVER 3.8.0 Matrix...'}
              </p>
              {paintMatrix?.matrix?.grid && (
                <>
                  <div
                    data-paint-range-grid="true"
                    onPointerUp={() => { dragBrushRef.current.active = false; }}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(13, minmax(0, 1fr))',
                      gap: 2,
                      userSelect: 'none',
                      touchAction: 'none',
                    }}
                  >
                    {RANKS_DESC.flatMap((r1, i) => RANKS_DESC.map((r2, j) => {
                      const cls = i === j ? `${r1}${r2}` : i < j ? `${r1}${r2}s` : `${r2}${r1}o`;
                      const inRange = Boolean(paintMatrix.matrix.grid[cls]);
                      const painted = Boolean(paintedCells[cls]);
                      const diff = paintGraded?.cellDiffs?.[cls] || null;
                      let cellBorder = painted ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)';
                      let cellBg = painted ? 'rgba(14, 165, 233, 0.72)' : inRange ? 'rgba(15, 23, 42, 0.8)' : 'rgba(15, 23, 42, 0.25)';
                      let badgeText = '';
                      let badgeColor = '#e2e8f0';
                      if (diff) {
                        if (diff.status === 'tp') {
                          cellBorder = '2px solid #f4f8ff';
                          cellBg = 'rgba(244, 248, 255, 0.36)';
                          badgeText = 'TP';
                          badgeColor = '#f4f8ff';
                        } else if (diff.status === 'fp') {
                          cellBorder = '2px solid #ef4444';
                          cellBg = 'rgba(239, 68, 68, 0.44)';
                          badgeText = 'FP';
                          badgeColor = '#f87171';
                        } else if (diff.status === 'fn') {
                          cellBorder = '2px dashed #38bdf8';
                          cellBg = 'rgba(56, 189, 248, 0.16)';
                          badgeText = 'FN';
                          badgeColor = '#38bdf8';
                        } else {
                          cellBorder = '1px solid rgba(148, 163, 184, 0.18)';
                          cellBg = 'rgba(15, 23, 42, 0.75)';
                        }
                      }
                      return (
                        <button
                          key={cls}
                          type="button"
                          disabled={!inRange}
                          aria-pressed={painted}
                          data-cell-diff={diff?.status || 'ungraded'}
                          title={diff ? `${cls}: Solver ${diff.freq}% (${diff.status.toUpperCase()})` : cls}
                          onPointerDown={(e) => {
                            if (!inRange) return;
                            e.preventDefault();
                            const nextVal = !painted;
                            dragBrushRef.current = { active: true, paintValue: nextVal, pointerHandled: true };
                            setPaintGraded(null);
                            setPaintedCells((prev) => ({ ...prev, [cls]: nextVal }));
                          }}
                          onPointerEnter={() => {
                            setHoveredPaintClass(cls);
                            if (!inRange || !dragBrushRef.current.active) return;
                            const nextVal = dragBrushRef.current.paintValue;
                            setPaintGraded(null);
                            setPaintedCells((prev) => (prev[cls] === nextVal ? prev : { ...prev, [cls]: nextVal }));
                          }}
                          onFocus={() => setHoveredPaintClass(cls)}
                          onPointerUp={() => {
                            dragBrushRef.current.active = false;
                          }}
                          onClick={() => {
                            if (!inRange) return;
                            if (dragBrushRef.current.pointerHandled) {
                              dragBrushRef.current.pointerHandled = false;
                              return;
                            }
                            setPaintGraded(null);
                            setPaintedCells((prev) => ({ ...prev, [cls]: !prev[cls] }));
                          }}
                          style={{
                            padding: '5px 0',
                            borderRadius: 3,
                            fontSize: 12,
                            fontWeight: 700,
                            border: cellBorder,
                            background: cellBg,
                            color: inRange ? '#f8fafc' : '#475569',
                            cursor: inRange ? 'pointer' : 'default',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            lineHeight: 1.15,
                          }}
                        >
                          <span>{cls}</span>
                          {badgeText && (
                            <span style={{ fontSize: 12, fontWeight: 800, color: badgeColor }}>{badgeText}</span>
                          )}
                        </button>
                      );
                    }))}
                  </div>
                  {paintGraded && (
                    <div
                      data-paint-diff-legend="true"
                      style={{
                        display: 'flex',
                        gap: 12,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderRadius: 6,
                        background: 'rgba(15, 23, 42, 0.72)',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        fontSize: 12,
                      }}
                    >
                      <span style={{ color: '#f4f8ff', fontWeight: 700 }}>■ TP Hit ({paintGraded.tp})</span>
                      <span style={{ color: '#f87171', fontWeight: 700 }}>■ FP Over-Bet ({paintGraded.fp})</span>
                      <span style={{ color: '#38bdf8', fontWeight: 700 }}>□ FN Missed Bet ({paintGraded.fn})</span>
                      <span style={{ color: '#94a3b8' }}>■ TN Correct Check ({paintGraded.tn})</span>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" className="sd-button sd-primary" onClick={handleGradePaint}>
                      Grade Painted Range Against PioSOLVER 3.8.0
                    </button>
                    <button type="button" className="sd-button" onClick={() => { setPaintedCells({}); setPaintGraded(null); }}>
                      Clear Grid
                    </button>
                    <button type="button" className="sd-button" disabled={flipBusy} onClick={handleFlipSeat} data-flip-seat-button="true">
                      {flipBusy ? 'Flipping Seat...' : 'Flip Seat (Play As Villain)'}
                    </button>
                    {paintMatrix?.artifactId && (
                      <Link
                        href={`/hub/training/arena/cash-002?level=1&artifactId=${encodeURIComponent(paintMatrix.artifactId)}`}
                        className="sd-button"
                        style={{ textDecoration: 'none' }}
                      >
                        Drill This Spot In Arena →
                      </Link>
                    )}
                    {paintGraded && (
                      <strong className={at.ice}>
                        Range Construction Accuracy: {paintGraded.accuracyPct}% ({paintGraded.matched}/{paintGraded.total} Classes For {paintGraded.targetAction})
                      </strong>
                    )}
                  </div>
                  {indifferentCombos.length > 0 && (
                    <div className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                      <strong className={at.subTitle}>Solver Indifferent Threshold Combos (35% To 65% Mixed)</strong>
                      <span className={at.small}>
                        {indifferentCombos.map((c) => `${c.handClass} (${c.freq}% · EV ${c.evBb >= 0 ? `+${c.evBb}` : c.evBb} BB)`).join(' · ')}
                      </span>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {activeTab === 'runouts' && (
            <section className={`sd-panel ${at.panel}`} data-runout-shift-matrix="true">
              <h2 className={at.sectionTitle}>52-Card Turn &amp; River Runout Shift Matrix</h2>
              <p className={at.small}>
                Inspect How PioSOLVER 3.8.0 Shifts Aggression Frequencies Across All 49 Remaining Turn Cards Grouped By Strategic Runout Class. Click Any Card To Load Its Solved Node In The Range Matrix.
              </p>
              {runoutData?.availableFlops?.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="search"
                      value={runoutFlopQuery}
                      onChange={(e) => setRunoutFlopQuery(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      onKeyDown={(e) => { if (e.key === 'Escape' && (runoutFlopQuery)) { e.preventDefault(); e.stopPropagation(); setRunoutFlopQuery(''); } }}
                      placeholder="Filter Flops (e.g. AsKd, 7c, Qh)..."
                      aria-label="Filter Solved Flop Trees"
                      style={{
                        padding: '7px 12px',
                        borderRadius: 6,
                        border: '1px solid rgba(56, 189, 248, 0.3)',
                        background: '#0f172a',
                        color: '#e2e8f0',
                        fontSize: 16,
                        minWidth: 220,
                      }}
                    />
                    <span className={at.small}>
                      Showing {filteredAvailableFlops.length} Of {runoutData.availableFlops.length} Solved Flop Trees
                    </span>
                  </div>
                  <div
                    className={at.segmented}
                    role="group"
                    aria-label="Solved Flop Trees"
                    style={{ maxHeight: 132, overflowY: 'auto', alignContent: 'flex-start' }}
                  >
                    {filteredAvailableFlops.map((fl) => (
                      <button
                        key={fl}
                        type="button"
                        className="sd-button"
                        aria-pressed={runoutFlop === fl}
                        onClick={() => setRunoutFlop(fl)}
                      >
                        {fl.slice(0, 2)} {fl.slice(2, 4)} {fl.slice(4, 6)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {runoutData?.runoutClasses && Object.keys(runoutData.runoutClasses).length > 0 && (
                <div className={at.list}>
                  {Object.values(runoutData.runoutClasses).map((rc) => (
                    <div key={rc.runoutClass} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        <strong>{RUNOUT_CLASS_LABELS[rc.runoutClass] || rc.runoutClass}</strong>{' '}
                        <span className={at.small}>({countLabel(rc.nodes, 'Node')} · Sample {rc.sampleCard})</span>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span className={at.ice}>Bet {rc.avgBetPct}% · Check {rc.avgCheckPct}%</span>
                        <button
                          type="button"
                          className="sd-button"
                          onClick={() => {
                            loadMatrixByArtifactId(rc.sampleArtifactId);
                            setActiveTab('paint');
                          }}
                        >
                          Inspect Matrix
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {Array.isArray(runoutData?.cards) && runoutData.cards.length > 0 && (
                <div data-runout-13x4-heatmap="true" style={{ display: 'grid', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong className={at.subTitle}>13-Rank By 4-Suit Runout Heatmap</strong>
                    <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                      <span style={{ color: '#38bdf8' }}>■ High Bet (55%+)</span>
                      <span style={{ color: '#94a3b8' }}>■ Mixed (36-54%)</span>
                      <span style={{ color: '#f4f8ff' }}>■ Check-Heavy (0-35%)</span>
                    </div>
                  </div>
                  <div
                    data-runout-texture-filters="true"
                    style={{ display: 'grid', gap: 8, padding: '8px 10px', borderRadius: 8, background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(56, 189, 248, 0.24)' }}
                  >
                    <div className={at.segmented} role="group" aria-label="Runout Texture Filters">
                      {RUNOUT_FILTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className="sd-button"
                          aria-pressed={runoutTextureFilter === opt.id}
                          onClick={() => setRunoutTextureFilter(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <span className={at.small} style={{ color: '#E4E6EB' }}>
                      Matching Runouts: <strong>{countLabel(runoutFilterSummary.matchedCount, 'Card')}</strong>
                      {runoutFilterSummary.avgBetPct !== null
                        ? ` · Aggregate Strategy Shift: Bet ${runoutFilterSummary.avgBetPct}% · Check ${runoutFilterSummary.avgCheckPct}%`
                        : ' · Select A Solved Flop To Measure Aggregate Strategy Shift'}
                    </span>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '44px repeat(13, minmax(40px, 1fr))', gap: 4, minWidth: 600, alignItems: 'center' }}>
                      <div style={{ fontSize: 12, color: '#94a3b8', fontWeight: 700, textAlign: 'center' }}>Suit</div>
                      {RANKS_DESC.map((rank) => (
                        <div key={rank} style={{ fontSize: 12, color: '#e2e8f0', fontWeight: 800, textAlign: 'center' }}>{rank}</div>
                      ))}
                      {SUITS_META.map((suit) => (
                        <React.Fragment key={suit.code}>
                          <div style={{ fontSize: 16, fontWeight: 800, color: suit.color, textAlign: 'center' }} aria-label={suit.label}>
                            {suit.symbol}
                          </div>
                          {RANKS_DESC.map((rank) => {
                            const cardKey = `${rank}${suit.code}`;
                            const isDead = runoutCardLookup.dead.has(cardKey);
                            const c = runoutCardLookup.byCard.get(cardKey);
                            if (isDead) {
                              return (
                                <div
                                  key={cardKey}
                                  style={{
                                    background: 'rgba(15, 23, 42, 0.45)',
                                    border: '1px dashed rgba(148, 163, 184, 0.28)',
                                    borderRadius: 5,
                                    padding: '6px 2px',
                                    textAlign: 'center',
                                    color: '#64748b',
                                    fontSize: 12,
                                    fontWeight: 700,
                                  }}
                                >
                                  <div>{rank}{suit.symbol}</div>
                                  <div style={{ fontSize: 12 }}>FLOP</div>
                                </div>
                              );
                            }
                            const bet = c?.avgBetPct !== null && c?.avgBetPct !== undefined ? Number(c.avgBetPct) : null;
                            const bg = bet === null
                              ? 'rgba(15, 23, 42, 0.5)'
                              : bet >= 55
                                ? 'rgba(14, 165, 233, 0.44)'
                                : bet <= 35
                                  ? 'rgba(244, 248, 255, 0.36)'
                                  : 'rgba(30, 41, 59, 0.88)';
                            const isFilteredMatch = runoutFilterSummary.matchingKeys.has(cardKey);
                            return (
                              <button
                                key={cardKey}
                                type="button"
                                disabled={!c?.sampleArtifactId}
                                onClick={() => {
                                  if (c?.sampleArtifactId) {
                                    loadMatrixByArtifactId(c.sampleArtifactId);
                                    setActiveTab('paint');
                                  }
                                }}
                                title={c ? `${rank}${suit.symbol}: Bet ${c.avgBetPct ?? '--'}%` : `${rank}${suit.symbol}: Unsolved`}
                                style={{
                                  background: bg,
                                  border: c?.isExactSolvedCard ? '2px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.28)',
                                  borderRadius: 5,
                                  padding: '5px 2px',
                                  color: '#f8fafc',
                                  fontSize: 12,
                                  cursor: c?.sampleArtifactId ? 'pointer' : 'default',
                                  textAlign: 'center',
                                  opacity: isFilteredMatch ? 1 : 0.28,
                                }}
                              >
                                <div style={{ fontWeight: 800, color: suit.color }}>{rank}{suit.symbol}</div>
                                <div style={{ fontSize: 12, color: '#e2e8f0' }}>{bet !== null ? `${Math.round(bet)}%` : '--'}</div>
                              </button>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Solver Coverage Gap Matrix (Collapsible) */}
          <details
            className={`sd-panel ${at.panel}`}
            data-solver-coverage-matrix="true"
            style={{ padding: '12px 14px' }}
          >
            <summary style={{ cursor: 'pointer', fontSize: 14, fontWeight: 700, color: '#E4E6EB' }}>
              Solver Coverage Gap Matrix (PioSOLVER 3.8.0 Telemetry)
            </summary>
            <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
              {coverageGaps ? (
                <>
                  <p className={at.small} style={{ margin: 0 }}>
                    Tracked Validated Spots: <strong>{Number(coverageGaps.totalSpots || 0).toLocaleString()}</strong> · Sparse Coverage Buckets: <strong>{(coverageGaps.sparseBuckets || []).length}</strong>
                  </p>
                  {Array.isArray(coverageGaps.sparseBuckets) && coverageGaps.sparseBuckets.length > 0 ? (
                    <div className={at.list}>
                      {coverageGaps.sparseBuckets.slice(0, 8).map((b, idx) => (
                        <div key={`${b.gameType}-${b.stackDepth}-${b.street}-${idx}`} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 13 }}>{b.gameType} · {b.stackDepth}BB · {String(b.street || '').toUpperCase()}</strong>
                          <span className={at.ice}>{countLabel(b.count, 'Spot')} (Deficit {b.deficit ?? 0})</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className={at.small} style={{ margin: 0, color: '#F4F8FF' }}>
                      All Tracked Solver Families Currently Meet Target Coverage Floors.
                    </p>
                  )}
                </>
              ) : (
                <p className={at.small} style={{ margin: 0 }}>
                  Loading Live Solver Coverage Gap Telemetry From Health Endpoint...
                </p>
              )}
            </div>
          </details>
        </div>
      </div>
      {multiStreetSimOpen && (
        <ArenaMultiStreetSimModal
          isOpen={multiStreetSimOpen}
          open={multiStreetSimOpen}
          onClose={() => setMultiStreetSimOpen(false)}
          spot={{
            boardCards: activeBoardCards,
            heroCards: ['Ah', 'Kd'],
            potBb: paintMatrix?.matrix?.potBb || 6.5,
            stackBb: 94,
            heroPosition: paintMatrix?.matrix?.heroPosition || activeSample?.heroPosition || 'BTN',
            villainPosition: paintMatrix?.matrix?.villainPosition || 'BB',
            street: 'flop',
          }}
          boardCards={activeBoardCards}
          heroCards={['Ah', 'Kd']}
          potBb={paintMatrix?.matrix?.potBb || 6.5}
          stackBb={94}
        />
      )}
      <HubPageSummary page="training-spot-lab" />
    </>
  );
}
