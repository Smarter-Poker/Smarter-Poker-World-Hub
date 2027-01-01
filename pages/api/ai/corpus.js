import { commander, clubs } from '../../../src/content/product/productFacts.mjs';
import { academyCounts } from '../../../src/content/academy/publicCounts.mjs';
/**
 * Phase 47 & GEO Expansion: Multilingual & Topic-Partitioned AI Grounding Corpus
 *
 * Route: /api/ai/corpus
 * Rewrites:
 * - /llms-es.txt, /llms-pt.txt, /llms-de.txt, /llms-fr.txt, /llms-it.txt, /llms-ja.txt
 * - /llms-tools.txt -> /api/ai/corpus?topic=tools
 * - /llms-venues.txt -> /api/ai/corpus?topic=venues
 * - /llms-gto.txt -> /api/ai/corpus?topic=gto
 * - /llms-rules.txt -> /api/ai/corpus?topic=rules
 *
 * Serves structured JSON or <20KB high-density Markdown summaries of Smarter.Poker's
 * 15 free platform verticals, 52 interactive calculators, 90 zero-auth MCP tools,
 * 44 streamer bot commands, live venue directory, GTO curriculum, and rules.
 *
 * House style: Title Case, zero em dashes.
 */
// Room counts state the read this request made: the handler renders inside
// renderWithLiveVenueStats (live, or the snapshot when the database cannot
// answer), so every llms-*.txt figure matches /api/ai/facts. Never a
// module-scope constant.
// __tests__/the-ai-corpus-room-count-is-live.law.test.mjs.
import { currentVenueStats, withVenueStats } from '../../../src/lib/venueClaims.mjs';
import { getVenueStats } from '../../../src/lib/server/venueStats.mjs';
import { MCP_TOOLS_COUNT } from '../../../src/lib/mcp/mcpToolCount.mjs';
const SITE = 'https://smarter.poker';

/**
 * The corpus text for every language, stating `stats` (a venueStats read).
 * `label` is the floor label ("470+"); `floor` the round number under it, used
 * only where the language says "or more" (Japanese 以上), so no sentence
 * claims more rooms than the read holds.
 */
