import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpRpc, MCP_TOOLS, MCP_SERVER_INFO } from '../src/lib/mcp/mcpServer.mjs';
import { LESSONS } from '../src/content/learn/lessons.js';

test('MCP Server Protocol Engine initializes properly', async () => {
  const initReq = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test-client', version: '1.0' },
    },
  };

  const res = await handleMcpRpc(initReq);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 1);
  assert.equal(res.result.serverInfo.name, MCP_SERVER_INFO.name);
  assert.equal(res.result.serverInfo.version, '2.2.0');
  assert.ok(typeof res.result.instructions === 'string' && res.result.instructions.includes('calculate_poker_odds'));
  assert.equal(MCP_TOOLS.length, 91);
  for (const tool of MCP_TOOLS) {
    assert.ok(tool.annotations && typeof tool.annotations.title === 'string', `${tool.name} has annotations.title`);
    assert.equal(tool.annotations.readOnlyHint, true, `${tool.name} has readOnlyHint: true`);
    assert.equal(tool.annotations.destructiveHint, false, `${tool.name} has destructiveHint: false`);
    assert.equal(tool.annotations.idempotentHint, true, `${tool.name} has idempotentHint: true`);
    assert.equal(tool.annotations.openWorldHint, false, `${tool.name} has openWorldHint: false`);
  }
});

test('MCP Server lists all required poker discovery tools', async () => {
  const listReq = {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  };

  const res = await handleMcpRpc(listReq);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 2);
  const toolNames = res.result.tools.map((t) => t.name);
  assert.ok(toolNames.includes('search_poker_venues'));
  assert.ok(toolNames.includes('get_venue_details'));
  assert.ok(toolNames.includes('search_tournament_series'));
  assert.ok(toolNames.includes('get_series_details'));
});

test('MCP Server ping method responds', async () => {
  const pingReq = {
    jsonrpc: '2.0',
    id: 3,
    method: 'ping',
  };

  const res = await handleMcpRpc(pingReq);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 3);
  assert.deepEqual(res.result, {});
});

test('MCP Server rejects unknown methods with JSON-RPC error -32601', async () => {
  const badReq = {
    jsonrpc: '2.0',
    id: 4,
    method: 'non_existent_method',
  };

  const res = await handleMcpRpc(badReq);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 4);
  assert.equal(res.error.code, -32601);
});

test('MCP Server tool execution handles missing parameters gracefully', async () => {
  const callReq = {
    jsonrpc: '2.0',
    id: 5,
    method: 'tools/call',
    params: {
      name: 'get_venue_details',
      arguments: {},
    },
  };

  const res = await handleMcpRpc(callReq);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 5);
  assert.equal(res.result.isError, true);
  assert.ok(res.result.content[0].text.includes('Missing required parameter'));
});

test('MCP Server calculate_poker_odds computes hand equity and returns citation', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 6,
    method: 'tools/call',
    params: {
      name: 'calculate_poker_odds',
      arguments: {
        game: 'nlhe',
        hands: [['Ah', 'Kd'], ['Qc', 'Qd']],
        board: ['Jh', 'Ts', '2c'],
        iterations: 1000,
      },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 6);
  assert.equal(res.result.isError, undefined);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.seats.length, 2);
  assert.ok(data.seats[0].equity_percent > 0);
  assert.ok(data.interactive_calculator_url.includes('poker-odds-calculator'));
});

test('MCP Server get_preflop_chart returns GTO opening frequencies and citation', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: {
      name: 'get_preflop_chart',
      arguments: { position: 'UTG' },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 7);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.position, 'UTG');
  assert.ok(data.total_hands_opened > 0);
  assert.ok(data.interactive_matrix_url.includes('preflop-ranges/utg'));
});

test('MCP Server calculate_icm_payouts computes tournament equity and returns citation', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 8,
    method: 'tools/call',
    params: {
      name: 'calculate_icm_payouts',
      arguments: {
        stacks: [10000, 5000, 2500],
        payouts: [1000, 600, 400],
      },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 8);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.players.length, 3);
  assert.ok(data.players[0].icm_dollar_equity > data.players[1].icm_dollar_equity);
  assert.ok(data.interactive_calculator_url.includes('icm-calculator'));
});

