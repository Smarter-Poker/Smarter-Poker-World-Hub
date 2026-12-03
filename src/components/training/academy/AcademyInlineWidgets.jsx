/**
 * AcademyInlineWidgets.jsx
 * ===========================================================================
 * Slim next/dynamic phase router shell for Zero-To-Hero Poker Academy inline
 * interactive sandboxes. Heavy widget implementations are split by curriculum
 * phase under ./widgets/Phase[1-5]Widgets.jsx so each lesson only fetches the
 * sandbox bundle it actually renders.
 *
 * Preserves 100% of existing named exports plus INLINE_WIDGET_MAP and default
 * export AcademyInlineWidget.
 * ===========================================================================
 */

import React from 'react';
import dynamic from 'next/dynamic';
import { computeMatchupMathInsights } from '../../../lib/seo/matchupMathInsights.mjs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import { InlineWidgetFallback } from './widgets/widgetShared';

export { computeMatchupMathInsights };

const lazyWidget = (loader, label) =>
  dynamic(loader, {
    ssr: false,
    loading: () => <InlineWidgetFallback label={label} />,
  });

// Phase 1 Sandboxes (Courses 1.1 - 1.4)
const LazySvgOvalPokerTable = lazyWidget(
  () => import('./widgets/Phase1Widgets').then((m) => m.SvgOvalPokerTable),
  'Loading Table Diagram...'
);
const LazyInlineHandRankingsExplorer = lazyWidget(
  () => import('./widgets/Phase1Widgets').then((m) => m.InlineHandRankingsExplorer),
  'Loading Hand Rankings Explorer...'
);
const LazyInlineBetSizingSimulator = lazyWidget(
  () => import('./widgets/Phase1Widgets').then((m) => m.InlineBetSizingSimulator),
  'Loading Bet Sizing Simulator...'
);
const LazyInlinePositionRangeHeatStrip = lazyWidget(
  () => import('./widgets/Phase1Widgets').then((m) => m.InlinePositionRangeHeatStrip),
  'Loading Position Range Explorer...'
);

// Phase 2 Sandboxes (Courses 2.1 - 2.4)
const LazyInlineVerbalActionSimulator = lazyWidget(
  () => import('./widgets/Phase2Widgets').then((m) => m.InlineVerbalActionSimulator),
  'Loading Verbal Action Simulator...'
);
const LazyInlineFirstCasinoWalkthrough = lazyWidget(
  () => import('./widgets/Phase2Widgets').then((m) => m.InlineFirstCasinoWalkthrough),
  'Loading First Casino Walkthrough...'
);

// Phase 3 Sandboxes (Courses 3.1 - 3.4)
const LazyInlinePotOddsSandbox = lazyWidget(
  () => import('./widgets/Phase3Widgets').then((m) => m.InlinePotOddsSandbox),
  'Loading Pot Odds Sandbox...'
);
const LazyInlineMatchupVisualizer = lazyWidget(
  () => import('./widgets/Phase3Widgets').then((m) => m.InlineMatchupVisualizer),
  'Loading Hand Matchup Visualizer...'
);

// Phase 4 Sandboxes (Courses 4.1 - 4.4)
const LazyInlineBoardTextureClassifier = lazyWidget(
  () => import('./widgets/Phase4Widgets').then((m) => m.InlineBoardTextureClassifier),
  'Loading Board Texture Classifier...'
);
const LazyInlineTurnRiverDecisionTree = lazyWidget(
  () => import('./widgets/Phase4Widgets').then((m) => m.InlineTurnRiverDecisionTree),
  'Loading Turn And River Decision Matrix...'
);

// Phase 5 Sandboxes (Courses 5.1 - 5.4)
const LazyInlineVarianceSimulator = lazyWidget(
  () => import('./widgets/Phase5Widgets').then((m) => m.InlineVarianceSimulator),
  'Loading Variance Simulator...'
);
const LazyInlineExploitAndPloWidget = lazyWidget(
  () => import('./widgets/Phase5Widgets').then((m) => m.InlineExploitAndPloWidget),
  'Loading Exploit And PLO Sandbox...'
);
const LazyInlineTiltResetTimer = lazyWidget(
  () => import('./widgets/Phase5Widgets').then((m) => m.InlineTiltResetTimer),
  'Loading Tilt Reset Timer...'
);
const LazyInlineMttPushFoldWidget = lazyWidget(
  () => import('./widgets/Phase5Widgets').then((m) => m.InlineMttPushFoldWidget),
  'Loading Push/Fold And ICM Simulator...'
);

export function SvgOvalPokerTable(props) {
  const arenaTheme = useClubArenaTableTheme();
  return <LazySvgOvalPokerTable arenaTheme={arenaTheme} {...props} />;
}

export function InlineHandRankingsExplorer(props) {
  return <LazyInlineHandRankingsExplorer {...props} />;
}

export function InlineBetSizingSimulator(props) {
  return <LazyInlineBetSizingSimulator {...props} />;
}

export function InlinePositionRangeHeatStrip(props) {
  return <LazyInlinePositionRangeHeatStrip {...props} />;
}

export function InlineVerbalActionSimulator(props) {
  return <LazyInlineVerbalActionSimulator {...props} />;
}

export function InlineFirstCasinoWalkthrough(props) {
  return <LazyInlineFirstCasinoWalkthrough {...props} />;
}

export function InlinePotOddsSandbox(props) {
  return <LazyInlinePotOddsSandbox {...props} />;
}

export function InlineMatchupVisualizer(props) {
  return <LazyInlineMatchupVisualizer {...props} />;
}

export function InlineBoardTextureClassifier(props) {
  return <LazyInlineBoardTextureClassifier {...props} />;
}

export function InlineTurnRiverDecisionTree(props) {
  return <LazyInlineTurnRiverDecisionTree {...props} />;
}

export function InlineVarianceSimulator(props) {
  return <LazyInlineVarianceSimulator {...props} />;
}

export function InlineExploitAndPloWidget(props) {
  return <LazyInlineExploitAndPloWidget {...props} />;
}

export function InlineTiltResetTimer(props) {
  return <LazyInlineTiltResetTimer {...props} />;
}

export function InlineMttPushFoldWidget(props) {
  return <LazyInlineMttPushFoldWidget {...props} />;
}

export const INLINE_WIDGET_MAP = Object.freeze({
  SvgOvalPokerTable,
  InlineHandRankingsExplorer,
  InlineBetSizingSimulator,
  InlinePositionRangeHeatStrip,
  InlineVerbalActionSimulator,
  InlineFirstCasinoWalkthrough,
  InlinePotOddsSandbox,
  InlineMatchupVisualizer,
  InlineBoardTextureClassifier,
  InlineTurnRiverDecisionTree,
  InlineVarianceSimulator,
  InlineExploitAndPloWidget,
  InlineTiltResetTimer,
  InlineMttPushFoldWidget,
});

export default function AcademyInlineWidget({ widgetId, ...props }) {
  const Component = widgetId ? INLINE_WIDGET_MAP[widgetId] : null;
  if (!Component) return null;
  return <Component {...props} />;
}
