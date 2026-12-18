/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  INTERACTIVE POKER HAND HISTORY FORMATTER & SHARE GENERATOR (/tools/hand-converter)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Formats live and online poker hand histories into Instant Reddit Markdown (with
 * suit symbols ♠️ ♥️ ♦️ ♣️ and attribution), Discord/X/TwoPlusTwo Copy Format,
 * 1-Click Shareable Permalink, and 1-Click AI Solver Review Prompt.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import r1 from '../../src/components/tools/ToolPagesR1.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderHandConverterMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const GAME_STAKES = [
  '$1/$3 Live NLH',
  '$2/$5 Live NLH',
  '100BB 6-Max Online',
  '$500 MTT',
];

const POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

const HAND_CONVERTER_FAQS = [
  {
    question: 'What Information Should Always Be Included When Sharing A Poker Hand For Review?',
    answer:
      'Always Include The Game Format And Stakes, Exact Effective Stack Size (Of The Shorter Stack Between Hero And Villain), Both Players Positions, Hero Exact Hole Cards With Suits, Street-By-Street Bet Sizes Relative To The Pot, And The Specific Decision Point Where You Want Feedback.',
  },
  {
    question: 'Why Shouldn You Post The Final Showdown Result When Asking For Strategy Feedback?',
    answer:
      'Including Villain Hole Cards Or The River Showdown Outcome Biases Reviewers Toward Results-Oriented Feedback. Stop The Hand History At Your Critical Decision Point So Peers And GTO Solvers Evaluate Your Range Versus Villain Range Objectively.',
  },
  {
    question: 'How Do Suit Symbols Work In The Reddit And Discord Hand Formatter?',
    answer:
      'Type Standard Two-Character Card Shorthand Such As As Ks Or Qh Jd 4s, And The Smarter.Poker Hand Converter Automatically Renders Rich Suit Symbols (♠️ ♥️ ♦️ ♣️) For Instant Readability On Reddit, Discord, X, And TwoPlusTwo.',
  },
];

function formatCardsWithSuits(raw) {
  return String(raw || '')
    .trim()
    .replace(/\b([AKQJT2-9]|10)([shdc])\b/gi, (_, r, s) => {
      const suitMap = { s: '♠️', h: '♥️', d: '♦️', c: '♣️' };
      return `${r.toUpperCase()}${suitMap[s.toLowerCase()] || s}`;
    });
}

