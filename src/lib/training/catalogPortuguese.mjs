import { advancedPrompt, advancedOption, advancedExplanation } from './advancedPortuguese.mjs';
import { lessons } from './catalogLessons.mjs';
import { trainingPortugueseTitle } from './trainingPortugueseTitles.mjs';

// Presentation only. Templates are keyed by the complete source wording, never
// by slot or correct option. A changed prompt keeps its original English text.
// No generator, formula evaluation, grade or answer key is available here.

const prompts = {
  "A Flop Pot Of # Chips Faces A Bet Of # And Two Full Calls. What Is The Turn Pot?":
    "Há # fichas no pote no flop, uma aposta de # e dois pagamentos integrais. Qual é o pote no turn?",
  "A Hold’em Range Includes All Combinations Of # Pocket Pair Ranks And # Distinct Suited Non-Pair Classes. No Cards Are Removed. How Many Combinations?":
    "Uma seleção de mãos de Hold’em inclui todas as combinações de # pares de valores distintos e # classes distintas de cartas do mesmo naipe sem par. Sem cartas removidas, quantas combinações há?",
  "A Level Has # Minutes Left. Hands Take Exactly # Seconds Each Without Pauses. Starting Now, How Many Full Hands Fit Before Or At The Bell?":
    "Restam # minutos no nível. Cada mão leva exatamente # segundos, sem pausas. Quantas mãos completas cabem até o sinal, inclusive?",
  "A Log Contains # Decisions. # Are Excluded. Of The Rest, # Are Raises. What Is The Raise Rate Among Included Decisions?":
    "Há # decisões no registro. Foram excluídas #. Entre as restantes, # são aumentos. Qual é a taxa de aumento entre as decisões incluídas?",
  "A Model Folds #% Against A Bluff Of # Chips Into #. The Bluff Always Loses If Called. What Is Its Net EV?":
    "Um modelo desiste #% das vezes contra um blefe de # fichas num pote de #. O blefe sempre perde quando pagam. Qual é o valor esperado líquido do blefe?",
  "A Model Locks The Fold Rate At #% Instead Of #%. Across # Decisions, What Is The Change In Expected Folds? Use A Negative Number For A Decrease.":
    "Um modelo fixa a taxa de desistência em #% em vez de #%. Em # decisões, qual é a variação no número esperado de desistências? Use um número negativo para uma queda.",
  "A Range Has Two Groups. The First Has #% Of The Weight And #% Equity. The Rest Has #% Equity. What Is The Weighted Equity?":
    "Uma seleção de mãos tem dois grupos. O primeiro tem #% do peso e #% de equidade. O restante tem #% de equidade. Qual é a equidade ponderada?",
  "A River Bet Of # Chips Is Called #% Of The Time, Never Raised. You Always Win. How Much More Does Betting Earn Than Checking Back?":
    "Uma aposta de # fichas no river é paga #% das vezes e nunca recebe aumento. Você sempre vence. Quanto a mais rende apostar em vez de dar check?",
  "A River Overbet Of # Chips Goes Into #. What Equity Breaks Even On A Call?":
    "No river, há uma overbet de # fichas num pote de #. Qual é a equidade mínima para pagar?",
  "A Session Includes # Single-Entry Games. Each Costs # Units, Including A Fee Of #. What Is The Total Fee?":
    "Uma sessão tem # jogos de entrada única. Cada um custa # unidades, incluindo uma taxa de #. Qual é a taxa total?",
  "A Spin Prize Pool Is # Times One # Unit Entry. First Pays #% Of The Pool. What Does First Pay?":
    "A premiação de um Spin é # vezes uma entrada de # unidades. O campeão recebe #% do total. Quanto ele recebe?",
  "A Strategy Bets On Rolls # Through # Inclusive On A Uniform # To # Draw. Across # Trials, What Is The Expected Number Of Bets?":
    "Uma estratégia aposta nos números de # a #, incluindo os extremos, em sorteio uniforme de # a #. Em # tentativas, quantas apostas são esperadas?",
  "A Study Sample Has # Bets And # Checks, With No Other Actions. What Is The Observed Betting Frequency?":
    "Uma amostra tem # apostas e # checks, sem outras ações. Qual é a frequência observada de aposta?",
  "A Tournament Guarantees # Prize Units. Each Of # Entries Contributes # To The Pool After Fees. What Overlay Is Needed?":
    "Um torneio garante # unidades de prêmio. Cada uma das # entradas contribui com # após as taxas. Quanto falta para atingir o garantido?",
  "A Turn Bet Forces A Fold. If Checked Through Instead, The Folding Player Would Have #% Equity In A # Chip Pot. With No Future Betting, How Much Expected Pot Share Is Surrendered?":
    "Uma aposta no turn provoca uma desistência. Se ambos dessem check, quem desistiu teria #% de equidade num pote de # fichas. Sem novas apostas, qual parte esperada do pote esse jogador abandona?",
  "Across # Four-Card Omaha Starting Hands, How Many Two-Card Hole Selections Are There In Total? Count Selections Separately For Each Deal.":
    "Em # mãos iniciais de Omaha de quatro cartas, quantas seleções de duas cartas da mão existem no total? Conte cada distribuição separadamente.",
  "Across # Hands Your Gross Profit Is # Chips Before # In Rake. What Is The Net Profit Per Hand?":
    "Em # mãos, seu lucro bruto é de # fichas antes da comissão de #. Qual é o lucro líquido por mão?",
  "Against A # Chip Bet Into #, What Total Defense Frequency Makes A Zero-Equity Bluff Break Even? Assume Any Defense Defeats The Bluff.":
    "Contra uma aposta de # fichas num pote de #, qual frequência total de defesa faz um blefe sem equidade empatar? Toda defesa vence o blefe.",
  "An Overbet Of # Chips Goes Into #. What Percentage Of The Pot Is Bet?":
    "Uma overbet de # fichas entra num pote de #. Qual porcentagem do pote foi apostada?",
  "An Unopened Pot Contains # Chips. You Risk # And Lose That Entire Amount Unless Everyone Folds. What Fold Rate Breaks Even?":
    "Há # fichas no pote sem aumento. Você arrisca # e perde tudo o que apostou se alguém continuar. Com que frequência todos precisam desistir para você empatar?",
  "Blinds Are #/# Chips With No Antes. A Live Straddle Is #. Action Folds To A Player Who Has Posted Nothing. That Player Raises To # And Everyone Else Folds. What Is The Net Profit?":
    "Blinds #/# sem antes. O straddle ativo é #. Todos desistem até um jogador que ainda não colocou fichas. Ele aumenta para # e todos os demais desistem. Qual é o lucro líquido dele?",
  "Blinds Are #/# Chips With No Antes. A Player Opens To #, The Button Raises To #, Then The Opener Raises To #. Only The Button Calls. What Is The Flop Pot?":
    "Blinds #/# sem antes. Um jogador abre para #, o botão aumenta para # e quem abriu aumenta para #. Só o botão paga. Qual é o pote no flop?",
  "Blinds Are #/# Chips With No Antes. A Player Opens To #. The Button Three-Bets To #. Only The Opener Calls. What Is The Flop Pot?":
    "Blinds #/# sem antes. Um jogador abre para #. O botão aumenta para #. Só quem abriu paga. Qual é o pote no flop?",
  "Blinds Are #/# Chips With No Antes. Action Folds To The Button Who Raises To #. Only The Big Blind Calls. What Is The Flop Pot?":
    "Blinds #/# sem antes. Todos desistem até o botão, que aumenta para #. Só o big blind paga. Qual é o pote no flop?",
  "Blinds Are #/# Chips With No Antes. An Opener Raises To #, One Player Calls, Then You Squeeze From The Button And All Fold. What Is Your Net Profit?":
    "Blinds #/# sem antes. Um jogador abre para # e outro paga. Você faz um squeeze no botão e todos desistem. Qual é seu lucro líquido?",
  "Blinds Are #/# Chips With No Antes. An Opener Raises To #. You Reraise From The Button To # And All Fold. How Many Chips Do You Win Net?":
    "Blinds #/# sem antes. Um jogador abre para #. Você aumenta para # no botão e todos desistem. Qual é o ganho líquido em fichas?",
  "Blinds Are #/# Chips With No Antes. Everyone Folds To The Small Blind Who Raises To #. How Much More Must The Big Blind Call?":
    "Blinds #/# sem antes. Todos desistem até o small blind, que aumenta para #. Quanto falta para o big blind pagar?",
  "Blinds Are #/# Chips With No Antes. Heads Up, The Button Completes From The Small Blind And The Big Blind Raises To #. How Much More Must The Button Call?":
    "Blinds #/# sem antes. Em duelo, o botão completa no small blind e o big blind aumenta para #. Quanto falta para o botão pagar?",
  "Blinds Are #/# Chips With No Antes. The Button Limps, The Small Blind Completes And The Big Blind Raises To #. How Much More Must The Button Call?":
    "Blinds #/# sem antes. O botão entra de limp, o small blind completa e o big blind aumenta para #. Quanto falta para o botão pagar?",
  "Blinds Are #/# Chips With No Antes. The Button Raises To #, The Small Blind Folds. What Percentage Of The Final Pot Is The Big Blind's Additional Call?":
    "Blinds #/# sem antes. O botão aumenta para # e o small blind desiste. Que porcentagem do pote final corresponde ao valor que falta para o big blind pagar?",
  "Blinds Are #/# Chips With No Antes. With A Live Straddle Of #, How Many Straddles Are In A Stack Of # Chips?":
    "Blinds #/# sem antes. Com straddle ativo de #, quantos straddles há num stack de # fichas?",
  "Blinds Are #/# Chips With No Antes. You Straddle To #. The Button Raises To #. How Many More Chips Match The Raise?":
    "Blinds #/# sem antes. Você coloca um straddle de #. O botão aumenta para #. Quantas fichas faltam para pagar?",
  "Blinds Are #/# With A Single Big Blind Ante Of #. A Raise To # Wins Uncontested From The Button. How Many Chips Does The Button Profit?":
    "Blinds #/# com um único ante de # pago pelo big blind. O botão aumenta para # e todos desistem. Quantas fichas o botão ganha de lucro?",
  "Blinds Are #/# With A Single Big Blind Ante Of #. You Have # Chips. After Posting Each Blind Once And Folding Every Hand, What Remains?":
    "Blinds #/# com um único ante de # pago pelo big blind. Você tem # fichas. Após pagar cada blind uma vez e desistir em todas as mãos, quanto resta?",
  "Folding Is Worth # Prize Units. Calling And Winning Is Worth #, Losing Is Worth #. No Ties. The Chip Break-Even Rate Is #%. How Many Percentage Points Higher Is The Payout Break-Even Rate?":
    "Desistir vale # unidades de prêmio. Pagar e ganhar vale #, perder vale #. Sem empates. A taxa de equilíbrio em fichas é #%. Quantos pontos percentuais a mais são necessários para empatar em prêmios?",
  "Folding Is Worth # Prize Units. Calling And Winning Is Worth #, Losing Is Worth #. No Ties. What Win Rate Makes Calling Break Even Against Folding?":
    "Desistir vale # unidades de prêmio. Pagar e ganhar vale #, perder vale #. Sem empates. Com que taxa de vitória pagar equivale a desistir?",
  "Heads Up With # Chips Against #. First Pays # Prize Units, Second Pays #. What Is Your ICM Payout Equity?":
    "Em duelo, você tem # fichas contra #. O campeão ganha # unidades de prêmio e o segundo ganha #. Qual é seu prêmio esperado pelo ICM?",
  "Heads Up With # Chips On The Flop, You Bet Half Pot On Flop, Turn And River. All Three Bets Are Called. What Is The Final Pot?":
    "Em duelo com # fichas no pote no flop, você aposta meio pote no flop, turn e river. O rival paga as três apostas. Qual é o pote final?",
  "Heads Up, The Pot Is # Chips Before A Bet Of #. On The River Your Equity Is #%. What Is Call EV Relative To Folding?":
    "Em duelo, o pote tem # fichas antes de uma aposta de #. Sua equidade no river é #%. Qual é o valor esperado de pagar em vez de desistir?",
  "Heads Up, The Pot Is # Chips Before A Bet Of #. The Final Pot Will Lose # Chips To Rake If You Call. What Equity Breaks Even?":
    "Em duelo, há # fichas no pote antes de uma aposta de #. Se você pagar, a comissão será de # fichas no pote final. Qual é a equidade mínima para pagar?",
  "Heads Up, The Pot Is # Chips Before A Bet Of #. You Beat All Bluffs And Lose To All Value. What Bluff Share Among Bets Makes Calling Break Even?":
    "Em duelo, o pote tem # fichas antes de uma aposta de #. Você vence todos os blefes e perde para todas as apostas por valor. Que fração de blefes entre as apostas torna o pagamento neutro?",
  "Heads Up, The Pot Is # Chips Before A Bet Of #. You Close The Action. What Percentage Of The Final Pot Do You Pay To Call?":
    "Em duelo, o pote tem # fichas antes de uma aposta de #. Você encerra a ação. Que porcentagem do pote final você paga?",
  "Heads Up, You Face An All-In Bet Of # Chips Into #. You Cover. What Equity Breaks Even On A Call?":
    "Em duelo, você cobre um all-in de # fichas em um pote de #. Qual é a equidade mínima para pagar?",
  "Heads Up, You Face An All-In Bet Of # Chips Into #. You Cover. You Have #% Equity. What Is The Chip EV Of Calling Relative To Folding?":
    "Em duelo, você cobre um all-in de # fichas em um pote de #. Sua equidade é #%. Qual é o valor esperado de pagar em vez de desistir, em fichas?",
  "In Pot-Limit Omaha The Pot Is # Chips Before A Bet Of #. You Have Ample Chips And Nothing Invested This Street. What Is Your Maximum Raise To In Total?":
    "No Omaha pot-limit, há # fichas no pote antes de uma aposta de #. Você tem fichas suficientes e ainda não colocou nada nesta rodada. Até quanto pode aumentar no total?",
  "In Pot-Limit Omaha You Bet # Chips Into #. One Player Calls. A Third Player With Ample Chips And No Prior Street Contribution Raises Pot. How Much More Must You Call?":
    "No Omaha pot-limit, você aposta # fichas num pote de #. Um jogador paga. Um terceiro, com fichas suficientes e sem ter contribuído nesta rodada, aumenta o pote. Quanto falta para você pagar?",
  "Of # Equally Weighted Combinations, # Are Removed By The Board. What Percentage Remains?":
    "De # combinações de mesmo peso, as cartas da mesa eliminam #. Que porcentagem resta?",
  "On The Turn With # Clean Outs And # Equally Likely Unseen Cards, What Is The Chance Of Hitting On The River?":
    "No turn, com # cartas vencedoras e # cartas desconhecidas igualmente prováveis, qual é a chance de acertar no river?",
  "One Range Has # Nut Combinations Out Of # Equally Weighted Holdings. Another Has None. What Is The First Range's Nut Frequency?":
    "Uma seleção tem # combinações com nuts em # mãos de mesmo peso. Outra não tem nenhuma. Qual é a frequência de nuts na primeira seleção?",
  "One Range Has #% Equity And Another Has #% In The Same Matchup. What Is The Absolute Gap?":
    "Uma seleção de mãos tem #% de equidade e a outra tem #% no mesmo confronto. Qual é a diferença absoluta?",
  "The Flop Checks Through With # Chips In The Pot. The First Player Bets # On The Turn. What Percentage Of The Pot Is That Probe?":
    "Todos dão check no flop com # fichas no pote. O primeiro jogador aposta # no turn. Que porcentagem do pote foi apostada?",
  "The Flop Pot Is # Chips With # Behind Against #. What Is The Stack-To-Pot Ratio?":
    "Há # fichas no pote no flop. Restam # para um jogador e # para o outro. Qual é a relação entre o stack efetivo e o pote?",
  "The Next Three Guaranteed Payouts Are #, # And # Prize Units Starting At Your Current Guarantee. What Is The Total Gain After Both Jumps?":
    "Os prêmios garantidos, a partir do atual, são #, # e # unidades. Qual é o ganho total ao subir dois lugares?",
  "The Pot Is # Chips. A Bet Is Exactly #% Of The Pot. How Many Chips Are Bet?":
    "O pote tem # fichas. A aposta é de #% do pote. Quantas fichas foram apostadas?",
  "The Pot Is # Chips. Rake Is #% Capped At # Chips. How Much Rake Is Taken?":
    "O pote tem # fichas. A comissão é de #%, limitada a # fichas. Qual é a comissão cobrada?",
  "The Preflop Caller Leads # Chips Into # On The Flop. You Call Heads Up. What Is The Turn Pot?":
    "Quem pagou pré-flop sai apostando # fichas num pote de # no flop. Em duelo, você paga. Qual é o pote no turn?",
  "The Turn Pot Is # Chips With # Behind Each. Both Players Check. What Is The River SPR Before Any Bet?":
    "Há # fichas no pote no turn e restam # para cada um. Ambos dão check. Qual é o SPR no river antes de qualquer aposta?",
  "There Are # Players Left And # Identical Seats. Exactly One Player Busts Each Hand, With No New Entries. How Many Eliminations Until Every Survivor Wins A Seat?":
    "Restam # jogadores e # vagas iguais. Sai um jogador por mão e ninguém entra. Quantas eliminações faltam para todos os restantes ganharem vaga?",
  "Three Players Have #, # And # Chips Respectively. Under Standard ICM, For The First Player, What Is The Chance Of Exactly Second Place?":
    "Três jogadores têm #, # e # fichas, respectivamente. Pelo ICM padrão, qual é a chance de o primeiro jogador ficar exatamente em segundo?",
  "Three Players Have #, # And # Chips Respectively. Under Standard ICM, For The First Player, What Is The Chance Of First Place?":
    "Três jogadores têm #, # e # fichas, respectivamente. Pelo ICM padrão, qual é a chance de o primeiro jogador vencer?",
  "Three Players Have #, # And # Chips Respectively. Under Standard ICM, For The First Player, What Is The Chance Of Winning A Prize If The Top Two Are Paid Equally?":
    "Três jogadores têm #, # e # fichas, respectivamente. Pelo ICM padrão, qual é a chance de o primeiro jogador ganhar um prêmio se os dois melhores recebem prêmios iguais?",
  "Three Players Have #, # And # Chips Respectively. Under Standard ICM, For The First Player, What Is The Expected Payout If First Pays #, Second Pays # And Third Pays Zero Prize Units?":
    "Três jogadores têm #, # e # fichas, respectivamente. Pelo ICM padrão, qual é o prêmio esperado do primeiro jogador se o campeão recebe #, o segundo recebe # e o terceiro não recebe nada?",
  "Three Players Put In #, # And # Chips Total. No Other Chips. How Large Is The Side Pot?":
    "Três jogadores colocam #, # e # fichas, respectivamente. Não há outras fichas. Qual é o tamanho do pote paralelo?",
  "Two Deep Stacks Each Start With # BB. Both Have Invested # BB. The Flop Pot Including Dead Money Is # BB. What Is The Flop SPR?":
    "Dois jogadores começam com # BB cada. Cada um investiu # BB. O pote no flop, incluindo fichas de quem desistiu, é de # BB. Qual é o SPR no flop?",
  "Two Knockouts Pay You # And # Bounty Units Immediately. You Also Split A Separate # Unit Cash Bounty Equally With One Other Player. What Is Your Total Immediate Reward?":
    "Duas eliminações rendem # e # unidades de recompensa agora. Outra recompensa imediata de # unidades é dividida igualmente com um rival. Quanto você recebe no total agora?",
  "Two Players Start With # And # Chips. The Big Blind Is #. What Is Their Effective Depth In Big Blinds?":
    "Dois jogadores começam com # e # fichas. O big blind é #. Qual é o stack efetivo em big blinds?",
  "When Called On The River You Win #% And Lose The Rest. Your Bet Is # Chips. What Is Your Expected Net Gain From Just The Two New Bets When Called?":
    "Quando pagam no river, você ganha #% das vezes e perde nas demais. Sua aposta é de # fichas. Qual é o ganho líquido esperado só das duas novas apostas quando o rival paga?",
  "You Alone Eliminate A Player With A # Unit Bounty. #% Is Paid Immediately And The Rest Added To Your Bounty. How Much Is Added?":
    "Você elimina sozinho um jogador com recompensa de # unidades. Você recebe #% agora e o restante aumenta sua recompensa. Quanto é acrescentado?",
  "You Bet # Chips Into # And Face A Raise To #. What Percentage Of The Final Pot Is Your Additional Call?":
    "Você aposta # fichas num pote de # e enfrenta um aumento para #. Que porcentagem do pote final corresponde ao que falta para pagar?",
  "You Bet # Chips Into # With No Equity When Called. What Fold Rate Gives Zero EV?":
    "Você aposta # fichas num pote de # e não tem equidade se pagarem. Qual frequência de desistência dá valor esperado zero?",
  "You Bluff # Chips Into # With No Equity. What Fold Rate Makes This Overbet Break Even?":
    "Você blefa # fichas num pote de # sem equidade. Qual taxa de desistência faz essa overbet empatar?",
  "You Check A Pot Of # Chips. Your Opponent Bets #. You Raise To # Total And Get Called. What Is The New Pot?":
    "Você dá check num pote de # fichas. O rival aposta #. Você aumenta para # no total e o rival paga. Qual é o novo pote?",
  "You Have # Big Blinds With A Big Blind Of # Chips. You Pay A Total Of # Chips And Fold. How Many Chips Remain?":
    "Você tem # big blinds de # fichas cada. Paga um total de # fichas e desiste. Quantas fichas restam?",
  "You Keep # Chips As The Big Blind Rises From # To #. How Many Big Blinds Do You Have At The New Level?":
    "Você mantém # fichas enquanto o big blind sobe de # para #. Quantos big blinds você tem no novo nível?",
  "You Start With # Chips, Your Only Opponent With #. Both Commit The Effective Stack. How Many Chips Do You Keep Behind?":
    "Você começa com # fichas e seu único rival com #. Os dois colocam o stack efetivo. Quantas fichas sobram para você?",
};