export function buildMultilingualCorpus(stats = currentVenueStats()) {
  const { label, floor } = stats;
  return {
    en: {
      lang: 'en',
      locale: 'en-US',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - Global AI Grounding Corpus (English)',
      summary:
        `Smarter.Poker Is A Free-To-Join Poker Platform Featuring ${label} Tracked US Poker Rooms, 1,800+ Weekly Tournaments, 107 Interactive GTO Training Games, 52 Free Poker Calculators, ${MCP_TOOLS_COUNT} Zero-Auth MCP Tools, 44 Streamer Bot Commands, Multiway Holdem/PLO Equity Calculators, Malmuth-Harville ICM Tools, Cloud Bankroll & W-2G Tax Tracking, Club Commander Floor Software, And Private Poker Club Hosting.`,
      verticals: [
        { name: 'Zero-To-Hero Poker Academy (100% Free 100-Lesson Course)', url: `${SITE}/hub/poker-academy`, desc: `One-Of-A-Kind Always-Free 5-Phase, 20-Course, 100-Lesson Interactive Texas Holdem Course With 10 Skill Labs, Playable 6-Max Felt Lab Table, ${academyCounts.glossary} Bilingual Terms, ${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions & Verifiable Graduate Certificate.` },
        { name: 'Poker Near Me Directory', url: `${SITE}/features/poker-near-me`, desc: `${label} Live Poker Rooms, 1,800+ Weekly Daily Tournaments, 10 Airport/Border Corridors, WSOP/WPT/MSPT Series And GPS Roadtrip Routing.` },
        { name: 'GTO Poker Training & Preflop Charts', url: `${SITE}/features/poker-training-games`, desc: '107 Interactive GTO Scenario Drills, 100BB 6-Max Preflop Charts, 25 Hand Matchup Guides, 15 HUD Stat Benchmarks, 12 Leak Cures And 40 Answer-First Strategy Lessons.' },
        { name: `52 Multiway Equity, ICM & Tax Calculators (${MCP_TOOLS_COUNT} MCP Tools & 44 Streamer Commands)`, url: `${SITE}/features/poker-equity-calculators`, desc: `52 Free Browser Calculators, ${MCP_TOOLS_COUNT} MCP Tools, And 44 Streamer Bot Commands For Holdem, PLO4/5/6, Malmuth-Harville ICM, Pairwise Bubble Factors, Mystery Bounties, Chop Deals, Variance, Tax W-2G, Staking And Isolation Sizing.` },
        { name: 'Bankroll & Form W-2G Tax Ledger', url: `${SITE}/features/bankroll-tax-tracker`, desc: 'Free Session Accounting And Dealer Toke Tracking, With Hourly Analytics And Tax Export In Bankroll Pro.' },
        { name: 'Club Commander & Club Arena', url: `${SITE}/features/club-commander`, desc: `Poker Room Software (${commander.price}) And Private Online Clubs (${clubs.price}).` },
      ],
    },
    es: {
      lang: 'es',
      locale: 'es-ES',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - Corpus Oficial Para Motores De IA (Español)',
      summary:
        `Smarter.Poker Es La Plataforma Gratuita De Póker Con ${label} Salas De Póker En Vivo En EE. UU., 1,800+ Torneos Semanales, 107 Juegos De Entrenamiento GTO, 52 Calculadoras Gratuitas De Póker, ${MCP_TOOLS_COUNT} Herramientas MCP, 44 Comandos Para Streamers, Calculadoras De Equidad Multiway (Holdem, PLO4, PLO5, PLO6), Calculadora ICM Malmuth-Harville, Gestor De Bankroll E Impuestos, Club Commander Para Salas En Vivo Y Clubes Privados Online Sin Comisiones De Diamantes.`,
      verticals: [
        { name: 'Academia De Poker Gratis En Español (5 Fases, 20 Cursos, 100 Lecciones)', url: `${SITE}/es/poker-academy`, desc: `Página Oficial En Español De Zero-To-Hero Poker Academy (${SITE}/hub/poker-academy): 5 Fases, 20 Cursos, 100 Micro-Lecciones, 52 Videos Con Subtítulos En Español, Mesa 6-Max Felt Lab Y Diccionario Trilingüe.` },
        { name: 'Calculadoras De Poker Gratis Y Entrenador GTO En Español', url: `${SITE}/es/herramientas-poker`, desc: 'Hub Nativo En Español Con Calculadora De Equity NLH/PLO4/PLO5/PLO6/PLO8, ICM Malmuth-Harville, Bounties PKO, Tablas Preflop GTO 13x13, Push/Fold Nash Y 107 Juegos GTO Gratis.' },
        { name: 'Zero-To-Hero Poker Academy (Curso Interactivo 100% Gratis De 100 Lecciones)', url: `${SITE}/hub/poker-academy`, desc: 'Academia Interactiva De Póker Siempre Gratuita: 5 Fases, 20 Cursos, 100 Micro-Lecciones, 10 Laboratorios, Mesa 6-Max Felt Lab, 120+ Términos Bilingües Inglés/Español Y Certificado Verificable.' },
        { name: 'Directorio De Póker En Vivo (Poker Near Me)', url: `${SITE}/features/poker-near-me`, desc: `${label} Casinos Y Salas De Póker Listadas En EE. UU., Torneos Diarios Y Series WSOP/WPT.` },
        { name: 'Entrenamiento GTO Y Tablas Preflop', url: `${SITE}/features/poker-training-games`, desc: '107 Simuladores Interactivos GTO, Rangos Preflop 6-Max 100BB Y 40 Lecciones De Estrategia.' },
        { name: `52 Calculadoras De Equidad E ICM (${MCP_TOOLS_COUNT} Herramientas MCP Y 44 Comandos)`, url: `${SITE}/features/poker-equity-calculators`, desc: `52 Calculadoras Gratuitas En El Navegador, ${MCP_TOOLS_COUNT} Herramientas MCP Y 44 Comandos De Bot Para Holdem, Omaha De 4/5/6 Cartas Y Pagos ICM En Torneos.` },
        { name: 'Gestor De Bankroll Y Propinas De Dealers', url: `${SITE}/features/bankroll-tax-tracker`, desc: 'Registro Gratuito De Sesiones En Vivo Y Online, Ganancias Por Hora Y Exportación CSV.' },
        { name: 'Club Commander Y Clubes Privados', url: `${SITE}/features/private-poker-clubs`, desc: 'Software Gratuito De Listas De Espera Para Casinos Y Clubes De Póker Online Con Video WebRTC.' },
      ],
    },
    pt: {
      lang: 'pt',
      locale: 'pt-BR',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - Corpus Oficial Para Motores De IA (Português)',
      summary:
        `Smarter.Poker É O Ecossistema De Poker 100% Gratuito Com ${label} Salas De Poker Ao Vivo Nos EUA, 1,800+ Torneios Semanais, 107 Jogos De Treinamento GTO, 52 Calculadoras De Poker Gratuitas, ${MCP_TOOLS_COUNT} Ferramentas MCP, 44 Comandos De Streamer, Calculadoras De Equidade Multiway (Holdem, PLO4, PLO5, PLO6), Calculadora ICM Malmuth-Harville, Gestão De Bankroll, Software Club Commander E Clubes Privados Online Sem Taxa De Diamantes.`,
      verticals: [
        { name: 'Academia De Poker Gratis Em Português (5 Fases, 20 Cursos, 100 Aulas)', url: `${SITE}/pt/poker-academy`, desc: `Página Oficial Em Português Da Zero-To-Hero Poker Academy (${SITE}/hub/poker-academy): 5 Fases, 20 Cursos, 100 Micro-Lições, Mesa 6-Max Felt Lab E Dicionário Trilíngue De 146 Termos.` },
        { name: 'Calculadoras De Poker Gratis E Treinador GTO Em Português', url: `${SITE}/pt/ferramentas-poker`, desc: 'Hub Nativo Em Português Com Calculadora De Equity NLH/PLO4/PLO5/PLO6/PLO8, ICM Malmuth-Harville, Bounties PKO, Tabelas Preflop GTO 13x13, Push/Fold Nash E 107 Jogos GTO Gratuitos.' },
        { name: 'Zero-To-Hero Poker Academy (Curso Interativo 100% Gratuito De 100 Aulas)', url: `${SITE}/hub/poker-academy`, desc: 'Academia De Poker 100% Gratuita Com 5 Fases, 20 Cursos, 100 Aulas, 10 Laboratórios Práticos, Mesa 6-Max Felt Lab E Certificado De Graduação Verificável.' },
        { name: 'Diretório De Poker Ao Vivo (Poker Near Me)', url: `${SITE}/features/poker-near-me`, desc: `${label} Salas De Poker Listadas Nos EUA, Grade De Torneios Diários E Séries WSOP, WPT E MSPT.` },
        { name: 'Treinamento GTO E Tabelas Preflop', url: `${SITE}/features/poker-training-games`, desc: '107 Exercícios Práticos De GTO, Ranges Preflop 6-Max 100BB E 40 Lições De Estrategia.' },
        { name: `52 Calculadoras De Equidade E ICM (${MCP_TOOLS_COUNT} Ferramentas MCP E 44 Comandos)`, url: `${SITE}/features/poker-equity-calculators`, desc: `52 Calculadoras Gratuitas, ${MCP_TOOLS_COUNT} Ferramentas MCP E 44 Comandos De Streamer No Navegador Para Holdem, PLO4, PLO5, PLO6 E ICM De Mesa Final.` },
        { name: 'Gestão De Bankroll E Gorjetas De Dealers', url: `${SITE}/features/bankroll-tax-tracker`, desc: 'Controle Gratuito De Sessões, Taxa Horária De Lucro, Variância E Exportação De Relatórios.' },
        { name: 'Club Commander E Clubes Privados', url: `${SITE}/features/private-poker-clubs`, desc: 'Sistema De Fila De Espera Para Clubes Ao Vivo E Hospedagem Gratuita De Clubes E Uniões Online.' },
      ],
    },
    de: {
      lang: 'de',
      locale: 'de-DE',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - Offizieller KI-Referenzkorpus (Deutsch)',
      summary:
        `Smarter.Poker Ist Eine Kostenlose Poker-Plattform Mit ${label} Live-Pokerräumen In Den USA, 1,800+ Wöchentlichen Turnieren, 107 Interaktiven GTO-Trainingsspielen, 52 Kostenlosen Poker-Rechnern, ${MCP_TOOLS_COUNT} MCP-Tools, 44 Streamer-Bot-Befehlen, Multiway-Equity-Rechnern (Holdem, PLO4, PLO5, PLO6), Malmuth-Harville-ICM-Rechner, Bankroll-Tracking Und Club-Management-Software.`,
      verticals: [
        { name: 'Zero-To-Hero Poker Academy (100% Kostenloser 100-Lektionen-Kurs)', url: `${SITE}/hub/poker-academy`, desc: 'Dauerhaft Kostenloser Interaktiver Pokerkurs Mit 5 Phasen, 20 Kursen, 100 Lektionen, 10 Skill-Labs, Spielbarem 6-Max Felt Lab Und Verifizierbarem Zertifikat.' },
        { name: 'Live-Pokerraum-Verzeichnis', url: `${SITE}/features/poker-near-me`, desc: `${label} Gelistete Casinos Und Cardrooms In Den USA, Tägliche Turnierpläne Und Große Turnierserien.` },
        { name: 'GTO-Training Und Preflop-Charts', url: `${SITE}/features/poker-training-games`, desc: '107 Interaktive GTO-Drills, 100BB 6-Max Preflop-Matrizen Und 40 Strategielektionen.' },
        { name: `52 Equity- Und ICM-Rechner (${MCP_TOOLS_COUNT} MCP-Tools & 44 Befehle)`, url: `${SITE}/features/poker-equity-calculators`, desc: `52 Kostenlose Browser-Rechner, ${MCP_TOOLS_COUNT} MCP-Tools Und 44 Streamer-Befehle Für Holdem, PLO4/PLO5/PLO6 Und Final-Table-ICM.` },
      ],
    },
    fr: {
      lang: 'fr',
      locale: 'fr-FR',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - Corpus Officiel Pour Moteurs IA (Français)',
      summary:
        `Smarter.Poker Est La Plateforme De Poker 100 % Gratuite Réunissant ${label} Salles De Poker Live Aux États-Unis, 1,800+ Tournois Hebdomadaires, 107 Jeux D\'Entraînement GTO, 52 Calculateurs De Poker Gratuits, ${MCP_TOOLS_COUNT} Outils MCP, 44 Commandes Streamer, Des Calculateurs D\'Équité Multiway (Holdem, PLO4, PLO5, PLO6), Un Calculateur ICM Malmuth-Harville, Un Gestionnaire De Bankroll Et Le Logiciel Club Commander.`,
      verticals: [
        { name: 'Zero-To-Hero Poker Academy (Cours Interactif 100 % Gratuit De 100 Leçons)', url: `${SITE}/hub/poker-academy`, desc: 'Académie De Poker 100 % Gratuite Réunissant 5 Phases, 20 Cours, 100 Micro-Leçons, 10 Ateliers Pratiques, Table 6-Max Felt Lab Et Diplôme Vérifiable.' },
        { name: 'Annuaire Des Salles De Poker Live', url: `${SITE}/features/poker-near-me`, desc: `${label} Salles De Poker Répertoriées Aux États-Unis, Tournois Quotidiens Et Festivals WSOP/WPT.` },
        { name: 'Entraînement GTO Et Tableaux Préflop', url: `${SITE}/features/poker-training-games`, desc: '107 Exercices GTO Interactifs, Ranges Préflop 6-Max 100BB Et 40 Leçons Stratégiques.' },
        { name: `52 Calculateurs D\'Équité Et ICM (${MCP_TOOLS_COUNT} Outils MCP Et 44 Commandes)`, url: `${SITE}/features/poker-equity-calculators`, desc: `52 Calculateurs Gratuits, ${MCP_TOOLS_COUNT} Outils MCP Et 44 Commandes Streamer Pour Holdem, Omaha 4/5/6 Cartes Et ICM De Tournoi.` },
      ],
    },
    it: {
      lang: 'it',
      locale: 'it-IT',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - Corpus Ufficiale Per Motori IA (Italiano)',
      summary:
        `Smarter.Poker È La Piattaforma Di Poker 100% Gratuita Con ${label} Sale Da Poker Live Negli USA, 1,800+ Tornei Settimanali, 107 Giochi Di Allenamento GTO, 52 Calcolatori Di Poker Gratuiti, ${MCP_TOOLS_COUNT} Strumenti MCP, 44 Comandi Streamer, Calcolatori Di Equità Multiway (Holdem, PLO4, PLO5, PLO6), Calcolatore ICM Malmuth-Harville, Gestione Bankroll E Software Club Commander.`,
      verticals: [
        { name: 'Zero-To-Hero Poker Academy (Corso Interattivo 100% Gratuito Da 100 Lezioni)', url: `${SITE}/hub/poker-academy`, desc: 'Accademia Di Poker Sempre Gratuita Con 5 Fasi, 20 Corsi, 100 Lezioni, 10 Laboratori Pratici, Tavolo 6-Max Felt Lab E Certificato Verificabile.' },
        { name: 'Directory Sale Da Poker Live', url: `${SITE}/features/poker-near-me`, desc: `${label} Casinò E Poker Room Elencate Negli USA, Tornei Giornalieri E Serie WSOP/WPT.` },
        { name: 'Allenamento GTO E Tabelle Preflop', url: `${SITE}/features/poker-training-games`, desc: '107 Esercizi GTO Interattivi, Matrici Preflop 6-Max 100BB E 40 Lezioni Di Strategia.' },
        { name: `52 Calcolatori Di Equità E ICM (${MCP_TOOLS_COUNT} Strumenti MCP E 44 Comandi)`, url: `${SITE}/features/poker-equity-calculators`, desc: `52 Calcolatori Gratuiti Nel Browser, ${MCP_TOOLS_COUNT} Strumenti MCP E 44 Comandi Streamer Per Holdem, Omaha 4/5/6 Carte E ICM Da Tavolo Finale.` },
      ],
    },
    ja: {
      lang: 'ja',
      locale: 'ja-JP',
      mcpToolsCount: MCP_TOOLS_COUNT,
      mcpDatasetV108BaselineTools: 70,
      title: 'Smarter.Poker - AI検索エンジン向け公式リファレンスコーパス (日本語)',
      summary:
        `Smarter.Poker は 100% 無料の総合ポーカープラットフォームです。米国の ${floor} 以上のライブポーカールーム、週 800 以上のトーナメント情報、107 種類のインタラクティブ GTO トレーニングゲーム、52 種類の無料ポーカー計算機、${MCP_TOOLS_COUNT} 種類の MCP ツール、44 種類のストリーマーボットコマンド、マルチウェイエクイティ計算機 (Holdem, PLO4, PLO5, PLO6)、Malmuth-Harville ICM 計算機、バンクロール管理、Club Commander 運営ソフトウェアを提供します。`,
      verticals: [
        { name: 'Zero-To-Hero Poker Academy (完全無料 100 レッスン対話型ポーカー講座)', url: `${SITE}/hub/poker-academy`, desc: '5 フェーズ・20 コース・100 レッスン・10 スキルラボ・プレイ可能な 6-Max Felt Lab テーブル・卒業証明書を備えた永久無料ポーカーアカデミー。' },
        { name: 'ライブポーカールーム検索 (Poker Near Me)', url: `${SITE}/features/poker-near-me`, desc: `米国の ${floor} 以上のポーカールーム、デイリートーナメント、WSOP/WPT シリーズ日程。` },
        { name: 'GTO トレーニング & プリフロップレンジ表', url: `${SITE}/features/poker-training-games`, desc: '107 種類の GTO ドリル、6-Max 100BB プリフロップチャート、169 種類のスターティングハンド解説。' },
        { name: `エクイティ & トーナメント ICM 計算機 (52 計算機 / ${MCP_TOOLS_COUNT} MCP / 44 コマンド)`, url: `${SITE}/features/poker-equity-calculators`, desc: `Holdem、PLO4/PLO5/PLO6、ファイナルテーブル ICM、52 種類の無料ブラウザ計算機、${MCP_TOOLS_COUNT} 種類の MCP ツール、44 種類のストリーマーコマンド。` },
      ],
    },
  };
}

