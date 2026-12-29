import { lessons, isCatalogLesson } from './catalogLessons.mjs';
import { trainingPortugueseTitle } from './trainingPortugueseTitles.mjs';

// Keep the displayed subjects tied to the same three calculations used by the drill.
const topics = {
  jam: 'pot odds no all-in', steal: 'roubo de blinds', jamEV: 'EV de pagar um all-in',
  first: 'chance de primeiro lugar', second: 'chance de segundo lugar', prize: 'equidade pelo ICM',
  risk: 'limites de premiação', satellite: 'eliminações', premium: 'prêmio de risco',
  ladder: 'saltos de premiação', bounty: 'divisão de recompensas', cover: 'cobertura de stacks',
  knockout: 'recompensas por eliminação', short: 'stacks curtos', orbit: 'custo por órbita',
  depth: 'stack efetivo', spr: 'relação stack/pote', deep: 'stacks grandes',
  resteal: 'potes com reaumento', squeeze: 'potes com squeeze', threeBet: '3-bets',
  ante: 'antes', blind: 'disputas nos blinds', headsUp: 'prêmios no heads-up',
  huLimp: 'limp no heads-up', call: 'limite para pagar', side: 'potes paralelos',
  defend: 'defesa dos blinds', raise: 'aumentos', clock: 'mãos por nível',
  levels: 'aumento dos blinds', fees: 'taxas', entry: 'inscrições',
  barrel: 'apostas seguidas', bluff: 'limites do blefe', size: 'tamanho das apostas',
  open: 'aberturas', combos: 'combinações de mãos', ev: 'EV de pagar',
  called: 'apostas pagas', value: 'apostas por valor', plo: 'aumentos no pot-limit',
  ploRaise: 'valor para pagar', ploHands: 'seleção de cartas', fourBet: '4-bets',
  lead: 'apostas de liderança', outs: 'outs', catch: 'captura de blefes', probe: 'apostas de sondagem',
  price: 'preço para pagar', over: 'tamanho da overbet', overCall: 'pagar overbets',
  overFold: 'limite de desistência', multi: 'potes com vários jogadores', rake: 'rake',
  net: 'pote líquido', rakedCall: 'preço após o rake', limp: 'potes com limp',
  straddle: 'straddles', straddleDepth: 'tamanho do stack', straddleCall: 'pagar straddles',
  sample: 'frequência observada', denial: 'negação de equidade', check: 'potes sem aposta',
  jackpot: 'multiplicadores de prêmio', topTwo: 'dois primeiros lugares', mix: 'frequências mistas',
  weighted: 'equidade ponderada', lock: 'frequências fixas', bluffEV: 'EV do blefe',
  range: 'proporções do range', nut: 'combinações máximas', rate: 'frequência de aposta',
  mdf: 'defesa mínima', gap: 'diferenças de equidade',
};

const focus = {
  'cash-002': 'Escolha entre dar check e apostar no flop após o check do blind com 80 BB efetivos',
  'cash-006': 'Compare dar check e apostar ao agir por último no flop com 80 BB efetivos',
  'cash-021': 'Alterne entre check e apostas no flop após o check do blind com 80 BB efetivos',
  'cash-022': 'Identifique naipes e pares no flop antes de agir com 80 BB efetivos',
  'adv-002': 'Compare frequências de check com cartas de valores iguais e naipes diferentes',
  'adv-006': 'Compare o valor esperado das ações',
  'adv-013': 'Conte as combinações possíveis após retirar as cartas conhecidas',
  'psy-001': 'Identifique o tilt e recupere o foco antes da próxima mão',
  'psy-002': 'Mantenha um ritmo consistente ao decidir',
  'psy-003': 'Recupere o foco após um cooler ou uma bad beat',
  'psy-004': 'Mantenha a calma ao decidir sob pressão',
  'psy-005': 'Espere uma boa oportunidade sem forçar a ação',
  'psy-006': 'Volte a atenção para a mão atual',
  'psy-007': 'Avalie suas decisões separadamente do resultado',
  'psy-008': 'Veja quando um padrão observado justifica mudar sua jogada',
  'psy-009': 'Identifique quando o medo afeta sua decisão',
  'psy-010': 'Reconheça decisões motivadas pelo ego',
  'psy-011': 'Perceba o cansaço e decida quando fazer uma pausa',
  'psy-012': 'Diferencie uma leitura treinada de um call por impulso',
  'psy-013': 'Compare um sinal com o comportamento habitual do adversário',
  'psy-014': 'Perceba quando a pressão sobre sua banca afeta seu jogo',
  'psy-015': 'Mantenha o foco quando estiver ganhando',
  'psy-016': 'Reconheça quando a variância explica seus resultados de curto prazo',
  'psy-017': 'Crie o hábito de rever suas decisões',
  'psy-018': 'Pense em como os adversários veem seu jogo',
  'psy-019': 'Identifique decisões automáticas antes de agir',
  'psy-020': 'Recupere o foco diante de vários gatilhos de tilt',
};