const reasons = {
  "A Matched Half-Pot Bet Doubles The Pot. The Pots Are #, # And #.":
    "Uma aposta de meio pote paga dobra o pote. Os valores passam a #, # e #.",
  "Add # + # + Half Of #.":
    "Some # + # + metade de #.",
  "Add Both Blinds And Two Contributions Of #.":
    "Some os dois blinds e duas contribuições de #.",
  "Add First Place (#/#) To Second Place ((#/#) × (#/#) + (#/#) × (#/#)). Convert To Percent.":
    "Some a chance de primeiro (#/#) à de segundo ((#/#) × (#/#) + (#/#) × (#/#)). Converta em porcentagem.",
  "Add Three Contributions Of # To #.":
    "Some três contribuições de # ao pote de #.",
  "After Matching #, The Third Player Can Raise By #. Your Original Bet Already Covers The Call Portion.":
    "Após pagar #, o terceiro jogador pode aumentar mais #. Sua aposta inicial já cobre a parcela do pagamento.",
  "Both Live Players Match #. Add Dead Blinds Of #.":
    "Os dois jogadores ativos igualam #. Some os blinds abandonados de #.",
  "Both Players Add # To The Original #.":
    "Cada jogador acrescenta # ao pote inicial de #.",
  "Call # First. The Pot Becomes #. Add That As The Raise.":
    "Pague # primeiro. O pote chega a #. Acrescente esse valor como aumento.",
  "Call # More To Complete A Pot Of #.":
    "Pague mais # para completar um pote de #.",
  "Compare The Uncapped # With The Cap Of #. Take The Smaller Amount.":
    "Compare o valor sem limite de # com o teto de #. Use o menor valor.",
  "Count Both Folded Blinds And Two Matched Contributions Of #.":
    "Conte os dois blinds de quem desistiu e duas contribuições iguais de #.",
  "Count Two Matched Contributions Of # Plus The Starting Pot. The First Bet Is Included.":
    "Some duas contribuições iguais de # ao pote inicial. A primeira aposta já está incluída.",
  "Divide # BB Remaining By The Flop Pot Of # BB.":
    "Divida os # BB restantes pelo pote de # BB no flop.",
  "Divide # Bets By All # Decisions.":
    "Divida # apostas por todas as # decisões.",
  "Divide # By The New Blind Of #.":
    "Divida # pelo novo blind de #.",
  "Divide # By The Original Pot Plus Both Bets, #.":
    "Divida # pelo pote inicial com as duas apostas incluídas, #.",
  "Divide # By The Straddle Of #.":
    "Divida # pelo straddle de #.",
  "Divide # Raises By # Eligible Decisions.":
    "Divida # aumentos por # decisões válidas.",
  "Divide # Seconds By # And Drop Any Fractional Hand.":
    "Divida # segundos por # e descarte a parte fracionária.",
  "Divide Its # Nut Combinations By Its Own # Holdings.":
    "Divida as # combinações com nuts pelas # mãos da própria seleção.",
  "Divide The Call Of # By The Final Pot Of #.":
    "Divida o custo de pagar, #, pelo pote final de #.",
  "Divide The Call Of # By The Net Pot Of #.":
    "Divida o custo de pagar, #, pelo pote líquido de #.",
  "Divide The Effective Remaining Stack Of # By #.":
    "Divida o stack efetivo restante de # por #.",
  "Divide The Probe Of # By The Pot Before The Bet, #.":
    "Divida a aposta de # pelo pote anterior de #.",
  "Divide The Risk Of # By Risk Plus Reward, #.":
    "Divida o risco de # pela soma do risco e do ganho, #.",
  "Divide The Smaller Stack Of # By #.":
    "Divida o menor stack de # por #.",
  "Each Pair Has Six Combinations And Each Suited Class Has Four. Add # And #.":
    "Cada par tem seis combinações e cada classe do mesmo naipe tem quatro. Some # e #.",
  "First Place Uses Chip Share. Divide # By #.":
    "A chance de vencer é a fração das fichas. Divida # por #.",
  "Folds Win #. Calls Lose #. Divide The Loss By The Sum Of The Two Amounts.":
    "Se desistirem, você ganha #. Se pagarem, perde #. Divida a perda pela soma dos dois valores.",
  "Gain Or Lose #. The Difference Between Win And Loss Rates Is # Percentage Points.":
    "Você ganha ou perde #. A diferença entre as taxas de vitória e derrota é de # pontos percentuais.",
  "Multiply # By #, Then Subtract #.":
    "Multiplique # por # e subtraia #.",
  "Multiply # By #/#.":
    "Multiplique # por #/#.",
  "Multiply # Games By # Per Game.":
    "Multiplique # jogos por # por jogo.",
  "Multiply # × #, Then Take #%.":
    "Multiplique # × # e calcule #% desse total.",
  "Multiply The Final Pot Of # By #%, Then Subtract The # Call.":
    "Multiplique o pote final de # por #% e desconte o pagamento de #.",
  "Multiply The Pot Of # By The Equity Of #%.":
    "Multiplique o pote de # pela equidade de #%.",
  "Neither Stack Nor Pot Changes. Divide # By #.":
    "Os stacks e o pote não mudam. Divida # por #.",
  "One Card Remains. Divide # By #.":
    "Falta uma carta. Divida # por #.",
  "Only # Can Be Matched. Subtract It From #.":
    "Só # podem ser igualadas. Desconte esse valor de #.",
  "Posting Costs # + # + #. Subtract That From #.":
    "Os pagamentos obrigatórios somam # + # + #. Desconte esse total de #.",
  "Risk # To Win #. Divide The Risk By #.":
    "Você arrisca # para ganhar #. Divida o risco por #.",
  "Risk Is #, Reward Is #. Divide Risk By Their Sum.":
    "O risco é # e o ganho é #. Divida o risco pela soma dos dois.",
  "Start With # Guaranteed. Add Your Chip Share #/# Times The Extra #.":
    "Comece com # garantidos. Some sua fração das fichas, #/#, multiplicada pelos # adicionais.",
  "Subtract # From # In Percentage Points.":
    "Desconte # de # em pontos percentuais.",
  "Subtract # From #. Divide The Net By # Hands.":
    "Desconte # de #. Divida o líquido por # mãos.",
  "Subtract # Seats From # Players.":
    "Desconte as # vagas do total de # jogadores.",
  "Subtract # × # From The Guarantee.":
    "Desconte # × # do garantido.",
  "Subtract The Break-Even Fold Rate #/# From One.":
    "Subtraia de um a taxa de desistência de equilíbrio, #/#.",
  "Subtract The Old Expected Count Of # From The New Count Of #.":
    "Desconte a expectativa anterior de # da nova expectativa de #.",
  "Subtract The Posted # From The Raise To #.":
    "Desconte os # já colocados do aumento para #.",
  "Subtract Your Posted # From #.":
    "Desconte os # já colocados de #.",
  "Sum Both Paths To Second. (#/#) × (#/#) + (#/#) × (#/#).":
    "Some os dois caminhos para o segundo lugar. (#/#) × (#/#) + (#/#) × (#/#).",
  "The Bet Probability Is #%. Multiply By # Trials.":
    "A chance de apostar é #%. Multiplique por # tentativas.",
  "The Button Already Paid #. Deduct It From #.":
    "O botão já pagou #. Desconte esse valor de #.",
  "The Button Has Paid # In Total. Subtract It From #.":
    "O botão já colocou #. Desconte esse valor de #.",
  "The Call Is #. The Matched Pot Including The Folded Blind Is #.":
    "Falta pagar #. O pote final, incluindo o blind de quem desistiu, é #.",
  "The Original Pot Is Won Either Way. Multiply The Extra # By #%.":
    "O pote inicial é seu de qualquer forma. Multiplique os # adicionais por #%.",
  "The Payout Threshold Is #/#. Convert To Percent And Subtract # Points.":
    "O limite em prêmios é #/#. Converta em porcentagem e subtraia # pontos.",
  "The Raise Is Returned. Add #, # And #.":
    "O aumento volta para você. Some #, # e #.",
  "The Raise Is Returned. The Profit Is Both Blinds And One Ante, # + # + #.":
    "Seu aumento volta para você. O lucro é a soma dos dois blinds e do ante, # + # + #.",
  "The Small Blind Leaves #. Both Live Players Have # In Front.":
    "O small blind deixa #. Cada jogador ativo colocou #.",
  "The Two Deeper Players Each Put In # Beyond The Short Stack.":
    "Cada um dos dois maiores stacks colocou # além do menor stack.",
  "The Two Gains Are # And #. Add Them Once.":
    "Os ganhos são # e #. Some cada um apenas uma vez.",
  "The Unpaid Share Is #% Of #.":
    "A parcela não paga é #% de #.",
  "There Are # Survivors Out Of # Original Combinations.":
    "Restam # das # combinações iniciais.",
  "Use The Pot Before The Bet. Divide # By # And Convert To Percent.":
    "Use o pote anterior à aposta. Divida # por # e converta em porcentagem.",
  "Weight #% By #% And #% By #%, Then Add.":
    "Pondere #% por #% e #% por #%. Depois some.",
  "Weight First By #/#. Weight Second By (#/#) × (#/#) + (#/#) × (#/#). Multiply By The Respective Prizes And Add.":
    "Use o peso #/# para o primeiro e (#/#) × (#/#) + (#/#) × (#/#) para o segundo. Multiplique cada peso pelo respectivo prêmio e some.",
  "Win # With Probability #% And Lose # With Probability #%. Subtract Expected Loss From Expected Gain.":
    "Você ganha # com chance de #% e perde # com chance de #%. Desconte a perda esperada do ganho esperado.",
  "Win Both Blinds And The Open, # + # + #. Your Reraise Comes Back.":
    "Você ganha os dois blinds e a abertura, # + # + #. Seu aumento volta para você.",
  "You Must Use Exactly Two Hole Cards. Four Choose Two Gives Six Pairs Per Deal. Multiply Six By #.":
    "Você deve usar exatamente duas cartas da mão. Escolher duas de quatro dá seis pares por mão. Multiplique seis por #.",
  "You Risk # To Gain #. Divide The Risk By The Full Swing Of #.":
    "Você arrisca # para ganhar #. Divida o risco pela diferença total de #.",
  "Your Expected Return Is #% Of #. Subtract The Call Of #.":
    "O retorno esperado é #% de #. Desconte o pagamento de #.",
};