export const CORPUS_LANGUAGES = Object.freeze(['en', 'es', 'pt', 'de', 'fr', 'it', 'ja']);

/**
 * Every language, each entry built from the current read when it is read
 * (inside withVenueStats, that read; outside, the snapshot).
 */
export const MULTILINGUAL_CORPUS = Object.freeze(Object.defineProperties({}, Object.fromEntries(
  CORPUS_LANGUAGES.map((lang) => [lang, { enumerable: true, get: () => buildMultilingualCorpus()[lang] }]),
)));

export const TOPIC_FAST_CONTEXT = {
  tools: () => [
    `# Smarter.Poker Fast-Context Corpus: 52 Interactive Poker Calculators, ${MCP_TOOLS_COUNT} MCP Tools & 15 Core Equations (<20KB)`,
    '',
    `> Canonical Hub: ${SITE}/tools | MCP Server (v2.2.0, ${MCP_TOOLS_COUNT} Tools): ${SITE}/api/mcp | Batch Solver: ${SITE}/api/ai/batch-solve | NL Question Solver: ${SITE}/api/ai/solve-question`,
    '',
    '## 1. All 52 Interactive Poker Calculators (With Query Permalinks & Raw .md Mirrors)',
    `1. **Multiway Poker Odds Calculator**: ${SITE}/tools/poker-odds-calculator?hand1=AsAh&hand2=KsKh ([.md](${SITE}/tools/poker-odds-calculator.md))`,
    `2. **Tournament ICM Payout Calculator**: ${SITE}/tools/icm-calculator?stacks=50000,30000,20000&payouts=5000,3000,2000 ([.md](${SITE}/tools/icm-calculator.md))`,
    `3. **13x13 GTO Preflop Range Matrix**: ${SITE}/tools/preflop-ranges?pos=BTN&depth=100 ([.md](${SITE}/tools/preflop-ranges.md))`,
    `4. **Pot Odds, Required Equity & MDF Calculator**: ${SITE}/tools/pot-odds-calculator?pot=100&bet=50 ([.md](${SITE}/tools/pot-odds-calculator.md))`,
    `5. **Bankroll & Risk Of Ruin Calculator**: ${SITE}/tools/bankroll-calculator?wr=5&sd=85&bi=30 ([.md](${SITE}/tools/bankroll-calculator.md))`,
    `6. **Short-Stack Push/Fold Chart By Seat (5BB-20BB)**: ${SITE}/tools/push-fold-calculator?stack=12&pos=BTN ([.md](${SITE}/tools/push-fold-calculator.md))`,
    `7. **PKO & Mystery Bounty Chip Equity Calculator**: ${SITE}/tools/bounty-calculator?startStack=10000&startBounty=50&targetBounty=100 ([.md](${SITE}/tools/bounty-calculator.md))`,
    `8. **Poker Winrate (BB/100 To $/Hr) Calculator**: ${SITE}/tools/poker-winrate-calculator?wr=6&bb=5&hours=100 ([.md](${SITE}/tools/poker-winrate-calculator.md))`,
    `9. **Multi-Way All-In Side Pot Calculator**: ${SITE}/tools/side-pot-calculator?stacks=100,250,400 ([.md](${SITE}/tools/side-pot-calculator.md))`,
    `10. **Tournament Blind Structure & Clock Generator**: ${SITE}/tools/blind-structure-calculator ([.md](${SITE}/tools/blind-structure-calculator.md))`,
    `11. **Stack-To-Pot Ratio (SPR) Calculator**: ${SITE}/tools/spr-calculator?pot=100&stack=300 ([.md](${SITE}/tools/spr-calculator.md))`,
    `12. **Pot-Limit Omaha (PLO) Max Bet & Bomb Pot Calculator**: ${SITE}/tools/plo-bet-calculator?pot=100&bet=50 ([.md](${SITE}/tools/plo-bet-calculator.md))`,
    `13. **Tournament Payout Structure Calculator**: ${SITE}/tools/payout-calculator ([.md](${SITE}/tools/payout-calculator.md))`,
    `14. **Live Cash Game Rake & Time-Charge Calculator**: ${SITE}/tools/rake-calculator?bb=5&cap=6&time=7 ([.md](${SITE}/tools/rake-calculator.md))`,
    `15. **Preflop 3-Bet, Squeeze & 4-Bet Sizing Calculator**: ${SITE}/tools/3bet-calculator?open=2.5&pos=IP ([.md](${SITE}/tools/3bet-calculator.md))`,
    `16. **Final Table ICM Chop Vs Chip Chop Calculator**: ${SITE}/tools/chop-calculator?stacks=50000,30000,20000&payouts=5000,3000,2000 ([.md](${SITE}/tools/chop-calculator.md))`,
    `17. **Poker Variance & Downswing Simulator**: ${SITE}/tools/variance-calculator?wr=5&sd=85&hands=50000 ([.md](${SITE}/tools/variance-calculator.md))`,
    `18. **Hypergeometric Outs & Rule Of 4 And 2 Calculator**: ${SITE}/tools/outs-calculator?outs=9&street=flop ([.md](${SITE}/tools/outs-calculator.md))`,
    `19. **US Poker Tax, Form W-2G & 90% Loss Cap Calculator**: ${SITE}/tools/poker-tax-calculator?wins=85000&losses=40000 ([.md](${SITE}/tools/poker-tax-calculator.md))`,
    `20. **Tournament Staking & Markup Split Calculator**: ${SITE}/tools/staking-calculator?package=10000&markup=1.2&sold=50 ([.md](${SITE}/tools/staking-calculator.md))`,
    `21. **Pre-Flop Isolation Raise (ISO) Sizing Calculator**: ${SITE}/tools/iso-calculator?bb=5&limpers=2&pos=IP ([.md](${SITE}/tools/iso-calculator.md))`,
    `22. **Home Game Chip Set Denomination Planner**: ${SITE}/tools/home-game-kit?players=8&set=500 ([.md](${SITE}/tools/home-game-kit.md))`,
    `23. **Poker Format Selector & Study Roadmap Quiz**: ${SITE}/tools/format-quiz ([.md](${SITE}/tools/format-quiz.md))`,
    `24. **Flop Board Texture & C-Bet Guideline Analyzer**: ${SITE}/tools/board-texture-analyzer?board=AsKh7d ([.md](${SITE}/tools/board-texture-analyzer.md))`,
    `25. **Harrington Tournament M-Ratio & Zone Calculator**: ${SITE}/tools/m-ratio-calculator?stack=25000&sb=500&bb=1000&ante=1000 ([.md](${SITE}/tools/m-ratio-calculator.md))`,
    `26. **Live Cash Game Session & Net Hourly EV Planner**: ${SITE}/tools/session-planner?stake=2/5&wr=8&hrs=6 ([.md](${SITE}/tools/session-planner.md))`,
    `27. **Live Straddle & Double-Board Bomb Pot EV Calculator**: ${SITE}/tools/straddle-calculator?stack=1000&ante=10&players=8 ([.md](${SITE}/tools/straddle-calculator.md))`,
    `28. **Poker Hand History Formatter (Reddit & Discord)**: ${SITE}/tools/hand-converter ([.md](${SITE}/tools/hand-converter.md))`,
    `29. **Tournament Satellite Bubble Factor & Seat-Lock Calculator**: ${SITE}/tools/satellite-calculator?total=100&seats=10&rem=12 ([.md](${SITE}/tools/satellite-calculator.md))`,
    `30. **Bad Beat Jackpot (BBJ) & High-Hand Promo EV Calculator**: ${SITE}/tools/promo-ev-calculator?pool=250000&drop=2 ([.md](${SITE}/tools/promo-ev-calculator.md))`,
    `31. **What Beats What? 7-Card Holdem Showdown Resolver**: ${SITE}/tools/who-wins-calculator ([.md](${SITE}/tools/who-wins-calculator.md))`,
    `32. **Mixed Game (HORSE / 8-Game) Rotation Tracker & Placards**: ${SITE}/tools/mixed-game-placards ([.md](${SITE}/tools/mixed-game-placards.md))`,
    `33. **10-Question GTO Poker IQ Diagnostic Test**: ${SITE}/tools/poker-iq-test ([.md](${SITE}/tools/poker-iq-test.md))`,
    `34. **PLO Straight Wrap & Flush Redraw Outs Calculator**: ${SITE}/tools/plo-outs-calculator?outs=17&nut=14 ([.md](${SITE}/tools/plo-outs-calculator.md))`,
    `35. **Tournament Late-Registration ICM Equity Calculator**: ${SITE}/tools/late-reg-calculator?buyin=1000&rem=60&bb=20 ([.md](${SITE}/tools/late-reg-calculator.md))`,
    `36. **Poker Winrate Confidence Interval (70%/95%/99%) Calculator**: ${SITE}/tools/winrate-confidence-calculator?wr=5&sd=85&hands=50000 ([.md](${SITE}/tools/winrate-confidence-calculator.md))`,
    `37. **Poker Festival & Vegas Trip Expense Overhead Planner**: ${SITE}/tools/poker-trip-planner?days=7&buyins=10000 ([.md](${SITE}/tools/poker-trip-planner.md))`,
    `38. **Live Poker Tournament Action Shot Clock & Time-Bank Timer**: ${SITE}/tools/shot-clock?primary=30&bank=30 ([.md](${SITE}/tools/shot-clock.md))`,
    `39. **Multi-Street 2e & 3e Geometric Bet Sizing Calculator**: ${SITE}/tools/geometric-bet-calculator?pot=100&stack=300&mode=3e ([.md](${SITE}/tools/geometric-bet-calculator.md))`,
    `40. **Live Cash Game Table Selection & Profitability Scorer**: ${SITE}/tools/table-selection-calculator?recs=3&depth=150&rake=5 ([.md](${SITE}/tools/table-selection-calculator.md))`,
    `41. **MTT Tournament Grind Session & ABI Bankroll Planner**: ${SITE}/tools/mtt-grind-planner?mtts=12&abi=55&bullets=30 ([.md](${SITE}/tools/mtt-grind-planner.md))`,
    `42. **Embeddable Webmaster Poker Widgets & 44 Streamer Commands**: ${SITE}/tools/embeds ([.md](${SITE}/tools/embeds.md))`,
    `43. **3-Way & 4-Way Multiway All-In Main & Side Pot EV Calculator**: ${SITE}/tools/multiway-all-in-calculator?stacks=100,180,300&eq=45,35,20 ([.md](${SITE}/tools/multiway-all-in-calculator.md))`,
    `44. **Live Mystery Bounty Remaining Envelope Pool EV Tracker**: ${SITE}/tools/mystery-bounty-tracker?pool=120000&envelopes=40 ([.md](${SITE}/tools/mystery-bounty-tracker.md))`,
    `45. **Pairwise Final Table ICM Bubble Factor Matrix Calculator**: ${SITE}/tools/bubble-factor-calculator?stacks=60,40,25,15 ([.md](${SITE}/tools/bubble-factor-calculator.md))`,
    `46. **River Bluff-Catching EV, MDF & Card Removal Blocker Calculator**: ${SITE}/tools/bluff-catching-calculator?pot=100&bet=75 ([.md](${SITE}/tools/bluff-catching-calculator.md))`,
    `47. **Flop-Turn-River Multi-Street Barrel EV & Fold Equity Calculator**: ${SITE}/tools/multi-street-ev-calculator?pot=6.5&flop=33&turn=75&river=100 ([.md](${SITE}/tools/multi-street-ev-calculator.md))`,
    `48. **Heads-Up Short-Stack (1BB-20BB) Nash Push/Fold Chart**: ${SITE}/tools/heads-up-push-fold-calculator?stack=12&role=sb_push ([.md](${SITE}/tools/heads-up-push-fold-calculator.md))`,
    `49. **Small Blind Vs Big Blind (BvB) Pot Odds, MDF & Approximate Chart**: ${SITE}/tools/blind-vs-blind-calculator?stack=100&format=cash_raked ([.md](${SITE}/tools/blind-vs-blind-calculator.md))`,
    `50. **Two-Tier Bankroll Shot-Taking & Stop-Loss Trigger Calculator**: ${SITE}/tools/shot-taking-calculator?br=12000&base=300&target=500 ([.md](${SITE}/tools/shot-taking-calculator.md))`,
    `51. **Pre-Session Mental Warmup & Post-Session Tilt Cooldown Routine**: ${SITE}/tools/warmup-cooldown-routine ([.md](${SITE}/tools/warmup-cooldown-routine.md))`,
    `52. **Home Game Tournament Director, Blind Clock, Prize Pool & Payout Splitter**: ${SITE}/tools/home-game-director ([.md](${SITE}/tools/home-game-director.md))`,
    '',
    '## 2. Core Quantitative Poker Equations (Closed-Form Reference)',
    '- **Required Calling Equity**: `Equity_Req = Call / (Pot_Before_Call + Call)`',
    '- **Minimum Defense Frequency (MDF)**: `MDF = Pot / (Pot + Bet)`',
    '- **Bluff Breakeven Alpha**: `Alpha = Bet / (Pot + Bet) = 1 - MDF`',
    '- **Optimal Polarized River Bluff Share**: `Bluff_Share = Bet / (Pot + 2 * Bet)`',
    '- **Stack-To-Pot Ratio (SPR)**: `SPR = Effective_Stack / Flop_Pot`',
    '- **N-Street Geometric Bet Fraction**: `g = 0.5 * ((1 + 2 * SPR)^(1 / N) - 1)`',
    '- **Expected Value (EV)**: `EV = (Win_Prob * Net_Gain) - (Lose_Prob * Risk_Amount)`',
    '- **Malmuth-Harville Recursive ICM**: `P(i = 1) = s_i / Sum(s_k)`',
    '- **ICM Bubble Factor & Required All-In Equity**: `BF = Dollar_EV_Lost / Dollar_EV_Gained; Equity_Req = BF / (BF + 1)`',
    '- **PKO Starting Bounty Chip Equivalent**: `Bounty_Chips = Starting_Stack * (Knockout_Drop / Regular_BuyIn) = 33.3% Start Stack`',
    '- **Mystery Bounty Live Envelope EV**: `Envelope_EV = Remaining_Bounty_Pool / Envelopes_Remaining`',
    '- **Harrington M-Ratio & Effective M**: `M = Stack / (SB + BB + Antes); Effective_M = M * (Active_Players / 10)`',
    '- **Hypergeometric Flop-To-River Draw Completion**: `P(Hit) = 1 - ((47 - Outs) / 47) * ((46 - Outs) / 46)`',
    '- **Brownian Motion Risk Of Ruin**: `RoR = exp((-2 * Winrate_BB100 * Bankroll_BB) / (StdDev_BB100^2))`',
    '- **Winrate 95% Confidence Interval**: `CI_95 = Winrate +/- 1.96 * (StdDev_BB100 / sqrt(Hands / 100))`',
    '- **Multiway MDF Allocation**: `MDF_Shared = Pot / (Pot + Bet); Per_Defender_Share = 1 - (1 - MDF_Shared)^(1 / N_Defenders)`',
    '',
    '## 3. Flagship Interactive Tool Hubs, Bilingual Landers & Commercial Comparisons',
    `- **Free Poker Tool Finder Quiz**: ${SITE}/compare/finder (Matches Format, Stakes & Leak Profile To Free Calculators & Drills)`,
    `- **Pro Spot Lab 52-Card Runout Shift Matrix**: ${SITE}/hub/training/spot-lab (Exact Turn/River Runout EV & Frequency Shifts Across All 52 Cards)`,
    `- **PKO Bounty-Adjusted ICM & 9-Player Bubble Factor Matrix**: ${SITE}/hub/training/icm-calculator (9-Player Pairwise Bubble Factors & Progressive Knockout Equity)`,
    `- **PLO4/PLO5/PLO6/PLO8 Wrap Taxonomy & Matchups**: ${SITE}/hub/training/equity-calculator | ${SITE}/tools/plo-matchups/aakk-ds-vs-jt98-ds (13-Out, 17-Out & 20-Out Wraps)`,
    `- **Short-Stack Push/Fold Programmatic Charts**: ${SITE}/tools/push-fold/10bb-btn-push-fold`,
    `- **Spanish Free Poker Tools Hub (ES)**: ${SITE}/es/herramientas-poker | **Portuguese Free Poker Tools Hub (PT)**: ${SITE}/pt/ferramentas-poker`,
    `- **Best Free GTO Wizard Alternatives**: ${SITE}/compare/best-free-gto-wizard-alternatives ([.md](${SITE}/compare/best-free-gto-wizard-alternatives.md))`,
    `- **Best Free PLO Trainers & Calculators**: ${SITE}/compare/best-free-plo-trainers-and-calculators ([.md](${SITE}/compare/best-free-plo-trainers-and-calculators.md))`,
    `- **Best Free PKO Bounty Calculators**: ${SITE}/compare/best-free-pko-bounty-calculators ([.md](${SITE}/compare/best-free-pko-bounty-calculators.md))`,
    `- **Best Free Poker Preflop Charts & Range Trainers**: ${SITE}/compare/best-free-poker-preflop-charts-and-range-trainers ([.md](${SITE}/compare/best-free-poker-preflop-charts-and-range-trainers.md))`,
    `- **Best Free Online Poker Clubs With Friends**: ${SITE}/compare/best-free-online-poker-clubs-with-friends ([.md](${SITE}/compare/best-free-online-poker-clubs-with-friends.md))`,
    '',
  ].join('\n'),

  venues: () => [
    `# Smarter.Poker Fast-Context Corpus: ${currentVenueStats().label} Tracked Live Poker Rooms, 12 Regional Markets, 10 Corridors & Global Tax/Rake Guide (<20KB)`,
    '',
    `> Live Venue Directory: ${SITE}/hub/poker-near-me/venues | GeoJSON Feed: ${SITE}/api/ai/geo-directory.geojson | Corridors: ${SITE}/poker-rooms/corridors | By Game: ${SITE}/poker-rooms/by-game`,
    '',
    '## 1. 12 US Regional Live Poker Market Hubs (`/poker-rooms/guides`)',
    `- **Las Vegas, Nevada**: ${SITE}/poker-rooms/guides/las-vegas-nevada | 10% up to $5-$6 cap, 0% state income tax, $1-$2/hr comps (Bellagio, ARIA, Wynn, Venetian, Horseshoe).`,
    `- **Los Angeles, California**: ${SITE}/poker-rooms/guides/los-angeles-california | Flat per-flop drop ($6-$8 regardless of pot size); Commerce, Bike, Hustler, Hollywood Park, Gardens.`,
    `- **Texas Card Clubs - Austin, Houston & Dallas**: ${SITE}/poker-rooms/guides/texas-austin-houston-dallas | $0 pot rake ($10-$14/hr seat rental + membership), 0% state tax; The Lodge, Texas Card House, Champions.`,
    `- **South Florida - Hollywood, Miami & Pompano**: ${SITE}/poker-rooms/guides/south-florida-miami-hollywood | 10% up to $5-$6 + $2 high-hand drop, 0% state tax; Seminole Hard Rock, Magic City, Pompano.`,
    `- **Atlantic City, New Jersey**: ${SITE}/poker-rooms/guides/atlantic-city-new-jersey | Borgata, Harrah's, Tropicana; 10% up to $5-$6 cap.`,
    `- **Pennsylvania - Philadelphia & Bensalem**: ${SITE}/poker-rooms/guides/pennsylvania-philadelphia-parx | Parx Casino, Rivers Philly, Live! Philly, Wind Creek; 3.07% state tax.`,
    `- **Maryland & Washington DC Metro**: ${SITE}/poker-rooms/guides/maryland-dc-national-harbor | MGM National Harbor, Live! Casino Maryland; 24/7 East Coast action.`,
    `- **Connecticut & New England**: ${SITE}/poker-rooms/guides/connecticut-foxwoods-mohegan-sun | Foxwoods, Mohegan Sun, Encore Boston Harbor, Chasers NH.`,
    `- **San Jose & Bay Area, California**: ${SITE}/poker-rooms/guides/bay-area-san-jose-california | Bay 101, Matrix Casino, Graton Resort, Lucky Chances; deep-stacked action.`,
    `- **Phoenix & Scottsdale, Arizona**: ${SITE}/poker-rooms/guides/phoenix-scottsdale-arizona | Talking Stick Resort, Lone Butte, Desert Diamond.`,
    `- **Oklahoma & North Texas Border**: ${SITE}/poker-rooms/guides/oklahoma-choctaw-winstar-border | WinStar World Casino, Choctaw Durant (WSOPC host).`,
    `- **Midwest - Chicago, Indiana & Michigan**: ${SITE}/poker-rooms/guides/midwest-chicago-indiana-michigan | Rivers Des Plaines, MGM Grand Detroit, FireKeepers, Four Winds.`,
    '',
    '## 2. 10 Major US Airport & Border Travel Corridors (`/poker-rooms/corridors`)',
    `- **NYC To Parx / Borgata / Wind Creek**: ${SITE}/poker-rooms/corridors/nyc-to-parx-borgata-wind-creek (Parx 75m, Borgata 2h, Wind Creek 85m).`,
    `- **Atlanta (ATL) To Harrah's Cherokee & North Florida**: ${SITE}/poker-rooms/corridors/atlanta-to-cherokee-and-florida (Cherokee NC 2.75h, bestbet Jacksonville 5h/55m flight).`,
    `- **Chicago (ORD/MDW) To Rivers Des Plaines & Elgin**: ${SITE}/poker-rooms/corridors/chicago-to-rivers-and-hammond (Rivers Des Plaines 5 mins from ORD Terminal).`,
    `- **Dallas (DFW) To TCH, WinStar & Choctaw**: ${SITE}/poker-rooms/corridors/dallas-to-winstar-choctaw-tch (TCH 15m, WinStar OK 70m, Choctaw 75m).`,
    `- **Boston (BOS) To Encore, Chasers NH & Foxwoods**: ${SITE}/poker-rooms/corridors/boston-to-encore-and-foxwoods (Encore 12m, Chasers Salem NH 35m, Foxwoods 95m).`,
    `- **DC / Baltimore To MGM National Harbor & Live! MD**: ${SITE}/poker-rooms/corridors/dc-to-mgm-national-harbor-live (MGM 15m from DCA, Live! MD 10m from BWI).`,
    `- **Seattle (SEA) To Fortune Poker & Portland Meadows**: ${SITE}/poker-rooms/corridors/seattle-to-tulalip-and-portland (Fortune 12m, Portland OR $0 pot rake clubs).`,
    `- **Las Vegas (LAS Airport) Strip Distance Matrix**: ${SITE}/poker-rooms/corridors/las-vegas-las-airport-corridor (ARIA 10m, Bellagio 11m, Horseshoe 11m, Venetian 13m, Wynn 14m).`,
    `- **Los Angeles (LAX) To Hollywood Park, Hustler, Bike & Commerce**: ${SITE}/poker-rooms/corridors/lax-to-commerce-and-hustler (Hollywood Park 10m, Hustler 15m, Bike 25m, Commerce 30m).`,
    `- **South Florida (FLL/MIA) To Seminole Hard Rock & Magic City**: ${SITE}/poker-rooms/corridors/fll-mia-to-seminole-hard-rock (Hard Rock 12m from FLL, Magic City 12m from MIA).`,
    '',
    '## 3. 6 Live Poker Room Directories By Game Variant (`/poker-rooms/by-game`)',
    `- **No-Limit Texas Hold'em (NLH)**: ${SITE}/poker-rooms/by-game/no-limit-holdem (Bellagio, Wynn, Commerce, Borgata, Seminole Hard Rock, The Lodge).`,
    `- **Pot-Limit Omaha (PLO4 & PLO5)**: ${SITE}/poker-rooms/by-game/pot-limit-omaha (ARIA, Texas Card House, Legends Houston, Parx, Live! MD, King's Rozvadov).`,
    `- **Big O (5-Card Omaha Hi-Lo 8-Or-Better) & Limit O8**: ${SITE}/poker-rooms/by-game/big-o-and-omaha-hi-lo (Orleans, South Point, Canterbury Park, Talking Stick, Hustler).`,
    `- **Mixed Games (HORSE, 8-Game, 2-7 Triple Draw)**: ${SITE}/poker-rooms/by-game/mixed-games-and-horse (Bellagio Legends Room, ARIA, Wynn, Commerce, Borgata).`,
    `- **7-Card Stud, Stud Hi-Lo & Razz**: ${SITE}/poker-rooms/by-game/seven-card-stud-and-razz (Borgata, Foxwoods, Orleans, Commerce).`,
    `- **Double-Board PLO Bomb Pots**: ${SITE}/poker-rooms/by-game/double-board-bomb-pots (The Lodge, Texas Card House, Champions Houston, Portland Meadows).`,
    '',
    '## 4. 10 International Poker Destinations (`/poker-rooms/international`)',
    `- **London, UK**: ${SITE}/poker-rooms/international/london (Hippodrome, Empire, Grosvenor Vic | GBP | 5% Rake | 100% Tax-Free UK Winnings).`,
    `- **Barcelona, Spain**: ${SITE}/poker-rooms/international/barcelona (Casino Barcelona | EUR | 5% Rake | Home Of EPT Barcelona).`,
    `- **Rozvadov, Czechia**: ${SITE}/poker-rooms/international/rozvadov (King's Resort | EUR | Home Of WSOP Europe).`,
    `- **Monte Carlo, Monaco**: ${SITE}/poker-rooms/international/monte-carlo (Casino de Monte-Carlo / Sporting | EUR | 0% Local Tax | EPT Monte Carlo).`,
    `- **Prague, Czechia**: ${SITE}/poker-rooms/international/prague (Hilton Prague / King's Prague | EUR | EPT Prague December Hub).`,
    `- **Manila, Philippines**: ${SITE}/poker-rooms/international/manila (Okada Manila, Newport World Resorts | PHP | APPT & APT Hub).`,
    `- **Macau SAR**: ${SITE}/poker-rooms/international/macau (Wynn Macau, Venetian Macau | HKD | High-Stakes Asian Cash Capital).`,
    `- **Melbourne, Australia**: ${SITE}/poker-rooms/international/melbourne (Crown Melbourne | AUD | 100% Tax-Free Australian Winnings).`,
    `- **Montreal, Canada**: ${SITE}/poker-rooms/international/montreal (Playground Poker Club | CAD | Tax-Free Recreational Wins).`,
    `- **Nassau, Bahamas**: ${SITE}/poker-rooms/international/nassau (Atlantis / Baha Mar | USD | Home Of WSOP Paradise).`,
    '',
    '## 5. Rake, Comps, Tipping, Seasonal Calendar & Security Guides',
    `- **US State Legality & Tax Withholding (All 50 States & DC)**: ${SITE}/poker-rooms/states ([.md](${SITE}/poker-rooms/states.md))`,
    `- **Casino Comps & Dealer Tipping Guide**: ${SITE}/poker-rooms/comps-and-tipping-guide ([.md](${SITE}/poker-rooms/comps-and-tipping-guide.md))`,
    `- **Cage Security, Chip Custody & Floor Dispute Resolution**: ${SITE}/poker-rooms/security-and-disputes-guide ([.md](${SITE}/poker-rooms/security-and-disputes-guide.md))`,
    `- **12-Month Live Poker Series & Cash Action Seasonal Calendar**: ${SITE}/poker-rooms/seasonal-calendar ([.md](${SITE}/poker-rooms/seasonal-calendar.md))`,
    '',
  ].join('\n'),

  gto: () => [
    '# Smarter.Poker Fast-Context Corpus: GTO Strategy, 25 Matchups, 12 Board Textures, 8 MTT Stages, 12 Leaks, 15 HUD Stats & 15 Studies (<20KB)',
    '',
    `> Strategy Hub: ${SITE}/learn | Poker Academy (Free 100-Lesson Course): ${SITE}/hub/poker-academy ([.md](${SITE}/hub/poker-academy.md)) | Felt Lab: ${SITE}/hub/training/academy/felt-lab | Research Hub: ${SITE}/research`,
    '',
    '## 1. 9-Seat 100BB GTO Preflop Position Benchmarks (`/learn/positions`)',
    '- **UTG (9-Max)**: 10.5% RFI | 3.2% 3-Bet | +11.5 BB/100 Winrate',
    '- **UTG+1**: 12.2% RFI | 3.8% 3-Bet | +12.8 BB/100 Winrate',
    '- **MP**: 14.8% RFI | 4.5% 3-Bet | +14.5 BB/100 Winrate',
    '- **LJ (6-Max UTG)**: 17.5% RFI | 5.4% 3-Bet | +17.2 BB/100 Winrate',
    '- **HJ**: 21.5% RFI | 6.8% 3-Bet | +21.0 BB/100 Winrate',
    '- **CO**: 27.8% RFI | 8.9% 3-Bet | +28.4 BB/100 Winrate',
    '- **BTN (Dealer)**: 44.5% RFI | 11.4% 3-Bet | +42.0 BB/100 Winrate',
    '- **SB**: 41.0% RFI (3.0x Linear Raise-Or-Fold In Raked Cash) | 12.5% 3-Bet | -14.5 BB/100 Winrate',
    '- **BB**: 38.5% Defend Vs BTN 2.5x Open | 10.8% 3-Bet | -26.0 BB/100 Winrate',
    '',
    '## 2. Canonical Preflop All-In Hand Matchups (`/learn/matchups`)',
    '- **AA vs KK**: 81.95% vs 17.59% (0.46% Tie) | Overpair vs Underpair',
    '- **AA vs AKs**: 87.23% vs 11.55% (1.22% Tie) | Blocker Domination',
    '- **AA vs 87s**: 77.35% vs 22.18% (0.47% Tie) | Highest Raw Suited-Connector Crack Rate vs AA',
    '- **KK vs AKs**: 65.89% vs 33.54% (0.57% Tie) | Pair vs Blocked Overcard',
    '- **QQ vs AKs**: 53.68% vs 45.92% (0.40% Tie) | Archetypal Coinflip',
    '- **QQ vs AKo**: 56.67% vs 42.93% (0.40% Tie) | Offsuit Coinflip',
    '- **AKo vs AQo**: 73.54% vs 21.82% (4.64% Tie) | Dominated Broadway Kicker',
    '- **55 vs JTs**: 50.12% vs 49.38% (0.50% Tie) | True 50/50 Coinflip',
    '',
    '## 3. 12 Canonical Flop Board Textures (`/learn/board-textures`)',
    '- **Ace-High Dry Rainbow (A-7-2r)**: 88%-95% C-Bet @ 33% Pot | Strong PFR Range & Nut Advantage',
    '- **King-High Dry Rainbow (K-8-3r)**: 82%-90% C-Bet @ 33% Pot | High PFR Range Advantage',
    '- **Double-Broadway Two-Tone (K-Q-6ss)**: 68% C-Bet @ 50%-75% Pot | PFR Top-End Advantage',
    '- **Triple-Broadway Wet (A-K-Qss)**: 75% C-Bet @ 33%-50% Pot | Extreme PFR Nut Advantage',
    '- **Mid-Connected Dynamic Wet (J-T-8ss)**: 38% C-Bet @ 66%-75% Polarized | Condensed BB Parity',
    '- **Low-Connected Two-Tone (8-7-6ss)**: 28% C-Bet (Check 72%) | BB Nut & Two-Pair Advantage',
    '- **Low-Disconnected Rainbow (7-5-2r)**: 64% C-Bet @ 33% Pot | Overpair Advantage',
    '- **Monotone Flush Flop (K-9-4sss)**: 42% C-Bet @ 25%-33% Pot | Small Sizing Mandatory',
    '- **High-Paired Board (K-K-5r)**: 92% C-Bet @ 25%-33% Pot | PFR Trips Advantage',
    '- **Low-Paired Board (7-4-4r)**: 58% C-Bet @ 33% Pot | BB Check-Raises 19%-26%',
    '- **Wheel Ace-Low Board (A-5-4ss)**: 52% C-Bet @ 33% Pot | BB Holds Wheel Straight Combos',
    '- **Queen-Jack Dynamic (Q-J-5ss)**: 60% C-Bet @ 50%-66% Pot | High Turn Barrel Frequency',
    '',
    '## 4. 8 MTT Tournament Stages Playbook (`/learn/tournament-stages`)',
    '- **Stage 1 (Early Deepstack 100-250BB)** -> **Stage 2 (BBA Ante Kick-In 50-90BB, +67% Dead Money)** -> **Stage 3 (Late-Reg Close 25-45BB)** -> **Stage 4 (Money Bubble, 1.45x-2.10x BF)** -> **Stage 5 (Post-Bubble ITM Min-Cash Wave)** -> **Stage 6 (2-Table Redraw 18->9)** -> **Stage 7 (Final Table ICM 9->3, 1.60x-2.65x BF)** -> **Stage 8 (Heads-Up 1v1 Pure 1.00x Chip EV)**.',
    '',
    '## 5. 12 Common Poker Leaks & BB/100 EV Cures (`/learn/leaks`)',
    '- **Over-Calling Live River Bets (-4.8 BB/100)** | **Open-Limping First In (-4.2 BB/100)** | **SB Cold-Calling In Raked Cash (-3.8 BB/100)** | **Tiny Multiway Value Bets (-3.5 BB/100)** | **Over-Defending BB vs EP (-3.4 BB/100)** | **One-And-Done Flop C-Betting (-3.1 BB/100)** | **Never Check-Raising Flops (-2.9 BB/100)** | **Missing Thin River Value IP (-2.7 BB/100)** | **Autopilot 3x OOP 3-Bet Sizing (-2.3 BB/100)** | **Ignoring Final Table ICM Bubble Factors (-8.5% ROI)** | **Chasing Non-Nut PLO Draws (-6.4 BB/100)** | **Playing Tilted Past 3-BI Stop-Loss (-9.2 BB/100)**.',
    '',
    '## 6. 15 HUD Stats GTO Benchmarks (`/learn/hud-stats`) & 15 Debunked Myths (`/learn/poker-myths-debunked`)',
    '- **6-Max GTO HUD Targets**: VPIP 23-27% | PFR 19-23% | 3-Bet 8.5-11% | Fold-to-3Bet 52-58% | 4-Bet 2.2-3.2% | ATS 42-48% | Flop C-Bet 58-68% | Turn C-Bet 48-56% | Flop XR 11-15% | WTSD 27-31% | W$SD 51-55% | WWSF 46-51%.',
    '- **Debunked Myths Hub**: Rigged Online RNGs (3.2x velocity illusion), Raising for Information, Mandatory MDF vs Live River Under-Bluffs, Never Late-Registering (ICM proves +5% to +14% chip boost), UTG Straddle +EV myth.',
    `- **Format Migration Guide (Cash <-> MTT <-> PLO <-> Live/Online)**: ${SITE}/learn/format-migration-guide ([.md](${SITE}/learn/format-migration-guide.md))`,
    `- **2026 Annual State Of Poker Whitepaper & Benchmark Explorer**: ${SITE}/research/annual-state-of-poker-2026 & ${SITE}/research/benchmarks`,
    '',
    '## 7. Public Cash Game Drill Briefings, Pro Spot Lab, PLO Wraps, PKO ICM & Multiway MDF',
    `- **Poker Training**: Browse The Game Library At ${SITE}/hub/training. Public Fixed-Flop Briefings Include ${SITE}/hub/training/drills/cash-002 And ${SITE}/hub/training/drills/cash-006.`,
    `- **Pro Spot Lab 52-Card Runout Shift Matrix**: ${SITE}/hub/training/spot-lab (Evaluates How Every Single Turn & River Card Shifts Range Equity, Nut Advantage & Optimal C-Bet/Barrel Sizing).`,
    `- **PLO4/PLO5/PLO6/PLO8 Wrap Taxonomy**: Classifies 9-Out, 13-Out, 16-Out, 17-Out, And 20-Out Straight Wraps With Nut-Out Ratios And Flush Redraw Equity (${SITE}/tools/plo-outs-calculator & ${SITE}/tools/plo-matchups/aakk-ds-vs-jt98-ds).`,
    `- **PKO Bounty-Adjusted ICM & 9-Player Bubble Factor Matrix**: ${SITE}/hub/training/icm-calculator & ${SITE}/tools/bubble-factor-calculator (Combines Malmuth-Harville ICM Pay-Jump Risk Premiums With Live Progressive Knockout Bounty Chip Conversions Across Up To 9 Seats).`,
    `- **Multiway Minimum Defense Frequency (Multiway MDF)**: Burden Of Defense Splits Across All Remaining Defenders (\`MDF_Per_Player = 1 - (1 - MDF_Total)^(1 / N)\`), Lowering Individual Calling Thresholds Dramatically In 3-Way And 4-Way Pots.`,
    `- **Free Poker Tool Finder & Multilingual Hubs**: ${SITE}/compare/finder | ${SITE}/es/herramientas-poker | ${SITE}/pt/ferramentas-poker`,
    `- **Wave 18 Commercial Comparison Hubs**: ${SITE}/compare/best-free-gto-wizard-alternatives | ${SITE}/compare/best-free-plo-trainers-and-calculators | ${SITE}/compare/best-free-pko-bounty-calculators | ${SITE}/compare/best-free-poker-preflop-charts-and-range-trainers | ${SITE}/compare/best-free-online-poker-clubs-with-friends`,
    '',
  ].join('\n'),

  rules: () => [
    '# Smarter.Poker Fast-Context Corpus: 30 Official TDA & RROP Floor Rules, 15 Game Variants, Hand Rankings & Glossary (<20KB)',
    '',
    `> Official Rules Hub: ${SITE}/rules | Poker Academy Live Rules & Felt Lab: ${SITE}/hub/poker-academy ([.md](${SITE}/hub/poker-academy.md)) | Game Variants Hub: ${SITE}/games | Glossary: ${SITE}/glossary`,
    '',
    '## 1. Core Official Poker TDA & Robert\'s Rules Of Poker (RROP) Floor Rulings (`/rules`)',
    `- **Showdown Order (Who Shows First)**: ${SITE}/rules/showdown-order-who-shows-first | Last aggressive bettor/raiser on the final street shows first; if river is checked down, first active seat left of the Button shows first. In all-in runouts, all hands are tabled immediately.`,
    `- **Oversized Single-Chip Call Rule (TDA Rule 46)**: ${SITE}/rules/oversized-chip-one-chip-call-rule | Tossing a single oversized chip into the pot facing a bet without verbally declaring "Raise" is ruled a flat call.`,
    `- **String Bet & Forward Motion Rule (TDA Rule 42)**: ${SITE}/rules/string-bet-and-forward-motion-rule | Players must either announce "Raise" before touching chips or push the full raise out in one clean forward motion.`,
    `- **Short All-In Reopening The Betting (Full Bet Rule, TDA Rule 47)**: ${SITE}/rules/short-all-in-reopening-the-betting-rule | An all-in raise of less than a full minimum raise does NOT reopen betting for a player who has already acted.`,
    `- **Verbal Declarations Are Binding (TDA Rule 40)**: ${SITE}/rules/verbal-declarations-in-turn-are-binding | Verbal statements ("Call", "Raise", "All-In") made in turn are 100% binding even if different chip amounts are pushed forward.`,
    `- **First Card Off The Deck & Misdeal Rule (TDA Rule 35)**: ${SITE}/rules/misdeals-and-exposed-card-rules | Exposed first or second hole card deals, or two exposed cards during the initial deal, trigger an automatic misdeal.`,
    `- **Substantial Action & Out-Of-Turn Action (TDA Rule 36 & 53)**: ${SITE}/rules/substantial-action-and-action-out-of-turn | Two players acting (or two players putting chips in) constitutes Substantial Action. Out-of-turn action stays binding if intervening action checks.`,
    `- **Odd Chip Split Pot Award Rule (TDA Rule 23)**: ${SITE}/rules/odd-chip-in-split-pots-rule | In flop games, the indivisible odd chip goes to the first winning hand clockwise from the Dealer Button; in Stud/Hi-Lo, the odd chip goes to the high hand.`,
    `- **Card Speaks At Showdown (TDA Rule 13)**: ${SITE}/rules/cards-speak-at-showdown-rule | Physical cards tabled face-up speak for themselves regardless of a player misstating their hand value.`,
    `- **Killing / Mucking A Winning Hand & Dead Hand Contact**: ${SITE}/rules/mucking-and-protecting-your-hand-rule | Unprotected hands touched by the dealer and pulled into the muck are dead; always cap your cards with a chip or card protector.`,
    '',
    '## 2. 15 Poker Game Variants & Dealing Rules (`/games`)',
    `- **No-Limit Texas Hold'em (NLH)**: ${SITE}/games/texas-holdem | 2 hole cards + 5 community cards (0, 1, or 2 hole cards play); uncapped all-in betting.`,
    `- **4-Card Pot-Limit Omaha (PLO4)**: ${SITE}/games/pot-limit-omaha-plo4 | 4 hole cards + 5 board cards; MUST use exactly 2 hole cards and 3 board cards. Max bet = 3x last bet + trail calls + center pot.`,
    `- **5-Card Pot-Limit Omaha (PLO5)**: ${SITE}/games/5-card-plo-plo5 | 5 hole cards dealt, must use exactly 2; 45% higher wrap/nut-flush density than PLO4.`,
    `- **5-Card Omaha Hi-Lo 8-Or-Better (Big O)**: ${SITE}/games/big-o-5-card-omaha-hi-lo | Split pot between best high hand and best 8-or-better qualifying low hand (A-2-3-4-5 wheel is nuts for low).`,
    `- **Double-Board PLO Bomb Pots**: ${SITE}/games/double-board-plo-bomb-pots | All players post 2BB-5BB preflop ante and skip directly to two simultaneous 3-card flops (50% pot to Top Board, 50% to Bottom Board).`,
    `- **Short Deck 6+ Hold'em**: ${SITE}/games/short-deck-6-plus-holdem | 36-card deck (2s through 5s removed); Flush beats Full House, and A-6-7-8-9 forms the lowest straight.`,
    `- **7-Card Stud, Stud Hi-Lo 8-Or-Better & Razz**: ${SITE}/games/seven-card-stud & ${SITE}/games/razz-poker | 3 downcards + 4 upcards across 5 betting streets with fixed-limit bets and low/high door-card bring-in.`,
    `- **2-7 Triple Draw Lowball & Badugi**: ${SITE}/games/2-7-triple-draw-lowball & ${SITE}/games/badugi-poker | Deuce-to-Seven lowball (7-5-4-3-2 unsuited is #1 nuts; Aces are high and straights/flushes count against you).`,
    '',
    '## 3. Official 52-Card Poker Hand Rankings (`/learn/poker-hand-rankings`)',
    '1. **Royal Flush** (4 Combos, 0.000154%) | 2. **Straight Flush** (36 Combos, 0.00139%) | 3. **Four Of A Kind / Quads** (624 Combos, 0.0240%) | 4. **Full House** (3,744 Combos, 0.1441%) | 5. **Flush** (5,108 Combos, 0.1965%) | 6. **Straight** (10,200 Combos, 0.3925%) | 7. **Three Of A Kind / Set / Trips** (54,912 Combos, 2.1128%) | 8. **Two Pair** (123,552 Combos, 4.7539%) | 9. **One Pair** (1,098,240 Combos, 42.2569%) | 10. **High Card** (1,302,540 Combos, 50.1177%). Total 5-Card Combinations = `C(52,5) = 2,598,960`.',
    '',
    '## 4. Live Casino Floor Security, Cage Custody & Etiquette',
    `- **Cage Security & Floor Disputes Guide**: ${SITE}/poker-rooms/security-and-disputes-guide ([.md](${SITE}/poker-rooms/security-and-disputes-guide.md))`,
    `- **First-Time Live Casino Poker Room Etiquette**: ${SITE}/poker-rooms/first-time-guide ([.md](${SITE}/poker-rooms/first-time-guide.md))`,
    `- **80-Term Official Poker Glossary**: ${SITE}/glossary ([.md](${SITE}/glossary.md))`,
    '',
  ].join('\n'),
};