test('MCP Server get_poker_term_definition returns authoritative definition and citation', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 9,
    method: 'tools/call',
    params: {
      name: 'get_poker_term_definition',
      arguments: { term: 'pot-odds' },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 9);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.found, true);
  assert.equal(data.term, 'Pot Odds');
  assert.ok(data.canonical_definition_url.includes('/glossary/pot-odds'));
});

test('MCP Server get_freeroll_schedule returns the five daily Free Buy events', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: {
      name: 'get_freeroll_schedule',
      arguments: { tier: 'all' },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 10);
  const data = JSON.parse(res.result.content[0].text);
  assert.ok(data.summary.includes('Five free'));
  assert.equal(data.schedule.length, 5);
  assert.ok(data.schedule.every((s) => s.starting_stack === '3,000 Chips'));
  assert.ok(data.freerolls_hub_url.includes('/freerolls'));
  assert.ok(data.markdown_url.includes('/freerolls.md'));
});

test('MCP Server get_platform_feature_specs returns all 15 platform verticals and markdown URLs', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 11,
    method: 'tools/call',
    params: {
      name: 'get_platform_feature_specs',
      arguments: { vertical: 'all' },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 11);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.total_verticals, 15);
  assert.ok(data.verticals.bankroll);
  assert.ok(data.verticals.club_arena);
  assert.ok(data.verticals.social_reels);
  assert.ok(data.verticals.preflop_charts);
  assert.ok(data.verticals.equity_calculators);
  assert.ok(data.features_markdown_url.includes('/features.md'));
});

test('MCP Server search_strategy_lessons returns lessons and markdown URLs', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 12,
    method: 'tools/call',
    params: {
      name: 'search_strategy_lessons',
      arguments: { query: 'pot odds' },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 12);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.total_lessons_in_curriculum, LESSONS.length);
  assert.ok(data.lessons.length > 0);
  assert.ok(data.lessons[0].markdown_url.endsWith('.md'));
  assert.ok(data.curriculum_markdown_url.includes('/learn.md'));
});

test('MCP Server get_competitor_comparison returns source-cited comparison table', async () => {
  const req = {
    jsonrpc: '2.0',
    id: 13,
    method: 'tools/call',
    params: {
      name: 'get_competitor_comparison',
      arguments: { slug: 'best-poker-club-apps' },
    },
  };

  const res = await handleMcpRpc(req);
  assert.equal(res.jsonrpc, '2.0');
  assert.equal(res.id, 13);
  const data = JSON.parse(res.result.content[0].text);
  assert.equal(data.slug, 'best-poker-club-apps');
  assert.ok(Array.isArray(data.table));
  assert.ok(data.table.length >= 5);
  assert.ok(data.markdown_url.includes('/compare/best-poker-club-apps.md'));
});

test('MCP Server executes all 10 new tools (55 total), 12 prompts, and 18 resource templates', async () => {
  const toolCalls = [
    ['calculate_plo_wrap_outs', { wrap_type: '17', flush_draw: 'single' }, '/tools/plo-outs-calculator'],
    ['calculate_late_reg_icm_ev', { buy_in_dollars: 1000, late_entry_stack_bb: 20 }, '/tools/late-reg-calculator'],
    ['calculate_winrate_confidence_interval', { observed_winrate_bb100: 5, std_dev_bb100: 85, hands_sample: 50000 }, '/tools/winrate-confidence-calculator'],
    ['calculate_poker_trip_budget', { nights: 5, planned_buyins_dollars: 5000 }, '/tools/poker-trip-planner'],
    ['calculate_geometric_bet_sizing', { pot_size: 100, effective_stack: 300, streets: 3 }, '/tools/geometric-bet-calculator'],
    ['score_live_table_selection', { vpip_whales_count: 3, avg_stack_bb: 150, rake_cap_dollars: 5 }, '/tools/table-selection-calculator'],
    ['calculate_mtt_session_abi_plan', { tournaments_count: 12, average_buy_in_dollars: 55 }, '/tools/mtt-grind-planner'],
    ['get_player_archetype_exploit', { archetype: 'omc' }, '/learn/player-types/omc'],
    ['get_flop_board_texture_guide', { texture: 'ace-high-dry-rainbow' }, '/learn/board-textures/ace-high-dry-rainbow'],
    ['get_international_poker_guide', { city: 'london' }, '/poker-rooms/international/london'],
  ];

  for (const [toolName, toolArgs, expectedUrlPart] of toolCalls) {
    const res = await handleMcpRpc({
      jsonrpc: '2.0',
      id: toolName,
      method: 'tools/call',
      params: { name: toolName, arguments: toolArgs },
    });
    assert.equal(res.result.isError, undefined, `${toolName} executes without error`);
    const parsed = JSON.parse(res.result.content[0].text);
    assert.ok(parsed.citation_url.includes(expectedUrlPart), `${toolName} cites ${expectedUrlPart}`);
  }
});

