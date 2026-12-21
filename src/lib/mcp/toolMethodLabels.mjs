/**
 * Which MCP tools return a rule of thumb, and worked examples computed by the
 * tools themselves.
 *
 * Why this exists: after the 2026-12-17 calculator audit the tool pages said
 * which outputs are exact and which are rules of thumb
 * (src/content/tools/toolMethods.mjs), but the copies that AI directories and
 * crawlers read (catalogue titles, feeds, embeds, the discovery manifests,
 * llms.txt, and the separate smarter-poker-mcp repository) still called
 * rule-of-thumb tools "GTO", "Nash", "Solver" and "Equilibrium". This module
 * is the one list those copies are checked against, and it is published at
 * /.well-known/mcp-tool-methods.json so the MCP repository can check itself.
 *
 * Guard: __tests__/machine-descriptions-match-the-tool-methods.law.test.mjs
 */
import { TOOL_METHODS } from '../../content/tools/toolMethods.mjs';

/** Words in a method entry that mean the output is not computed exactly. */
export const RULE_OF_THUMB_MARKER = /Rule Of Thumb|Approximate|A Convention|House Estimate|Estimate From Stated Inputs/;

/**
 * Tools whose headline output is a rule of thumb, a convention or an
 * estimate. Their catalogue copy may not say GTO, Nash, Solver, Equilibrium
 * or Optimal. Value: what the rule of thumb is.
 */
export const HEADLINE_RULE_OF_THUMB_TOOLS = Object.freeze({
  'blind-vs-blind-calculator': 'The hand chart is an approximate hand-score rule of thumb; only pot odds and MDF are exact.',
  'board-texture-analyzer': 'The c-bet mix is an approximate rule of thumb by board class, not solver output.',
  'table-selection-calculator': 'The grade is one stated rule-of-thumb estimate in BB per hour.',
  'iso-calculator': 'The raise size is a standard sizing rule, a convention.',
  '3bet-calculator': 'The sizes follow a standard sizing rule, a convention.',
  'blind-structure-calculator': 'The finish big blind (total chips / 25) is a rule of thumb.',
  'payout-calculator': 'The payout curve is a house estimate.',
  'rake-calculator': 'The result is an estimate from stated inputs.',
  'push-fold-calculator': 'Only small blind versus big blind is Nash; every other seat is an approximate single-caller chart.',
});

/** Tools that are exact in their headline output and carry one rule-of-thumb part. */
export const EXACT_WITH_A_RULE_OF_THUMB_PART = Object.freeze({
  'icm-calculator': 'ICM is exact; the PKO bounty chip value is a chip EV rule of thumb.',
  'm-ratio-calculator': 'M, Effective M and Q are arithmetic; the zone plan is a strategy rule of thumb.',
  'spr-calculator': 'SPR and geometric sizes are exact; the commitment zones are a rule of thumb.',
  'poker-trip-planner': 'The arithmetic is exact; the bankroll to bring is a rule of thumb.',
});

/** Tools whose answer is an estimate built on figures that still need confirming. */
export const ESTIMATES_WITH_FIGURES_TO_CONFIRM = Object.freeze({
  'poker-tax-calculator':
    'A federal tax estimate from tax year 2026 single filer brackets. The 2026 poker Form W-2G threshold and the self-employment tax figures are still to be confirmed, and it is not tax advice.',
});

/** MCP tool name -> the /tools slug whose method entry governs its wording. */
export const MCP_TOOL_METHOD_SLUG = Object.freeze({
  solve_blind_vs_blind_matrix: 'blind-vs-blind-calculator',
  analyze_flop_board_texture: 'board-texture-analyzer',
  get_flop_board_texture_guide: 'board-texture-analyzer',
  score_live_table_selection: 'table-selection-calculator',
  calculate_preflop_isolation_raise: 'iso-calculator',
  generate_blind_structure: 'blind-structure-calculator',
  calculate_icm_payouts: 'icm-calculator',
  calculate_tournament_m_ratio: 'm-ratio-calculator',
  calculate_spr_sizing: 'spr-calculator',
  calculate_poker_trip_budget: 'poker-trip-planner',
  solve_heads_up_push_fold_nash: 'heads-up-push-fold-calculator',
  calculate_satellite_bubble_factor: 'satellite-calculator',
  calculate_poker_odds: 'poker-odds-calculator',
  calculate_pot_odds_and_mdf: 'pot-odds-calculator',
  calculate_poker_taxes_w2g: 'poker-tax-calculator',
});

/** Words a headline rule-of-thumb tool may not be described with. */
export const EXACTNESS_CLAIM = /\b(GTO|Nash|Solver|Solvers|Solves|Equilibrium|Optimal|Unexploitable)\b/i;
/** A sentence that denies the claim, or scopes Nash to heads-up, is honest. */
export const HONEST_QUALIFIER = /not (a |an )?(gto|nash|solver)|rule[- ]of[- ]thumb|approximate|a convention|estimate/i;