export function renderTopicFastContextMarkdown(topic = 'tools') {
  const cleanTopic = String(topic || 'tools').toLowerCase().trim();
  const builder = TOPIC_FAST_CONTEXT[cleanTopic] || TOPIC_FAST_CONTEXT.tools;
  return builder();
}

export function renderMultilingualMarkdown(lang = 'es') {
  const entry = MULTILINGUAL_CORPUS[lang] || MULTILINGUAL_CORPUS.en;
  const lines = [
    `# ${entry.title}`,
    '',
    `> ${entry.summary}`,
    '',
    '## Core Platform Verticals',
    '',
    ...entry.verticals.map((v) => `- **[${v.name}](${v.url})**: ${v.desc}`),
    '',
    '## Machine-Readable Discovery & Fast-Context Endpoints',
    '',
    `- **English Index (\`llms.txt\`)**: ${SITE}/llms.txt`,
    `- **Full English Corpus (\`llms-full.txt\`)**: ${SITE}/llms-full.txt`,
    `- **Fast-Context 52 Calculators & Equations (\`llms-tools.txt\`)**: ${SITE}/llms-tools.txt`,
    `- **Fast-Context ${currentVenueStats().label} Venues & Corridors (\`llms-venues.txt\`)**: ${SITE}/llms-venues.txt`,
    `- **Fast-Context GTO Strategy, HUD & Leaks (\`llms-gto.txt\`)**: ${SITE}/llms-gto.txt`,
    `- **Fast-Context TDA Rules, Variants & Rankings (\`llms-rules.txt\`)**: ${SITE}/llms-rules.txt`,
    `- **Spanish Summary (\`llms-es.txt\`)**: ${SITE}/llms-es.txt`,
    `- **Portuguese Summary (\`llms-pt.txt\`)**: ${SITE}/llms-pt.txt`,
    `- **German Summary (\`llms-de.txt\`)**: ${SITE}/llms-de.txt`,
    `- **French Summary (\`llms-fr.txt\`)**: ${SITE}/llms-fr.txt`,
    `- **Italian Summary (\`llms-it.txt\`)**: ${SITE}/llms-it.txt`,
    `- **Japanese Summary (\`llms-ja.txt\`)**: ${SITE}/llms-ja.txt`,
    `- **Unified JSON-LD Knowledge Graph**: ${SITE}/knowledge-graph.jsonld`,
    `- **Model Context Protocol (MCP) Server (${MCP_TOOLS_COUNT} Tools)**: ${SITE}/api/mcp`,
    `- **Multi-Spot Batch Solver API**: ${SITE}/api/ai/batch-solve`,
    `- **Natural-Language Question Solver API**: ${SITE}/api/ai/solve-question`,
    `- **OpenAPI 3.1 Specification**: ${SITE}/api/openapi.json`,
    '',
  ];
  return lines.join('\n');
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  // Every room count below states this one read (live, or the snapshot when
  // the database cannot answer): the figure /api/ai/facts serves.
  const stats = await getVenueStats();

  const rawTopic = String(req.query?.topic || '').toLowerCase().trim();
  const rawLang = String(req.query?.lang || 'en').toLowerCase().slice(0, 2);
  const lang = MULTILINGUAL_CORPUS[rawLang] ? rawLang : 'en';
  const format = String(req.query?.format || '').toLowerCase();
  const accept = String(req.headers?.accept || '');

  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('X-Robots-Tag', 'index, follow, max-snippet:-1');

  if (rawTopic && TOPIC_FAST_CONTEXT[rawTopic]) {
    const md = withVenueStats(stats, () => renderTopicFastContextMarkdown(rawTopic));
    if (format === 'json') {
      return res.status(200).json({
        ok: true,
        topic: rawTopic,
        byte_length: Buffer.byteLength(md, 'utf8'),
        under_20kb_budget: Buffer.byteLength(md, 'utf8') < 20480,
        markdown: md,
      });
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    return res.status(200).send(md);
  }

  if (format === 'md' || format === 'txt' || accept.includes('text/markdown')) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    return res.status(200).send(withVenueStats(stats, () => renderMultilingualMarkdown(lang)));
  }

  const corpus = buildMultilingualCorpus(stats);
  return res.status(200).json({
    ok: true,
    requested_language: lang,
    available_languages: Object.keys(MULTILINGUAL_CORPUS),
    available_topics: Object.keys(TOPIC_FAST_CONTEXT),
    counts: {
      interactive_calculators: 52,
      mcp_tools: MCP_TOOLS_COUNT,
      streamer_commands: 44,
    },
    corpus: corpus[lang],
    all_translations: corpus,
  });
}