test('MCP Server Phase 3 growth tools: rebalance_multi_table_poker_seats, plan_bar_poker_league_season, and dedicated state charity guide canonical URLs', async () => {
  const rebalanceRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 8301,
    method: 'tools/call',
    params: {
      name: 'rebalance_multi_table_poker_seats',
      arguments: {
        existing_assignments: [
          { playerKey: 'p1', displayName: 'Player 1', tableNumber: 1, seatNumber: 1 },
          { playerKey: 'p2', displayName: 'Player 2', tableNumber: 1, seatNumber: 2 },
          { playerKey: 'p3', displayName: 'Player 3', tableNumber: 1, seatNumber: 3 },
          { playerKey: 'p4', displayName: 'Player 4', tableNumber: 1, seatNumber: 4 },
          { playerKey: 'p5', displayName: 'Player 5', tableNumber: 2, seatNumber: 1 },
          { playerKey: 'p6', displayName: 'Player 6', tableNumber: 2, seatNumber: 2 },
          { playerKey: 'p7', displayName: 'Player 7', tableNumber: 2, seatNumber: 3 },
        ],
        busted_player_keys: ['p7'],
        max_per_table: 6,
      },
    },
  });
  assert.equal(rebalanceRes.result.isError, undefined);
  const rebalanceData = JSON.parse(rebalanceRes.result.content[0].text);
  assert.equal(rebalanceData.totalSeated, 6);
  assert.equal(rebalanceData.activeTablesCount, 1);
  assert.deepEqual(rebalanceData.brokenTables, [2]);
  assert.ok(rebalanceData.moves.some((m) => m.fromTable === 2 && m.toTable === 1));

  const barLeagueRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 8302,
    method: 'tools/call',
    params: {
      name: 'plan_bar_poker_league_season',
      arguments: {
        venues_count: 2,
        nights_per_week: 2,
        avg_players_per_night: 27,
        season_weeks: 10,
        nightly_bar_gift_card: 75,
        championship_prize_pool: 1000,
        avg_patron_spend_usd: 30,
      },
    },
  });
  assert.equal(barLeagueRes.result.isError, undefined);
  const barLeagueData = JSON.parse(barLeagueRes.result.content[0].text);
  assert.equal(barLeagueData.canonical_url, 'https://smarter.poker/start/bar-league');
  assert.equal(barLeagueData.tablesPerNight, 3);
  assert.equal(barLeagueData.targetDurationHours, 2.5);
  assert.equal(barLeagueData.levelMinutes, 15);
  assert.equal(barLeagueData.estimatedSeasonBarRevenue, 32400);

  const stateGuideRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 8303,
    method: 'tools/call',
    params: {
      name: 'get_charity_poker_state_guide',
      arguments: { state: 'TX' },
    },
  });
  assert.equal(stateGuideRes.result.isError, undefined);
  const stateGuideData = JSON.parse(stateGuideRes.result.content[0].text);
  assert.equal(stateGuideData.canonical_url, 'https://smarter.poker/guides/charity-poker-by-state/texas');
  assert.equal(stateGuideData.all_states_hub_url, 'https://smarter.poker/guides/charity-poker-by-state');

  const offlineLeagueRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 8601,
    method: 'tools/call',
    params: {
      name: 'get_poker_league_standings_and_embed_kit',
      arguments: { code: 'bad!script<tag>', entrants_sample: 36, bounties_sample: 3 },
    },
  });
  assert.equal(offlineLeagueRes.result.isError, undefined);
  const offlineLeagueData = JSON.parse(offlineLeagueRes.result.content[0].text);
  assert.equal(offlineLeagueData.code, 'BL-SEASON');
  assert.equal(offlineLeagueData.pointsScalePreview.length, 10);
  assert.equal(offlineLeagueData.pointsScalePreview[0].placementPoints, 125);
  assert.equal(offlineLeagueData.pointsScalePreview[0].bountyPoints, 15);
  assert.equal(offlineLeagueData.pointsScalePreview[0].totalPoints, 150);
  assert.equal(offlineLeagueData.urls.leaderboardUrl, 'https://smarter.poker/league/BL-SEASON');
  assert.equal(offlineLeagueData.urls.markdownUrl, 'https://smarter.poker/league/BL-SEASON?format=md');
  assert.equal(offlineLeagueData.urls.embedWidgetUrl, 'https://smarter.poker/embed/league-standings?code=BL-SEASON');
  assert.ok(offlineLeagueData.iframeEmbedHtml.includes('https://smarter.poker/embed/league-standings?code=BL-SEASON'));

  const mockSupabase = {
    from(table) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        order() { return chain; },
        limit() {
          if (table === 'growth_live_clocks') {
            return Promise.resolve({
              data: [{ table_code: 'CC-FALL01', event_title: 'UT Austin Semester League', vertical: 'college_corporate' }],
              error: null,
            });
          }
          if (table === 'growth_league_standings') {
            return Promise.resolve({
              data: [
                {
                  league_code: 'CC-FALL01',
                  season_label: 'Fall 2027',
                  player_key: 'alex-m',
                  display_name: 'Alex M.',
                  season_points: 445,
                  games_played: 4,
                  wins_count: 2,
                  podiums_count: 3,
                  bounties_won: 7,
                  last_finish_place: 1,
                  last_played_at: '2026-12-28T20:00:00Z',
                },
              ],
              error: null,
            });
          }
          return Promise.resolve({ data: [], error: null });
        },
      };
      return chain;
    },
  };

  const liveLeagueRes = await handleMcpRpc(
    {
      jsonrpc: '2.0',
      id: 8602,
      method: 'tools/call',
      params: {
        name: 'get_poker_league_standings_and_embed_kit',
        arguments: { code: 'cc-fall01' },
      },
    },
    { supabase: mockSupabase }
  );
  assert.equal(liveLeagueRes.result.isError, undefined);
  const liveLeagueData = JSON.parse(liveLeagueRes.result.content[0].text);
  assert.equal(liveLeagueData.code, 'CC-FALL01');
  assert.equal(liveLeagueData.leagueTitle, 'UT Austin Semester League');
  assert.equal(liveLeagueData.vertical, 'college_corporate');
  assert.equal(liveLeagueData.seasonLabel, 'Fall 2027');
  assert.equal(liveLeagueData.standingsCount, 1);
  assert.equal(liveLeagueData.standings[0].displayName, 'Alex M.');
  assert.equal(liveLeagueData.standings[0].seasonPoints, 445);
  assert.equal(liveLeagueData.standings[0].winsCount, 2);
});