export function methodLabelForSlug(slug) {
  if (Object.hasOwn(HEADLINE_RULE_OF_THUMB_TOOLS, slug)) return 'rule-of-thumb';
  if (Object.hasOwn(EXACT_WITH_A_RULE_OF_THUMB_PART, slug)) return 'exact-with-a-rule-of-thumb-part';
  if (Object.hasOwn(ESTIMATES_WITH_FIGURES_TO_CONFIRM, slug)) return 'estimate';
  return 'exact';
}

/**
 * Worked examples. Only the arguments are written here; the manifest holds
 * what the tool returned, and the law test compares each value with the
 * shared module directly.
 */
export const MCP_TOOL_EXAMPLES = Object.freeze([
  {
    id: 'heads-up-10bb-no-ante',
    tool: 'solve_heads_up_push_fold_nash',
    arguments: { stack_bb: 10, role: 'sb_push', ante_pct_bb: 0 },
    read: ['sb_push_frequency_percent', 'bb_call_frequency_percent', 'is_nash'],
    says: 'Heads-up at 10 BB with no ante, the small blind pushes {sb_push_frequency_percent}% of hands at Nash equilibrium.',
  },
  {
    id: 'pot-sized-bet',
    tool: 'calculate_pot_odds_and_mdf',
    arguments: { pot: 100, bet: 100 },
    read: ['required_calling_equity_percent', 'minimum_defense_frequency_percent', 'optimal_polarized_bluff_share_percent'],
    says: 'Against a pot-sized bet the caller needs {required_calling_equity_percent}% equity, and a balanced betting range is {optimal_polarized_bluff_share_percent}% bluffs (one third, not half).',
  },
  {
    id: 'ako-vs-22',
    tool: 'calculate_poker_odds',
    arguments: { hands: ['AhKd', '2c2s'] },
    read: ['method', 'evaluated_runouts', 'seats.0.equity_percent', 'seats.1.equity_percent'],
    says: 'Ah Kd against 2c 2s before the flop is {seats.0.equity_percent}% to {seats.1.equity_percent}%, enumerated over {evaluated_runouts} boards.',
  },
  {
    id: 'satellite-short-stack',
    tool: 'calculate_satellite_bubble_factor',
    arguments: { seats_awarded: 5, all_stacks: [30000, 220000, 150000, 100000, 60000, 40000] },
    read: ['seat_win_probability_percent'],
    says: 'Six players, five seats, stacks of 220k, 150k, 100k, 60k, 40k and 30k: the 30k stack wins a seat {seat_win_probability_percent}% of the time.',
  },
  {
    id: 'satellite-call',
    tool: 'calculate_satellite_bubble_factor',
    arguments: { seats_awarded: 5, all_stacks: [100000, 60000, 220000, 150000, 40000, 30000], villain_stack: 60000 },
    read: ['seat_win_probability_percent', 'required_all_in_calling_equity_percent'],
    says: 'On the same table the 100k stack wins a seat {seat_win_probability_percent}% of the time and needs {required_all_in_calling_equity_percent}% equity to call the 60k all-in.',
  },
]);

const pick = (object, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), object);

/** Run every example through the MCP tool executor it is given. */
export async function computeToolExamples(executeMcpTool) {
  const out = [];
  for (const example of MCP_TOOL_EXAMPLES) {
    const reply = await executeMcpTool(example.tool, example.arguments);
    const body = JSON.parse(reply.content[0].text);
    const result = {};
    for (const path of example.read) {
      const value = pick(body, path);
      if (value === undefined) throw new Error(`${example.id}: the tool returned no ${path}`);
      result[path] = value;
    }
    const sentence = example.says.replace(/\{([^}]+)\}/g, (_, path) => {
      const value = result[path];
      return typeof value === 'number' && path.includes('runouts') ? value.toLocaleString('en-US') : String(value);
    });
    out.push({ id: example.id, tool: example.tool, arguments: example.arguments, result, sentence });
  }
  return out;
}

/** The published manifest: method label per MCP tool, and the computed examples. */
export async function buildToolMethodManifest({ tools, executeMcpTool }) {
  const names = new Set(tools.map((t) => t.name));
  const methods = Object.entries(MCP_TOOL_METHOD_SLUG)
    .filter(([tool]) => names.has(tool))
    .map(([tool, slug]) => ({
      tool,
      page: `https://smarter.poker/tools/${slug}`,
      label: methodLabelForSlug(slug),
      method: TOOL_METHODS[slug]?.method ?? null,
      caveat: HEADLINE_RULE_OF_THUMB_TOOLS[slug] ?? EXACT_WITH_A_RULE_OF_THUMB_PART[slug] ?? ESTIMATES_WITH_FIGURES_TO_CONFIRM[slug] ?? null,
    }));
  return {
    description:
      'How each Smarter.Poker MCP calculator tool computes its answer. A tool labelled rule-of-thumb must never be described as GTO, Nash, solver output or exact. The examples are what the tools return for the stated arguments.',
    source: 'https://smarter.poker/corrections',
    banned_words_for_rule_of_thumb_tools: ['GTO', 'Nash', 'Solver', 'Equilibrium', 'Optimal', 'Unexploitable'],
    methods,
    examples: await computeToolExamples(executeMcpTool),
  };
}