const methods = {
  "(Gross Profit − Rake) ÷ Hands":
    ["(Lucro bruto − comissão) ÷ mãos", "Desconte a comissão antes de tirar a média."],
  "100% − Break-Even Fold Rate":
    ["100% − taxa de desistência de equilíbrio", "A defesa corresponde aos casos em que não se desiste."],
  "Add Each Equity × Its Weight":
    ["Some cada equidade × seu peso", "A média simples só vale para grupos de mesmo peso."],
  "Add The Two Paths To Second":
    ["Some os dois caminhos para o segundo lugar", "Considere cada um dos outros jogadores como vencedor."],
  "Additional Call ÷ Final Pot":
    ["Pagamento adicional ÷ pote final", "Desconte sua contribuição anterior do que falta pagar."],
  "Bet × (Win Rate − Loss Rate)":
    ["Aposta × (taxa de vitória − taxa de derrota)", "Conte apenas as duas apostas novas."],
  "Bet × Call Rate":
    ["Aposta × taxa de pagamento", "Só o pagamento acrescenta valor à vitória garantida."],
  "Bet ÷ Starting Pot":
    ["Aposta ÷ pote inicial", "Uma overbet supera 100% do pote."],
  "Bets ÷ (Bets + Checks)":
    ["Apostas ÷ (apostas + checks)", "Inclua todas as oportunidades de apostar."],
  "Big Blinds × Blind Size − Payment":
    ["Big blinds × tamanho do blind − pagamento", "Use a mesma unidade antes de subtrair."],
  "Both Blinds + Open + Call":
    ["Ambos os blinds + abertura + pagamento", "Inclua as fichas de quem pagou antes de desistir."],
  "Both Blinds + Opening Raise":
    ["Ambos os blinds + abertura", "Seu aumento volta quando todos desistem."],
  "Both Blinds + Straddle":
    ["Ambos os blinds + straddle", "Seu aumento volta para você."],
  "Bounty × Unpaid Share":
    ["Recompensa × parte não paga", "Desconte de 100% a parcela imediata."],
  "Call + Pot After Calling":
    ["Pagamento + pote após pagar", "O pote após o pagamento define o aumento permitido."],
  "Call ÷ (Final Pot − Rake)":
    ["Pagamento ÷ (pote final − comissão)", "Use o pote líquido que pode ganhar."],
  "Call ÷ Final Pot":
    ["Custo de pagar ÷ pote final", "Inclua a aposta e seu pagamento no pote."],
  "Chance Of First + Chance Of Second":
    ["Chance de primeiro + chance de segundo", "Os dois lugares pagam e não podem ocorrer juntos."],
  "Chips Behind ÷ Flop Pot":
    ["Fichas restantes ÷ pote no flop", "Desconte o investimento pré-flop do stack inicial."],
  "Clean Outs ÷ Unseen Cards":
    ["Cartas vencedoras ÷ cartas desconhecidas", "Conte cada carta favorável só uma vez."],
  "Dead Blinds + Two Final Bets":
    ["Blinds abandonados + duas apostas finais", "As apostas anteriores já fazem parte do total de cada jogador."],
  "Deals × Six Pairs":
    ["Mãos × seis pares", "A ordem das duas cartas não importa."],
  "Double The Pot Three Times":
    ["Dobre o pote três vezes", "Recalcule a aposta a cada rodada."],
  "Entries × Fee":
    ["Entradas × taxa", "Use só a parte da taxa em cada entrada."],
  "Entry × Multiplier × Winner’s Share":
    ["Entrada × multiplicador × parcela do vencedor", "Calcule a premiação total antes de aplicar a porcentagem."],
  "Equity × Final Pot − Call":
    ["Equidade × pote final − pagamento", "Converta a porcentagem em fração antes de multiplicar."],
  "Extra Chips × Two Players":
    ["Excedente × dois jogadores", "A parcela que todos cobriram fica no pote principal."],
  "Fold Rate × Pot − Call Rate × Bet":
    ["Taxa de desistência × pote − taxa de pagamento × aposta", "Use o pote no ganho e a aposta na perda."],
  "Guarantee − Player Contributions":
    ["Garantido − contribuições dos jogadores", "As taxas não entram na premiação."],
  "Guaranteed Prize + Share Of The Extra":
    ["Prêmio garantido + sua parte do adicional", "A fração de fichas vale sobre a diferença dos prêmios."],
  "Higher Equity − Lower Equity":
    ["Maior equidade − menor equidade", "Expresse a diferença em pontos percentuais."],
  "Last Guarantee − Current Guarantee":
    ["Último prêmio − prêmio atual", "O valor intermediário não é um prêmio adicional."],
  "Loss ÷ (Loss + Gain)":
    ["Perda ÷ (perda + ganho)", "Use o prêmio ao desistir como referência."],
  "Multiply Each Prize By Its Chance":
    ["Multiplique cada prêmio pela chance de recebê-lo", "A terceira posição não acrescenta prêmio neste caso."],
  "New Count − Old Count":
    ["Nova contagem − contagem anterior", "Uma queda tem sinal negativo."],
  "Nut Combos ÷ All Combos In That Range":
    ["Combinações com nuts ÷ total da seleção", "Use apenas as mãos da seleção em análise."],
  "Original Pot + Bet + Both Calls":
    ["Pote original + aposta + dois pagamentos", "Três jogadores colocam fichas nesta rodada."],
  "Pairs × 6 + Suited Classes × 4":
    ["Pares × 6 + classes do mesmo naipe × 4", "Conte cada combinação uma só vez."],
  "Payout Threshold − Chip Threshold":
    ["Limite em prêmios − limite em fichas", "Compare os dois limites em pontos percentuais."],
  "Players − Seats":
    ["Jogadores − vagas", "Pare quando todos tiverem uma vaga."],
  "Pot × Bet Percentage":
    ["Pote × porcentagem da aposta", "Divida a porcentagem por 100 antes de multiplicar."],
  "Pot × Equity Given Up":
    ["Pote × equidade abandonada", "Considere o valor que teria se todos dessem check."],
  "Probe ÷ Starting Pot":
    ["Aposta no turn ÷ pote inicial", "Compare com o pote antes da aposta."],
  "Raise Total − Already Paid":
    ["Total do aumento − valor já pago", "Desconte as fichas que já colocou na rodada."],
  "Raises ÷ Included Decisions":
    ["Aumentos ÷ decisões incluídas", "Retire os casos excluídos do total."],
  "Remaining Combos ÷ Original Combos":
    ["Combinações restantes ÷ combinações originais", "Remova as bloqueadas antes de dividir."],
  "Remaining Stack ÷ Pot":
    ["Stack restante ÷ pote", "O check não altera o pote."],
  "Risk ÷ (Risk + Reward)":
    ["Risco ÷ (risco + ganho)", "Se todos desistirem, sua aposta volta."],
  "Seconds Left ÷ Seconds Per Hand":
    ["Segundos restantes ÷ segundos por mão", "Conte só as mãos completas."],
  "Small Blind + Big Blind + Ante":
    ["Small blind + big blind + ante", "Seu aumento volta quando todos desistem."],
  "Small Blind + Two Matched Bets":
    ["Small blind + duas apostas iguais", "O big blind já faz parte do pagamento total."],
  "Smaller Of Percentage Fee And Cap":
    ["Menor valor entre a comissão percentual e o teto", "A comissão nunca ultrapassa o limite."],
  "Smaller Remaining Stack ÷ Pot":
    ["Menor stack restante ÷ pote", "Somar os dois stacks exagera a relação."],
  "Smaller Stack ÷ Big Blind":
    ["Menor stack ÷ big blind", "Use só as fichas que ambos podem colocar."],
  "Solo Rewards + Your Split":
    ["Recompensas individuais + sua parte da divisão", "Divida apenas o prêmio compartilhado."],
  "Stack ÷ New Big Blind":
    ["Stack ÷ novo big blind", "A mudança de nível não altera seu número de fichas."],
  "Stack ÷ Straddle":
    ["Stack ÷ straddle", "Use o straddle como unidade."],
  "Stack − Both Blinds − Ante":
    ["Stack − ambos os blinds − ante", "O big blind paga o ante uma vez por volta."],
  "Starting Pot + Bet + Call":
    ["Pote inicial + aposta + pagamento", "Os dois jogadores colocam o mesmo valor."],
  "Starting Pot + Three Matched Bets":
    ["Pote inicial + três apostas iguais", "Iguale primeiro a aposta de quem abriu."],
  "Starting Pot + Two Raise Totals":
    ["Pote inicial + dois aumentos totais", "A aposta inicial já faz parte do valor igualado."],
  "Trials × Bet Probability":
    ["Tentativas × chance de apostar", "Conte também os extremos do intervalo."],
  "Your Chips ÷ All Chips":
    ["Suas fichas ÷ todas as fichas", "Use a fração de fichas do primeiro jogador."],
  "Your Stack − Matched Chips":
    ["Seu stack − fichas igualadas", "Só o menor stack pode ser igualado."],
};