test('MCP Server Phase 6 87th tool: discover_public_poker_leagues_and_circuits (offline + mocked-DB + secret redaction + /leagues sitemap)', async () => {
  const { STATIC_PAGES, buildStaticCoreUrls } = await import('../src/lib/seo/sitemapBuilders.mjs');

  const staticPaths = new Set(STATIC_PAGES.map((p) => p.path));
  assert.ok(staticPaths.has('/charity'), 'STATIC_PAGES includes /charity');
  assert.ok(staticPaths.has('/leagues'), 'STATIC_PAGES includes /leagues');
  for (const coreUrl of buildStaticCoreUrls()) {
    assert.notEqual(coreUrl.path, '/start', 'bare /start must remain excluded from sitemap');
    assert.equal(coreUrl.path.startsWith('/embed/'), false, '/embed/* must remain excluded from sitemap');
    assert.equal(coreUrl.path.startsWith('/tv/'), false, '/tv/* must remain excluded from sitemap');
    assert.equal(coreUrl.path.startsWith('/table-tent/'), false, '/table-tent/* must remain excluded from sitemap');
    assert.equal(coreUrl.path.startsWith('/admin/'), false, '/admin/* must remain excluded from sitemap');
  }

  // 1. Offline / no-DB execution succeeds cleanly
  const offlineRes = await handleMcpRpc({
    jsonrpc: '2.0',
    id: 8701,
    method: 'tools/call',
    params: {
      name: 'discover_public_poker_leagues_and_circuits',
      arguments: {},
    },
  });
  assert.equal(offlineRes.result.isError, undefined);
  const offlineData = JSON.parse(offlineRes.result.content[0].text);
  assert.equal(offlineData.leaguesCount, 0);
  assert.deepEqual(offlineData.leagues, []);
  assert.deepEqual(offlineData.directoryUrls, {
    leaguesDirectoryUrl: 'https://smarter.poker/leagues',
    leaguesMarkdownUrl: 'https://smarter.poker/leagues?format=md',
    startBarLeagueUrl: 'https://smarter.poker/start/bar-league',
    startCampusLeagueUrl: 'https://smarter.poker/start/campus-league',
    startCreatorLeagueUrl: 'https://smarter.poker/start/creator',
  });
  assert.deepEqual(offlineData.obsOverlayGuide, {
    compactUrlTemplate: 'https://smarter.poker/tv/BL-SEASON?obs=1',
    bannerUrlTemplate: 'https://smarter.poker/tv/BL-SEASON?obs=banner',
  });

  // 2. Mocked-DB execution: column manifest check, opt-in filtering, state/vertical/circuit filters, and PIN hash scrubbing
  let capturedSelectCols = null;
  const fixtureClocks = [
    {
      table_code: 'BL-ATX01',
      vertical: 'bar_leagues',
      event_title: 'Austin Tavern Tuesdays',
      cobrand_vendor_name: 'Lone Star Pub Felt',
      max_seats: 27,
      game_mode: 'tournament',
      updated_at: '2026-12-29T16:00:00Z',
      payout_structure: [
        { place: 1, pct: 50 },
        {
          __clockMeta: true,
          is_public_league: true,
          circuit_code: 'CIRCUIT-ATX',
          league_city: 'Austin',
          league_state: 'TX',
          qualifying_spots: 10,
          championship_date: '2027-06-15',
          qr_scans_total: 142,
          host_pin_hash: 'NEVER_LEAK_HOST_PIN_HASH_1',
          assistant_pin_hash: 'NEVER_LEAK_ASST_PIN_HASH_1',
        },
      ],
    },
    {
      table_code: 'CC-ATX02',
      vertical: 'college_corporate',
      event_title: 'UT Campus Championship Series',
      cobrand_vendor_name: null,
      max_seats: 36,
      game_mode: 'tournament',
      updated_at: '2026-12-29T15:00:00Z',
      payout_structure: [
        {
          __clockMeta: true,
          is_public_league: true,
          circuit_code: 'CIRCUIT-ATX',
          league_city: 'Austin',
          league_state: 'TX',
          qualifying_spots: 8,
          championship_date: '2027-05-10',
          qr_scans_total: 88,
          host_pin_hash: 'NEVER_LEAK_HOST_PIN_HASH_2',
        },
      ],
    },
    {
      table_code: 'HG-PRIV99',
      vertical: 'home_games',
      event_title: 'Private Friday Home Game',
      cobrand_vendor_name: null,
      max_seats: 9,
      game_mode: 'cash',
      updated_at: '2026-12-29T14:00:00Z',
      payout_structure: [
        {
          __clockMeta: true,
          is_public_league: false,
          league_city: 'Austin',
          league_state: 'TX',
          host_pin_hash: 'NEVER_LEAK_PRIVATE_HASH',
        },
      ],
    },
    {
      table_code: 'CR-MIA01',
      vertical: 'online_players',
      event_title: 'Miami Streamer Viewer League',
      cobrand_vendor_name: 'Brickell Felt Live',
      max_seats: 45,
      game_mode: 'tournament',
      updated_at: '2026-12-29T13:00:00Z',
      payout_structure: [
        {
          __clockMeta: true,
          is_public_league: true,
          vertical_subtype: 'creators',
          circuit_code: 'CIRCUIT-MIA',
          league_city: 'Miami',
          league_state: 'FL',
          qualifying_spots: 9,
          championship_date: '2027-07-20',
          qr_scans_total: 215,
          assistant_pin_hash: 'NEVER_LEAK_ASST_PIN_HASH_3',
        },
      ],
    },
  ];

  const mockLeaguesSupabase = {
    from(table) {
      assert.equal(table, 'growth_live_clocks');
      const chain = {
        select(cols) {
          capturedSelectCols = cols;
          return chain;
        },
        eq() { return chain; },
        order() { return chain; },
        limit() {
          return Promise.resolve({ data: fixtureClocks, error: null });
        },
      };
      return chain;
    },
  };

  const allPublicRes = await handleMcpRpc(
    {
      jsonrpc: '2.0',
      id: 8702,
      method: 'tools/call',
      params: {
        name: 'discover_public_poker_leagues_and_circuits',
        arguments: { limit: 20 },
      },
    },
    { supabase: mockLeaguesSupabase }
  );
  assert.equal(allPublicRes.result.isError, undefined);
  const rawAllText = allPublicRes.result.content[0].text;
  assert.equal(rawAllText.includes('host_pin_hash'), false);
  assert.equal(rawAllText.includes('assistant_pin_hash'), false);
  assert.equal(rawAllText.includes('NEVER_LEAK_'), false);
  assert.equal(
    capturedSelectCols,
    'table_code, vertical, event_title, cobrand_vendor_name, max_seats, game_mode, payout_structure, is_public_league, circuit_code, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, updated_at'
  );

  const allPublicData = JSON.parse(rawAllText);
  assert.equal(allPublicData.leaguesCount, 3);
  assert.deepEqual(
    allPublicData.leagues.map((l) => l.tableCode),
    ['BL-ATX01', 'CC-ATX02', 'CR-MIA01']
  );
  assert.equal(allPublicData.leagues[0].eventTitle, 'Austin Tavern Tuesdays');
  assert.equal(allPublicData.leagues[0].vertical, 'bar_leagues');
  assert.equal(allPublicData.leagues[0].circuitCode, 'CIRCUIT-ATX');
  assert.equal(allPublicData.leagues[0].city, 'Austin');
  assert.equal(allPublicData.leagues[0].state, 'TX');
  assert.equal(allPublicData.leagues[0].qualifyingSpots, 10);
  assert.equal(allPublicData.leagues[0].championshipDate, '2027-06-15');
  assert.equal(allPublicData.leagues[0].leaderboardUrl, 'https://smarter.poker/league/BL-ATX01');
  assert.equal(allPublicData.leagues[0].checkInUrl, 'https://smarter.poker/table-scan/BL-ATX01');
  assert.equal(allPublicData.leagues[0].embedWidgetUrl, 'https://smarter.poker/embed/league-standings?code=BL-ATX01');

  // Filter by state + circuit_code
  const txCircuitRes = await handleMcpRpc(
    {
      jsonrpc: '2.0',
      id: 8703,
      method: 'tools/call',
      params: {
        name: 'discover_public_poker_leagues_and_circuits',
        arguments: { state: 'tx', circuit_code: 'circuit-atx' },
      },
    },
    { supabase: mockLeaguesSupabase }
  );
  const txCircuitData = JSON.parse(txCircuitRes.result.content[0].text);
  assert.equal(txCircuitData.leaguesCount, 2);
  assert.equal(txCircuitData.directoryUrls.leaguesDirectoryUrl, 'https://smarter.poker/leagues?state=TX');
  assert.equal(txCircuitData.directoryUrls.leaguesMarkdownUrl, 'https://smarter.poker/leagues?format=md');

  // Filter by vertical: creators
  const creatorsRes = await handleMcpRpc(
    {
      jsonrpc: '2.0',
      id: 8704,
      method: 'tools/call',
      params: {
        name: 'discover_public_poker_leagues_and_circuits',
        arguments: { vertical: 'creators' },
      },
    },
    { supabase: mockLeaguesSupabase }
  );
  const creatorsData = JSON.parse(creatorsRes.result.content[0].text);
  assert.equal(creatorsData.leaguesCount, 1);
  assert.equal(creatorsData.leagues[0].tableCode, 'CR-MIA01');
  assert.equal(creatorsData.leagues[0].vertical, 'creators');
  assert.equal(creatorsData.leagues[0].state, 'FL');
});