export default function HandConverterPage() {
  const router = useRouter();
  const [stakes, setStakes] = useState('$2/$5 Live NLH');
  const [effectiveStack, setEffectiveStack] = useState('100BB ($500)');
  const [heroPos, setHeroPos] = useState('BTN');
  const [villainPos, setVillainPos] = useState('BB');
  const [heroCards, setHeroCards] = useState('As Ks');
  const [preflopAction, setPreflopAction] = useState('Hero Opens To $15 On BTN, Villain Calls In BB ($32 Pot)');
  const [flopBoard, setFlopBoard] = useState('Qh Jd 4s');
  const [flopAction, setFlopAction] = useState('Villain Checks, Hero C-Bets $15, Villain Calls ($62 Pot)');
  const [turnCard, setTurnCard] = useState('Ts');
  const [turnAction, setTurnAction] = useState('Villain Checks, Hero Bets $45, Villain Calls ($152 Pot)');
  const [riverCard, setRiverCard] = useState('2d');
  const [riverAction, setRiverAction] = useState('Villain Checks, Hero All-In For $425 Effective');
  const [question, setQuestion] = useState('Is This Turn Barrel Sizing Optimal Or Should Hero Overbet Turn With Nut Straight + Royal Redraw?');

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedReddit, setCopiedReddit] = useState(false);
  const [copiedDiscord, setCopiedDiscord] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.push('/search');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router]);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.stakes) setStakes(String(q.stakes));
    if (q.stack) setEffectiveStack(String(q.stack));
    if (q.hero && POSITIONS.includes(String(q.hero).toUpperCase())) setHeroPos(String(q.hero).toUpperCase());
    if (q.villain && POSITIONS.includes(String(q.villain).toUpperCase())) setVillainPos(String(q.villain).toUpperCase());
    if (q.cards) setHeroCards(String(q.cards));
    if (q.flop) setFlopBoard(String(q.flop));
    if (q.turn) setTurnCard(String(q.turn));
    if (q.river) setRiverCard(String(q.river));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    stakes,
    stack: effectiveStack,
    hero: heroPos,
    villain: villainPos,
    cards: heroCards,
    flop: flopBoard,
  });

  const outputs = useMemo(() => {
    const prettyHeroCards = formatCardsWithSuits(heroCards);
    const prettyFlop = formatCardsWithSuits(flopBoard);
    const prettyTurn = formatCardsWithSuits(turnCard);
    const prettyRiver = formatCardsWithSuits(riverCard);

    const sharePath = `/tools/hand-converter?stakes=${encodeURIComponent(stakes)}&stack=${encodeURIComponent(effectiveStack)}&hero=${encodeURIComponent(heroPos)}&villain=${encodeURIComponent(villainPos)}&cards=${encodeURIComponent(heroCards)}&flop=${encodeURIComponent(flopBoard)}&turn=${encodeURIComponent(turnCard)}&river=${encodeURIComponent(riverCard)}`;
    const fullShareUrl = `https://smarter.poker${sharePath}`;

    const redditMarkdown = [
      `**Game & Stakes:** ${stakes} | **Effective Stack:** ${effectiveStack}`,
      `**Hero (${heroPos}):** ${prettyHeroCards} vs **Villain (${villainPos})**`,
      '',
      `- **Preflop:** ${preflopAction}`,
      `- **Flop (${prettyFlop}):** ${flopAction}`,
      `- **Turn (${prettyTurn}):** ${turnAction}`,
      `- **River (${prettyRiver}):** ${riverAction}`,
      '',
      `**Analysis Focus:** ${question}`,
      `*Formatted via [Smarter.Poker Hand Converter](${fullShareUrl})*`,
    ].join('\n');

    const discordFormat = [
      `🃏 **SMARTER.POKER HAND SPOT** | ${stakes} (${effectiveStack})`,
      `Hero (${heroPos}): ${prettyHeroCards} vs Villain (${villainPos})`,
      `Preflop: ${preflopAction}`,
      `Flop [${prettyFlop}]: ${flopAction}`,
      `Turn [${prettyTurn}]: ${turnAction}`,
      `River [${prettyRiver}]: ${riverAction}`,
      `❓ Question: ${question}`,
      `🔗 ${fullShareUrl}`,
    ].join('\n');

    const solverPrompt = [
      `Perform A Street-By-Street GTO Solver Review Of This Poker Hand:`,
      `- Format & Stakes: ${stakes} (Effective Stack: ${effectiveStack})`,
      `- Matchup: Hero (${heroPos}) Holding ${prettyHeroCards} Vs Villain (${villainPos})`,
      `- Preflop Action: ${preflopAction}`,
      `- Flop (${prettyFlop}): ${flopAction}`,
      `- Turn (${prettyTurn}): ${turnAction}`,
      `- River (${prettyRiver}): ${riverAction}`,
      `- Key Question: ${question}`,
      `Evaluate Range Advantage, Nut Advantage, Optimal Bet Sizing (% Of Pot), And Minimum Defense Frequency (MDF) Using https://smarter.poker/tools Reference Benchmarks.`,
    ].join('\n');

    return {
      prettyHeroCards,
      prettyFlop,
      prettyTurn,
      prettyRiver,
      fullShareUrl,
      redditMarkdown,
      discordFormat,
      solverPrompt,
    };
  }, [stakes, effectiveStack, heroPos, villainPos, heroCards, preflopAction, flopBoard, flopAction, turnCard, turnAction, riverCard, riverAction, question]);

  const copyText = (text, setter) => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    navigator.clipboard.writeText(text);
    setter(true);
    setTimeout(() => setter(false), 2500);
  };

  const canonicalPath = '/tools/hand-converter';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Interactive Poker Hand History Formatter & Share Card Generator';
  const pageDesc =
    'Format Live And Online Poker Hands Into Suit-Symbol Reddit Markdown, Discord/X Share Cards, Permalinks, And ChatGPT/Claude GTO Solver Prompts.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Hand History Formatter & Share Generator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Poker Hand History Formatter', canonicalPath],
      ],
      faqs: HAND_CONVERTER_FAQS,
      howTo: {
        name: 'How To Format And Share A Poker Hand History For Review',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Game Stakes, Effective Stack, Positions, And Hero Hole Cards',
            text: 'Select Your Game Format, Input Effective Stack Depth, Choose Hero And Villain Positions, And Enter Hole Cards Like As Ks.',
          },
          {
            name: 'Input Street-By-Street Board Cards And Betting Actions',
            text: 'Fill In Preflop, Flop, Turn, And River Cards And Actions Along With Your Key Analysis Question.',
          },
          {
            name: 'Copy Reddit Markdown, Discord Card, Or AI Solver Prompt',
            text: 'Use The 1-Click Copy Buttons To Share Formatted Suit-Symbol Markdown Or Launch An AI Solver Review.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> Convert Raw Live Or Online Hand Notes Into Clean, Suit-Symbol <strong>Reddit Markdown</strong>, <strong>Discord &amp; X Share Cards</strong>, <strong>Deep-Link Permalinks</strong>, And <strong>ChatGPT / Claude Solver Review Prompts</strong> In Seconds.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Poker Hand History Formatter And Converter"
        description="Format Live And Online Poker Hands Into Suit-Symbol Reddit Markdown, Discord/X Share Cards, Permalinks, And ChatGPT/Claude GTO Solver Prompts."
        canonical="/tools/hand-converter"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="hand-converter"
        crumb="Poker Hand History Formatter"
        heading="Interactive Poker Hand History Formatter & Share Card Generator"
        helpAnswer={directAnswer}
        faqs={HAND_CONVERTER_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className="sd-tool-actions">
              <Link href="/search" className={'sd-button ' + r1.inlineAction}>
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Poker Hand History Formatter And Converter"
            toolPath={canonicalPath}
            summaryText={`${stakes} (${effectiveStack}): Hero (${heroPos}) ${outputs.prettyHeroCards} Vs Villain (${villainPos}) On [${outputs.prettyFlop}] [${outputs.prettyTurn}] [${outputs.prettyRiver}]`}
            presets={[
              { id: 'ak_royal_redraw', label: 'BTN Vs BB: As Ks Turn Nut Straight + Royal Redraw', stakes: '$2/$5 Live NLH', stack: '100BB ($500)', hero: 'BTN', villain: 'BB', cards: 'As Ks', flop: 'Qh Jd 4s', turn: 'Ts', river: '2d' },
              { id: '3bp_overpair', label: 'CO Vs BTN 3-Bet Pot: Qc Qd On Low Connected 8h 7h 5c', stakes: '100BB 6-Max Online', stack: '100BB', hero: 'CO', villain: 'BTN', cards: 'Qc Qd', flop: '8h 7h 5c', turn: '2s', river: 'Kc' },
              { id: 'mtt_icm_spot', label: 'Final Table Bubble: Ah Qh Facing 22BB Jam', stakes: '$500 MTT', stack: '24BB', hero: 'CO', villain: 'BTN', cards: 'Ah Qh', flop: 'Kh Tc 3h', turn: '9s', river: 'Jh' },
            ]}
            onSelectPreset={(p) => {
              setStakes(p.stakes);
              setEffectiveStack(p.stack);
              setHeroPos(p.hero);
              setVillainPos(p.villain);
              setHeroCards(p.cards);
              setFlopBoard(p.flop);
              setTurnCard(p.turn);
              setRiverCard(p.river);
            }}
          />
        )}

        <section
          aria-label="Interactive Poker Hand History Formatter"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Street-By-Street Hand Spot Builder
            </h2>
            <div className={r1.actionGrid}>
              <button
                type="button"
                onClick={() => copyText(outputs.fullShareUrl, setCopiedLink)}
                className="sd-button sd-primary"
                data-state={copiedLink ? 'done' : undefined}
              >
                {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
              </button>
              <button
                type="button"
                onClick={() => copyText(outputs.solverPrompt, setCopiedPrompt)}
                className="sd-button"
                data-state={copiedPrompt ? 'done' : undefined}
              >
                {copiedPrompt ? 'Copied Solver Prompt!' : 'Copy Prompt For ChatGPT / Claude Solver Review'}
              </button>
            </div>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Game Format &amp; Stakes</span>
              <select className="sd-select" value={stakes} onChange={(e) => setStakes(e.target.value)}>
                {GAME_STAKES.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Effective Stack (BB Or $)</span>
              <input className="sd-input" type="text" value={effectiveStack} onChange={(e) => setEffectiveStack(e.target.value)} />
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Hero Position</span>
              <select className="sd-select" value={heroPos} onChange={(e) => setHeroPos(e.target.value)}>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    Hero In {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Villain Position</span>
              <select className="sd-select" value={villainPos} onChange={(e) => setVillainPos(e.target.value)}>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    Villain In {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Hero Hole Cards (E.G. As Ks)</span>
              <input className="sd-input" type="text" value={heroCards} onChange={(e) => setHeroCards(e.target.value)} />
            </label>
          </div>

          <div className={'sd-tool-fields ' + r1.streetFields}>
            <label className="sd-field">
              <span className="sd-field-label">Preflop Action</span>
              <input className="sd-input" type="text" value={preflopAction} onChange={(e) => setPreflopAction(e.target.value)} />
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Flop Board (E.G. Qh Jd 4s) &amp; Flop Action</span>
              <span className={r1.pairRow + ' ' + r1.pairWide}>
                <input className="sd-input" type="text" value={flopBoard} onChange={(e) => setFlopBoard(e.target.value)} />
                <input className="sd-input" type="text" value={flopAction} onChange={(e) => setFlopAction(e.target.value)} />
              </span>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">Turn Card &amp; Turn Action</span>
              <span className={r1.pairRow}>
                <input className="sd-input" type="text" value={turnCard} onChange={(e) => setTurnCard(e.target.value)} />
                <input className="sd-input" type="text" value={turnAction} onChange={(e) => setTurnAction(e.target.value)} />
              </span>
            </label>
            <label className="sd-field">
              <span className="sd-field-label">River Card &amp; River Action</span>
              <span className={r1.pairRow}>
                <input className="sd-input" type="text" value={riverCard} onChange={(e) => setRiverCard(e.target.value)} />
                <input className="sd-input" type="text" value={riverAction} onChange={(e) => setRiverAction(e.target.value)} />
              </span>
            </label>
          </div>

          <label className="sd-field">
            <span className="sd-field-label">Strategic Question / Focus For Analysis</span>
            <input className="sd-input" type="text" value={question} onChange={(e) => setQuestion(e.target.value)} />
          </label>

          {/* Formatted Output Panels */}
          <div className={r1.outputGrid}>
            <div className={r1.output}>
              <div className={r1.outputHead}>
                <span className={r1.outputTitle}>
                  Instant Reddit Markdown Format
                </span>
                <button
                  type="button"
                  onClick={() => copyText(outputs.redditMarkdown, setCopiedReddit)}
                  className="sd-button sd-primary"
                  data-state={copiedReddit ? 'done' : undefined}
                >
                  {copiedReddit ? 'Copied Reddit Markdown!' : 'Copy Reddit Format'}
                </button>
              </div>
              <pre className={r1.outputText}>
                {outputs.redditMarkdown}
              </pre>
            </div>

            <div className={r1.output}>
              <div className={r1.outputHead}>
                <span className={r1.outputTitle}>
                  Instant Discord / X / TwoPlusTwo Format
                </span>
                <button
                  type="button"
                  onClick={() => copyText(outputs.discordFormat, setCopiedDiscord)}
                  className="sd-button"
                  data-state={copiedDiscord ? 'done' : undefined}
                >
                  {copiedDiscord ? 'Copied Discord Card!' : 'Copy Discord / X Format'}
                </button>
              </div>
              <pre className={r1.outputText}>
                {outputs.discordFormat}
              </pre>
            </div>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="hand-converter"
              toolName="Poker Hand History Formatter & Share Card"
              eyebrow="Free Hand Library Cloud Sync"
              title="Save This Formatted Poker Hand History Free"
              description="Store Cleaned Hand Histories, Street Actions & Shareable Study Notes In Your Free Cloud Account."
              ctaLabel="Save Hand History Free"
              summaryText={`${stakes} (${effectiveStack}): Hero (${heroPos}) ${outputs.prettyHeroCards} Vs Villain (${villainPos}) On [${outputs.prettyFlop}] [${outputs.prettyTurn}] [${outputs.prettyRiver}]`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-hand-converter"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Hand Analysis &amp; Equity Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/poker-odds-calculator" className="sd-button sd-primary">
              Multiway Poker Odds &amp; Equity Calculator
            </Link>
            <Link href="/tools/board-texture-analyzer" className="sd-button">
              Flop Board Texture &amp; C-Bet Analyzer
            </Link>
            <Link href="/tools/pot-odds-calculator" className="sd-button">
              Pot Odds &amp; MDF Calculator
            </Link>
            <Link href="/tools/who-wins-calculator" className="sd-button">
              What Beats What? Showdown Resolver
            </Link>
            <Link href="/tools" className="sd-button">
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save Formatted Hand Histories & Study Spots Free"
              description="Bookmark Hand Breakdowns, Share With Study Groups, And Drill Similar Spots In 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/hand-converter&src=hand-converter"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/hand-converter"
            />

            <FaqSection faqs={HAND_CONVERTER_FAQS} />

            <CitationBacklinkBox
              title="Poker Hand History Formatter And Converter"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Hand History Formatter"
              badgeValue="Reddit, Discord & AI Solver"
              summary="Interactive Poker Hand History Formatter Generating Suit-Symbol Reddit Markdown, Discord Share Cards, And AI Solver Prompts."
              slug="hand-converter"
            />

            <AiPromptLauncher
              title="Poker Hand History Formatter And Converter"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />
          </>
        )}
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = String(req?.headers?.accept || '');
  if (
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    accept.includes('text/markdown') ||
    req?.url?.includes('format=md')
  ) {
    const md = renderHandConverterMarkdown({
      stakes: query?.stakes,
      hero: query?.hero,
      villain: query?.villain,
      cards: query?.cards,
      flop: query?.flop,
    });
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