const units = {
  '%': '%', ' Chips': ' fichas', ' Prize Units': ' unidades de prêmio', ' Eliminations': ' eliminações',
  ' Percentage Points': ' pontos percentuais', ' Bounty Units': ' unidades de recompensa',
  ' BB': ' BB', ' SPR': ' SPR', ' Hands': ' mãos', ' Units': ' unidades',
  ' Combinations': ' combinações', ' Selections': ' seleções', ' Chips Per Hand': ' fichas por mão',
  ' Straddles': ' straddles', ' Bets': ' apostas', ' Folds': ' desistências',
};

function localize(table, text) {
  if (typeof text !== 'string' || text.includes('#')) return null;
  const values = [];
  const key = text.replace(/\d+(?:\.\d+)?/g, number => {
    values.push(number.replace('.', ','));
    return '#';
  });
  if (!Object.hasOwn(table, key)) return null;
  let i = 0;
  return table[key].replace(/#/g, () => values[i++]);
}

export function portugueseOption(text) {
  if (typeof text !== 'string') return null;
  const match = /^(-?\d+(?:\.\d+)?)(%| [A-Za-z ]+)$/.exec(text);
  if (!match || !Object.hasOwn(units, match[2])) return advancedOption(text);
  return match[1].replace('.', ',') + units[match[2]];
}

export function portugueseCatalog(gameId, question) {
  if (question?.scenario?.isPsychology && question.gameId === gameId && question.ptText
    && question.ptText.labels?.length === question.options?.length && question.options?.length === 4) {
    return { title: trainingPortugueseTitle(gameId), prompt: question.ptText.prompt, context: question.ptText.context };
  }
  if (question?.scenario?.isConceptQuestion !== true || (question.gameId && question.gameId !== gameId) ||
      typeof question.question !== 'string' || !Array.isArray(question.options) || question.options.length !== 4 ||
      !question.options.every(option => portugueseOption(option?.text))) return null;
  if (question.scenario.isCatalogExercise !== true) {
    const advanced = advancedPrompt(gameId, question);
    return advanced ? { title: trainingPortugueseTitle(gameId), ...advanced } : null;
  }
  if (!Object.hasOwn(lessons, gameId)) return null;
  const id = /^curated_(.+)_L1_exercise_([0-9]|[12][0-9])_v1$/.exec(question.id);
  if (!id || id[1] !== gameId) return null;
  const prefix = lessons[gameId][0] + '. ';
  if (!question.question.startsWith(prefix)) return null;
  const body = question.question.slice(prefix.length);
  const noRake = 'No Rake Or Further Betting. ';
  const rounding = ' Round To Two Decimal Places.';
  const prompt = localize(prompts, body.slice(body.startsWith(noRake) ? noRake.length : 0,
    body.endsWith(rounding) ? -rounding.length : undefined));
  if (!prompt) return null;
  return {
    title: trainingPortugueseTitle(gameId),
    prompt: (body.startsWith(noRake) ? 'Sem comissão nem novas apostas. ' : '') + prompt +
      (body.endsWith(rounding) ? ' Arredonde para duas casas decimais.' : ''),
  };
}

// Called only after the server supplies feedback. Translate its stated result
// without deriving it from the prompt or evaluating anything locally.
export function portugueseExplanation(text) {
  if (typeof text !== 'string' || !text.endsWith('.')) return null;
  const parts = text.slice(0, -1).split(' Result = ');
  if (parts.length !== 2) return advancedExplanation(text);
  const reason = localize(reasons, parts[0]);
  const result = portugueseOption(parts[1]);
  return reason && result ? reason + ' Resultado = ' + result + '.' : null;
}

export function portugueseMethod(method) {
  if (!Object.hasOwn(methods, method)) return null;
  const [title, reminder] = methods[method];
  return { method: title, reminder };
}