export function lobbyName(game) {
  return trainingPortugueseTitle(game?.id) || game?.name;
}

export function lobbyFocus(game) {
  if (isCatalogLesson(game?.id)) {
    const [, a, b, c] = lessons[game.id];
    if (topics[a] && topics[b] && topics[c]) return `Treine ${topics[a]}, ${topics[b]} e ${topics[c]}`;
  }
  return Object.hasOwn(focus, game?.id) ? focus[game.id] : game?.focus;
}

const labels = {
  'Training Games': 'Jogos de treino', 'Favorite Training Games': 'Favoritos', 'Matching Training Games': 'Resultados',
  'Cash Games': 'Cash games', Tournaments: 'Torneios', 'Poker Strategy': 'Estratégia de poker',
  'Spins & SNGs': 'Spins e SNGs', 'Mental Game': 'Jogo mental', 'Mental Games': 'Jogo mental',
  'All Games': 'Todos', Strategy: 'Estratégia', 'Under Review': 'Em revisão', Recommended: 'Recomendados',
  'Not Started': 'Não iniciado', 'Leak Fix': 'Correção', Mastered: 'Concluído', 'For You': 'Para você',
  'Suit Comparison': 'Naipes', 'Poker Math': 'Cálculos', 'VIP · Poker Math': 'VIP · Cálculos',
  'Pot Math': 'Cálculo do pote', 'Card Removal': 'Remoção de cartas', 'Computed Push/Fold': 'Push/fold calculado',
  'Solver Spots': 'Situações de solver', 'Solver + Concepts': 'Solver e conceitos', 'Mindset Quiz': 'Teste mental',
  'Concept Questions': 'Conceitos', Math: 'Matemática', 'GTO · Math': 'GTO · Matemática', Exploit: 'Exploração',
  'Easiest First': 'Mais fáceis', 'Hardest First': 'Mais difíceis', 'Most Progress': 'Maior progresso',
  'Least Progress': 'Menor progresso', 'Shortest Stack': 'Menor stack', 'Shortest Stack First': 'Menor stack',
  'Deepest Stack': 'Maior stack', 'Name (A-Z)': 'Nome (A-Z)', 'Name (Z-A)': 'Nome (Z-A)',
  'All Variants': 'Todas', 'All Levels': 'Todos', 'Lvl 1-2 Beginner': '1-2 Iniciante', 'Lvl 3 Mid': '3 Intermediário',
  'Lvl 4 Advanced': '4 Avançado', 'Lvl 5 Boss': '5 Desafio', 'All Styles': 'Todos', Exploitative: 'Exploração',
  'Math & ICM': 'Matemática e ICM', 'Any Progress': 'Todos', 'Unplayed (0%)': 'Não iniciado (0%)',
  'In Progress': 'Em andamento', 'Mastered (100%)': 'Concluído (100%)', 'All Drills': 'Todos os treinos',
  'Free Drills': 'Gratuitos', 'VIP Boss': 'Desafio VIP', 'All Question Types': 'Todos os tipos',
  'All Content Bases': 'Todas as bases', 'Solver Verified': 'Verificado por solver', 'Solver Comparison': 'Comparação com solver',
  'Exact Math Drill': 'Cálculo exato', 'Mental Game Concept': 'Conceito de jogo mental', 'Poker Variant': 'Modalidade',
  'Difficulty Level': 'Dificuldade', 'Strategy Focus': 'Estratégia', 'Completion Status': 'Progresso',
  Access: 'Acesso', 'Question Type': 'Tipo de questão', 'Content Basis': 'Base do conteúdo',
  All: 'Todos', Beginner: 'Iniciante', Advanced: 'Avançado', 'Full Hand': 'Mão completa', Preflop: 'Pré-flop',
};

export function lobbyLabel(label) {
  return Object.hasOwn(labels, label) ? labels[label] : label;
}