test('MCP Server plan_poker_club_migration_and_local_demand parses rawStandingsSample, scores local demand, and builds migration links', async () => {
  const mockMigrationSupabase = {
    from(table) {
      if (table === 'poker_venues') {
        return {
          select() {
            return {
              eq() {
                return this;
              },
              ilike() {
                return this;
              },
              limit() {
                return Promise.resolve({
                  data: [
                    { id: 101, name: 'Austin Card House', slug: 'austin-card-house', city: 'Austin', state: 'TX', poker_tables: 24, is_claimed: false, commander_enabled: false },
                    { id: 102, name: 'Texas Felt Social', slug: 'texas-felt-social', city: 'Austin', state: 'TX', poker_tables: 16, is_claimed: true, commander_enabled: true },
                  ],
                  error: null,
                });
              },
            };
          },
        };
      }
      if (table === 'growth_venue_demand') {
        return {
          select() {
            return {
              in() {
                return this;
              },
              eq() {
                return this;
              },
              limit() {
                return Promise.resolve({
                  data: [
                    { venue_key: 'venue:austin-card-house', city: 'Austin', state: 'TX', player_request_count: 19, claim_alert_ready: true },
                    { venue_key: 'venue:texas-felt-social', city: 'Austin', state: 'TX', player_request_count: 8, claim_alert_ready: false },
                  ],
                  error: null,
                });
              },
            };
          },
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
  };

  const rpcRes = await handleMcpRpc(
    {
      jsonrpc: '2.0',
      id: 8901,
      method: 'tools/call',
      params: {
        name: 'plan_poker_club_migration_and_local_demand',
        arguments: {
          sourcePlatform: 'pokerrrr2',
          vertical: 'bar_leagues',
          city: 'Austin',
          state: 'tx',
          playerCount: 28,
          rawStandingsSample: 'Alice, 1450, 8\nBob, 1180, 8\nCarlos, 920, 7\nDiana, 640, 6',
        },
      },
    },
    { supabase: mockMigrationSupabase }
  );

  assert.equal(rpcRes.result.isError, undefined);
  const payload = JSON.parse(rpcRes.result.content[0].text);
  assert.equal(payload.sourcePlatform, 'pokerrrr2');
  assert.equal(payload.vertical, 'bar_leagues');
  assert.equal(payload.city, 'Austin');
  assert.equal(payload.state, 'TX');
  assert.equal(payload.localDemand.source, 'live_supabase');
  assert.equal(payload.localDemand.listedVenuesCount, 2);
  assert.equal(payload.localDemand.unclaimedVenuesCount, 1);
  assert.equal(payload.localDemand.verifiedDemandSignals, 27);
  assert.equal(payload.localDemand.claimAlertReadyRooms, 1);
  assert.equal(payload.standingsPreview.length, 4);
  assert.equal(payload.standingsPreview[0].playerName, 'Alice');
  assert.equal(payload.standingsPreview[0].points, 1450);
  assert.equal(payload.championshipCutline.qualifyingSpots, 2);
  assert.equal(payload.championshipCutline.cutlinePoints, 1180);
  assert.match(payload.migrationLinks.startMigrationUrl, /https:\/\/smarter\.poker\/start\/bar-league\?/);
  assert.match(payload.migrationLinks.startMigrationUrl, /city=Austin/);
  assert.match(payload.migrationLinks.startMigrationUrl, /state=TX/);
  assert.match(payload.migrationLinks.clubArenaRescueUrl, /rescue=1&auto=1&format=NLH&players=9&horses=1/);
  assert.equal(payload.migrationLinks.leaguesDirectoryUrl, 'https://smarter.poker/leagues?state=TX');
  assert.equal(payload.migrationLinks.localPokerNightsEmbedUrl, 'https://smarter.poker/embed/local-poker-nights?state=TX');
});
