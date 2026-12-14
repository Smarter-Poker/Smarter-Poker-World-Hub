import { lessons } from './catalogLessons.mjs';
export { lessons };
function problem(kind, seed, index) {
  const n = 6 + (seed * 11 + index * 7) % 88;
  const b = 10 + (index * 3 + seed) % 35;
  const p = n * 10;
  const c = b * 2;
  const s = 10 + seed + index;
  const x = 2 + (seed + index) % 8;
  const y = 3 + (seed * 3 + index) % 7;
  const total = n + b + s;
  const first = n / total;
  const second = (b / total) * (n / (n + s)) + (s / total) * (n / (n + b));
  const stacks = `Three Players Have ${n}, ${b} And ${s} Chips Respectively. Under Standard ICM, For The First Player,`;
  const gain = b + x;
  const risk = `Folding Is Worth ${p} Prize Units. Calling And Winning Is Worth ${p+gain}, Losing Is Worth ${p-b}. No Ties.`;
  const bet = `Heads Up, The Pot Is ${p} Chips Before A Bet Of ${c}.`;
  const jam = `Heads Up, You Face An All-In Bet Of ${c} Chips Into ${p}. You Cover.`;
  const blind = `Blinds Are ${b}/${c} Chips With No Antes.`;
  const over = p+n*x;
  const ev = n*(p+2*c)/100-c;
  const chip = 'Chips';
  const pct = '%';
  const unit = 'Prize Units';
  const points = 'Percentage Points';
  const paid = 100 + seed;
  switch (kind) {
    case 'first': return [stacks+' What Is The Chance Of First Place?',100*first,pct,`First Place Uses Chip Share. Divide ${n} By ${total}.`];
    case 'second': return [stacks+' What Is The Chance Of Exactly Second Place?',100*second,pct,`Sum Both Paths To Second. (${b}/${total}) × (${n}/${n+s}) + (${s}/${total}) × (${n}/${n+b}).`];
    case 'prize': return [stacks+` What Is The Expected Payout If First Pays ${paid}, Second Pays 50 And Third Pays Zero Prize Units?`,paid*first+50*second,unit,`Weight First By ${n}/${total}. Weight Second By (${b}/${total}) × (${n}/${n+s}) + (${s}/${total}) × (${n}/${n+b}). Multiply By The Respective Prizes And Add.`];
    case 'headsUp': return [`Heads Up With ${n} Chips Against ${p}. First Pays ${paid} Prize Units, Second Pays ${b}. What Is Your ICM Payout Equity?`,b+(paid-b)*n/(n+p),unit,`Start With ${b} Guaranteed. Add Your Chip Share ${n}/${n+p} Times The Extra ${paid-b}.`];
    case 'risk': return [risk+' What Win Rate Makes Calling Break Even Against Folding?',100*b/(b+gain),pct,`You Risk ${b} To Gain ${gain}. Divide The Risk By The Full Swing Of ${b+gain}.`];
    case 'premium': return [risk+` The Chip Break-Even Rate Is ${x+12}%. How Many Percentage Points Higher Is The Payout Break-Even Rate?`,100*b/(b+gain)-x-12,points,`The Payout Threshold Is ${b}/${b+gain}. Convert To Percent And Subtract ${x+12} Points.`];
    case 'satellite': return [`There Are ${p} Players Left And ${p-b} Identical Seats. Exactly One Player Busts Each Hand, With No New Entries. How Many Eliminations Until Every Survivor Wins A Seat?`,b,'Eliminations',`Subtract ${p-b} Seats From ${p} Players.`];
    case 'ladder': return [`The Next Three Guaranteed Payouts Are ${p}, ${p+b} And ${p+b+s} Prize Units Starting At Your Current Guarantee. What Is The Total Gain After Both Jumps?`,b+s,unit,`The Two Gains Are ${b} And ${s}. Add Them Once.`];
    case 'bounty': return [`You Alone Eliminate A Player With A ${p} Unit Bounty. ${b}% Is Paid Immediately And The Rest Added To Your Bounty. How Much Is Added?`,p*(100-b)/100,'Bounty Units',`The Unpaid Share Is ${100-b}% Of ${p}.`];
    case 'knockout': return [`Two Knockouts Pay You ${n} And ${s} Bounty Units Immediately. You Also Split A Separate ${c} Unit Cash Bounty Equally With One Other Player. What Is Your Total Immediate Reward?`,n+s+b,'Bounty Units',`Add ${n} + ${s} + Half Of ${c}.`];
    case 'cover': return [`You Start With ${p+s} Chips, Your Only Opponent With ${p}. Both Commit The Effective Stack. How Many Chips Do You Keep Behind?`,s,chip,`Only ${p} Can Be Matched. Subtract It From ${p+s}.`];
    case 'side': return [`Three Players Put In ${n}, ${n+b} And ${n+b} Chips Total. No Other Chips. How Large Is The Side Pot?`,2*b,chip,`The Two Deeper Players Each Put In ${b} Beyond The Short Stack.`];
    case 'ante': return [`Blinds Are ${b}/${c} With A Single Big Blind Ante Of ${c}. A Raise To ${p+c} Wins Uncontested From The Button. How Many Chips Does The Button Profit?`,b+2*c,chip,`The Raise Is Returned. The Profit Is Both Blinds And One Ante, ${b} + ${c} + ${c}.`];
    case 'orbit': return [`Blinds Are ${b}/${c} With A Single Big Blind Ante Of ${c}. You Have ${p+5*b} Chips. After Posting Each Blind Once And Folding Every Hand, What Remains?`,p,chip,`Posting Costs ${b} + ${c} + ${c}. Subtract That From ${p+5*b}.`];
    case 'clock': return [`A Level Has ${n} Minutes Left. Hands Take Exactly ${b} Seconds Each Without Pauses. Starting Now, How Many Full Hands Fit Before Or At The Bell?`,Math.floor(60*n/b),'Hands',`Divide ${60*n} Seconds By ${b} And Drop Any Fractional Hand.`];
    case 'levels': return [`You Keep ${p*c} Chips As The Big Blind Rises From ${b} To ${c}. How Many Big Blinds Do You Have At The New Level?`,p,'BB',`Divide ${p*c} By The New Blind Of ${c}.`];
    case 'entry': return [`A Tournament Guarantees ${(p+b)*n} Prize Units. Each Of ${p} Entries Contributes ${n} To The Pool After Fees. What Overlay Is Needed?`,b*n,unit,`Subtract ${p} × ${n} From The Guarantee.`];
    case 'fees': return [`A Session Includes ${n} Single-Entry Games. Each Costs ${p+b} Units, Including A Fee Of ${b}. What Is The Total Fee?`,n*b,'Units',`Multiply ${n} Games By ${b} Per Game.`];
    case 'jackpot': return [`A Spin Prize Pool Is ${x} Times One ${p} Unit Entry. First Pays ${100-b}% Of The Pool. What Does First Pay?`,x*p*(100-b)/100,unit,`Multiply ${x} × ${p}, Then Take ${100-b}%.`];
    case 'depth': return [`Two Players Start With ${p+s} And ${p} Chips. The Big Blind Is ${b}. What Is Their Effective Depth In Big Blinds?`,p/b,'BB',`Divide The Smaller Stack Of ${p} By ${b}.`];
    case 'deep': return [`Two Deep Stacks Each Start With ${250+n} BB. Both Have Invested ${x} BB. The Flop Pot Including Dead Money Is ${2*x+1.5} BB. What Is The Flop SPR?`,(250+n-x)/(2*x+1.5),'SPR',`Divide ${250+n-x} BB Remaining By The Flop Pot Of ${2*x+1.5} BB.`];
    case 'short': return [`You Have ${x+3} Big Blinds With A Big Blind Of ${c} Chips. You Pay A Total Of ${b} Chips And Fold. How Many Chips Remain?`,(x+3)*c-b,chip,`Multiply ${x+3} By ${c}, Then Subtract ${b}.`];
    case 'spr': return [`The Flop Pot Is ${p} Chips With ${p+s} Behind Against ${p+2*s}. What Is The Stack-To-Pot Ratio?`,(p+s)/p,'SPR',`Divide The Effective Remaining Stack Of ${p+s} By ${p}.`];
    case 'check': return [`The Turn Pot Is ${p} Chips With ${p+c} Behind Each. Both Players Check. What Is The River SPR Before Any Bet?`,(p+c)/p,'SPR',`Neither Stack Nor Pot Changes. Divide ${p+c} By ${p}.`];
    case 'jam': return [jam+' What Equity Breaks Even On A Call?',100*c/(p+2*c),pct,`Divide The Call Of ${c} By The Final Pot Of ${p+2*c}.`];
    case 'jamEV': return [jam+` You Have ${n}% Equity. What Is The Chip EV Of Calling Relative To Folding?`,ev,chip,`Multiply The Final Pot Of ${p+2*c} By ${n}%, Then Subtract The ${c} Call.`];
    case 'steal': return [`An Unopened Pot Contains ${b} Chips. You Risk ${s+b} And Lose That Entire Amount Unless Everyone Folds. What Fold Rate Breaks Even?`,100*(s+b)/(s+2*b),pct,`Risk Is ${s+b}, Reward Is ${b}. Divide Risk By Their Sum.`];
    case 'resteal': return [blind+` An Opener Raises To ${2*c+n}. You Reraise From The Button To ${2*(2*c+n)+b} And All Fold. How Many Chips Do You Win Net?`,b+3*c+n,chip,`Win Both Blinds And The Open, ${b} + ${c} + ${2*c+n}. Your Reraise Comes Back.`];
    case 'squeeze': return [blind+` An Opener Raises To ${2*c+n}, One Player Calls, Then You Squeeze From The Button And All Fold. What Is Your Net Profit?`,b+c+2*(2*c+n),chip,`Add Both Blinds And Two Contributions Of ${2*c+n}.`];
    case 'open': return [blind+` Action Folds To The Button Who Raises To ${2*c+n}. Only The Big Blind Calls. What Is The Flop Pot?`,b+2*(2*c+n),chip,`The Small Blind Leaves ${b}. Both Live Players Have ${2*c+n} In Front.`];
    case 'threeBet': return [blind+` A Player Opens To ${2*c}. The Button Three-Bets To ${4*c+n}. Only The Opener Calls. What Is The Flop Pot?`,b+c+2*(4*c+n),chip,`Count Both Folded Blinds And Two Matched Contributions Of ${4*c+n}.`];
    case 'fourBet': return [blind+` A Player Opens To ${2*c}, The Button Raises To ${6*c}, Then The Opener Raises To ${12*c+n}. Only The Button Calls. What Is The Flop Pot?`,b+c+2*(12*c+n),chip,`Both Live Players Match ${12*c+n}. Add Dead Blinds Of ${b+c}.`];
    case 'blind': return [blind+` Everyone Folds To The Small Blind Who Raises To ${2*c+n}. How Much More Must The Big Blind Call?`,c+n,chip,`Subtract The Posted ${c} From The Raise To ${2*c+n}.`];
    case 'huLimp': return [blind+` Heads Up, The Button Completes From The Small Blind And The Big Blind Raises To ${2*c+n}. How Much More Must The Button Call?`,c+n,chip,`The Button Has Paid ${c} In Total. Subtract It From ${2*c+n}.`];
    case 'topTwo': return [stacks+` What Is The Chance Of Winning A Prize If The Top Two Are Paid Equally?`,100*(first+second),'%',`Add First Place (${n}/${total}) To Second Place ((${b}/${total}) × (${n}/${n+s}) + (${s}/${total}) × (${n}/${n+b})). Convert To Percent.`];
    case 'limp': return [blind+` The Button Limps, The Small Blind Completes And The Big Blind Raises To ${2*c+n}. How Much More Must The Button Call?`,c+n,chip,`The Button Already Paid ${c}. Deduct It From ${2*c+n}.`];
    case 'defend': return [blind+` The Button Raises To ${2*c+n}, The Small Blind Folds. What Percentage Of The Final Pot Is The Big Blind's Additional Call?`,100*(c+n)/(b+2*(2*c+n)),pct,`The Call Is ${c+n}. The Matched Pot Including The Folded Blind Is ${b+2*(2*c+n)}.`];
    case 'call': return [bet+' You Close The Action. What Percentage Of The Final Pot Do You Pay To Call?',100*c/(p+2*c),pct,`Divide ${c} By The Original Pot Plus Both Bets, ${p+2*c}.`];
    case 'lead': return [`The Preflop Caller Leads ${c} Chips Into ${p} On The Flop. You Call Heads Up. What Is The Turn Pot?`,p+2*c,chip,`Both Players Add ${c} To The Original ${p}.`];
    case 'raise': return [`You Check A Pot Of ${p} Chips. Your Opponent Bets ${c}. You Raise To ${3*c} Total And Get Called. What Is The New Pot?`,p+6*c,chip,`Count Two Matched Contributions Of ${3*c} Plus The Starting Pot. The First Bet Is Included.`];
    case 'price': return [`You Bet ${c} Chips Into ${p} And Face A Raise To ${3*c}. What Percentage Of The Final Pot Is Your Additional Call?`,100*2*c/(p+6*c),pct,`Call ${2*c} More To Complete A Pot Of ${p+6*c}.`];
    case 'ev': return [bet+` On The River Your Equity Is ${n}%. What Is Call EV Relative To Folding?`,ev,chip,`Your Expected Return Is ${n}% Of ${p+2*c}. Subtract The Call Of ${c}.`];
    case 'value': return [`When Called On The River You Win ${50+x}% And Lose The Rest. Your Bet Is ${p} Chips. What Is Your Expected Net Gain From Just The Two New Bets When Called?`,p*2*x/100,chip,`Gain Or Lose ${p}. The Difference Between Win And Loss Rates Is ${2*x} Percentage Points.`];
    case 'called': return [`A River Bet Of ${p} Chips Is Called ${b}% Of The Time, Never Raised. You Always Win. How Much More Does Betting Earn Than Checking Back?`,p*b/100,chip,`The Original Pot Is Won Either Way. Multiply The Extra ${p} By ${b}%.`];
    case 'catch': return [bet+' You Beat All Bluffs And Lose To All Value. What Bluff Share Among Bets Makes Calling Break Even?',100*c/(p+2*c),pct,`Risk ${c} To Win ${p+c}. Divide The Risk By ${p+2*c}.`];
    case 'bluff': return [`You Bet ${c} Chips Into ${p} With No Equity When Called. What Fold Rate Gives Zero EV?`,100*c/(p+c),pct,`Folds Win ${p}. Calls Lose ${c}. Divide The Loss By The Sum Of The Two Amounts.`];
    case 'probe': return [`The Flop Checks Through With ${p} Chips In The Pot. The First Player Bets ${c} On The Turn. What Percentage Of The Pot Is That Probe?`,100*c/p,pct,`Divide The Probe Of ${c} By The Pot Before The Bet, ${p}.`];
    case 'size': return [`The Pot Is ${p*10} Chips. A Bet Is Exactly ${b}% Of The Pot. How Many Chips Are Bet?`,n*b,chip,`Multiply ${p*10} By ${b}/100.`];
    case 'barrel': return [`Heads Up With ${p} Chips On The Flop, You Bet Half Pot On Flop, Turn And River. All Three Bets Are Called. What Is The Final Pot?`,8*p,chip,`A Matched Half-Pot Bet Doubles The Pot. The Pots Are ${2*p}, ${4*p} And ${8*p}.`];
    case 'over': return [`An Overbet Of ${over} Chips Goes Into ${p}. What Percentage Of The Pot Is Bet?`,100*over/p,pct,`Use The Pot Before The Bet. Divide ${over} By ${p} And Convert To Percent.`];
    case 'overCall': return [`A River Overbet Of ${over} Chips Goes Into ${p}. What Equity Breaks Even On A Call?`,100*over/(p+2*over),pct,`Divide The Call Of ${over} By The Final Pot Of ${p+2*over}.`];
    case 'overFold': return [`You Bluff ${over} Chips Into ${p} With No Equity. What Fold Rate Makes This Overbet Break Even?`,100*over/(p+over),pct,`Divide The Risk Of ${over} By Risk Plus Reward, ${p+over}.`];
    case 'mdf': return [`Against A ${c} Chip Bet Into ${p}, What Total Defense Frequency Makes A Zero-Equity Bluff Break Even? Assume Any Defense Defeats The Bluff.`,100*p/(p+c),pct,`Subtract The Break-Even Fold Rate ${c}/${p+c} From One.`];
    case 'multi': return [`A Flop Pot Of ${p} Chips Faces A Bet Of ${c} And Two Full Calls. What Is The Turn Pot?`,p+3*c,chip,`Add Three Contributions Of ${c} To ${p}.`];
    case 'plo': return [`In Pot-Limit Omaha The Pot Is ${p} Chips Before A Bet Of ${c}. You Have Ample Chips And Nothing Invested This Street. What Is Your Maximum Raise To In Total?`,p+3*c,chip,`Call ${c} First. The Pot Becomes ${p+2*c}. Add That As The Raise.`];
    case 'ploRaise': return [`In Pot-Limit Omaha You Bet ${c} Chips Into ${p}. One Player Calls. A Third Player With Ample Chips And No Prior Street Contribution Raises Pot. How Much More Must You Call?`,p+3*c,chip,`After Matching ${c}, The Third Player Can Raise By ${p+3*c}. Your Original Bet Already Covers The Call Portion.`];
    case 'ploHands': return [`Across ${n} Four-Card Omaha Starting Hands, How Many Two-Card Hole Selections Are There In Total? Count Selections Separately For Each Deal.`,6*n,'Selections',`You Must Use Exactly Two Hole Cards. Four Choose Two Gives Six Pairs Per Deal. Multiply Six By ${n}.`];
    case 'rake': return [`The Pot Is ${100*n} Chips. Rake Is ${x}% Capped At ${b*x} Chips. How Much Rake Is Taken?`,Math.min(n,b)*x,chip,`Compare The Uncapped ${n*x} With The Cap Of ${b*x}. Take The Smaller Amount.`];
    case 'net': return [`Across ${s} Hands Your Gross Profit Is ${p+b} Chips Before ${b} In Rake. What Is The Net Profit Per Hand?`,p/s,'Chips Per Hand',`Subtract ${b} From ${p+b}. Divide The Net By ${s} Hands.`];
    case 'rakedCall': return [bet+` The Final Pot Will Lose ${x} Chips To Rake If You Call. What Equity Breaks Even?`,100*c/(p+2*c-x),pct,`Divide The Call Of ${c} By The Net Pot Of ${p+2*c-x}.`];
    case 'straddle': return [blind+` A Live Straddle Is ${2*c}. Action Folds To A Player Who Has Posted Nothing. That Player Raises To ${4*c+n} And Everyone Else Folds. What Is The Net Profit?`,b+3*c,chip,`The Raise Is Returned. Add ${b}, ${c} And ${2*c}.`];
    case 'straddleDepth': return [blind+` With A Live Straddle Of ${2*c}, How Many Straddles Are In A Stack Of ${p*c} Chips?`,p/2,'Straddles',`Divide ${p*c} By The Straddle Of ${2*c}.`];
    case 'straddleCall': return [blind+` You Straddle To ${2*c}. The Button Raises To ${4*c+n}. How Many More Chips Match The Raise?`,2*c+n,chip,`Subtract Your Posted ${2*c} From ${4*c+n}.`];
    case 'outs': return [`On The Turn With ${index+4} Clean Outs And 46 Equally Likely Unseen Cards, What Is The Chance Of Hitting On The River?`,100*(index+4)/46,pct,`One Card Remains. Divide ${index+4} By 46.`];
    case 'denial': return [`A Turn Bet Forces A Fold. If Checked Through Instead, The Folding Player Would Have ${b}% Equity In A ${p} Chip Pot. With No Future Betting, How Much Expected Pot Share Is Surrendered?`,p*b/100,chip,`Multiply The Pot Of ${p} By The Equity Of ${b}%.`];
    case 'combos': return [`A Hold’em Range Includes All Combinations Of ${x} Pocket Pair Ranks And ${y} Distinct Suited Non-Pair Classes. No Cards Are Removed. How Many Combinations?`,6*x+4*y,'Combinations',`Each Pair Has Six Combinations And Each Suited Class Has Four. Add ${6*x} And ${4*y}.`];
    case 'range': return [`Of ${p+b} Equally Weighted Combinations, ${b} Are Removed By The Board. What Percentage Remains?`,100*p/(p+b),pct,`There Are ${p} Survivors Out Of ${p+b} Original Combinations.`];
    case 'nut': return [`One Range Has ${x} Nut Combinations Out Of ${n+20} Equally Weighted Holdings. Another Has None. What Is The First Range's Nut Frequency?`,100*x/(n+20),pct,`Divide Its ${x} Nut Combinations By Its Own ${n+20} Holdings.`];
    case 'mix': return [`A Strategy Bets On Rolls 1 Through ${n} Inclusive On A Uniform 1 To 100 Draw. Across ${p} Trials, What Is The Expected Number Of Bets?`,p*n/100,'Bets',`The Bet Probability Is ${n}%. Multiply By ${p} Trials.`];
    case 'sample': return [`A Log Contains ${p} Decisions. ${b} Are Excluded. Of The Rest, ${x} Are Raises. What Is The Raise Rate Among Included Decisions?`,100*x/(p-b),pct,`Divide ${x} Raises By ${p-b} Eligible Decisions.`];
    case 'rate': return [`A Study Sample Has ${n} Bets And ${b} Checks, With No Other Actions. What Is The Observed Betting Frequency?`,100*n/(n+b),pct,`Divide ${n} Bets By All ${n+b} Decisions.`];
    case 'gap': return [`One Range Has ${50+b}% Equity And Another Has ${50-b}% In The Same Matchup. What Is The Absolute Gap?`,2*b,points,`Subtract ${50-b} From ${50+b} In Percentage Points.`];
    case 'weighted': return [`A Range Has Two Groups. The First Has ${n}% Of The Weight And ${b}% Equity. The Rest Has 60% Equity. What Is The Weighted Equity?`,(n*b+(100-n)*60)/100,pct,`Weight ${b}% By ${n}% And 60% By ${100-n}%, Then Add.`];
    case 'lock': return [`A Model Locks The Fold Rate At ${n}% Instead Of ${b}%. Across 100 Decisions, What Is The Change In Expected Folds? Use A Negative Number For A Decrease.`,n-b,'Folds',`Subtract The Old Expected Count Of ${b} From The New Count Of ${n}.`];
    case 'bluffEV': return [`A Model Folds ${b}% Against A Bluff Of ${c} Chips Into ${p}. The Bluff Always Loses If Called. What Is Its Net EV?`,(p*b-c*(100-b))/100,chip,`Win ${p} With Probability ${b}% And Lose ${c} With Probability ${100-b}%. Subtract Expected Loss From Expected Gain.`];
    default: throw new Error('Missing lesson calculation');
  }
}

const display = (v, unit) => Math.round((v + Math.sign(v) * 1e-9) * 100) / 100 + (unit === '%' ? '%' : ' ' + unit);

export function buildCatalogExercise(gameId, slot) {
  if (!Object.hasOwn(lessons, gameId) || !Number.isInteger(slot) || slot < 0 || slot >= 30) return null;
  const seed = Object.keys(lessons).indexOf(gameId);
  const [title, ...topics] = lessons[gameId];
  const kind = topics[slot % topics.length];
  const [prompt, value, unit, reason] = problem(kind, seed, Math.floor(slot / topics.length));
  const answer = display(value, unit);
  const signed = ['ev', 'jamEV', 'lock', 'bluffEV'].includes(kind);
  const step = Number.isInteger(value) ? Math.max(1, Math.round(Math.abs(value) / 8)) : Math.max(.13, Math.abs(value) / 10);
  const candidates = new Set([answer]);
  const below = (seed + slot + Math.floor(slot / 6)) % 4;
  const offsets = Array.from({ length: 8 }, (_, i) => i < below ? i - below : i - below + 1);
  offsets.push(-4, -3, -2, -1);
  for (const factor of offsets) {
    const choice = value + factor * step;
    if ((!signed && choice < 0) || (unit === '%' && kind !== 'over' && choice > 100)) continue;
    candidates.add(display(choice, unit));
    if (candidates.size === 4) break;
  }
  if (candidates.size !== 4 || !Number.isFinite(value)) throw new Error('Invalid choices for ' + gameId);
  const values = [...candidates];
  const index = (slot * 7 + seed + Math.floor(slot / 8)) % 4;
  [values[0], values[index]] = [values[index], values[0]];
  const options = values.map((text,i) => ({ id: 'abcd'[i], text, label: text }));
  return {
    id: `curated_${gameId}_L1_exercise_${slot}_v1`, gameId, level: 1, type: 'CONCEPT',
    source: 'CURATED_SCENARIO', dataQuality: 'CURATED',
    evidenceDisclosure: 'Calculated exercise using stated assumptions. No solver action advice.',
    question: title + '. ' + (['jam','jamEV','call','ev','catch','overCall','price','overFold','bluff','bluffEV','mdf','called','value','defend'].includes(kind) ? 'No Rake Or Further Betting. ' : '') + prompt + (Number.isInteger(value) ? '' : ' Round To Two Decimal Places.'),
    scenario: { isConceptQuestion: true, isCatalogExercise: true, description: title, variant: gameId === 'cash-005' ? 'plo4' : 'nlh' },
    options, correctAnswer: options[index].id, correctAnswerText: answer,
    explanation: reason + ' Result = ' + answer + '.',
  };
}

export function matchesCatalogExercise(question) {
  const slot = Number(/_exercise_(\d+)_v1$/.exec(question?.id)?.[1]);
  const expected = buildCatalogExercise(question?.gameId, slot);
  const scenario = question?.scenario;
  return Boolean(expected && scenario && !question.heroCards && !question.boardCards &&
    ['id','gameId','source','type','dataQuality','question','correctAnswer',
      'correctAnswerText','evidenceDisclosure','explanation'].every(k => question[k] === expected[k]) &&
    Object.entries(expected.scenario).every(([key,value]) => scenario[key] === value) &&
    Object.keys(scenario).every(k => Object.hasOwn(expected.scenario, k) ||
      (['action','context'].includes(k) && scenario[k] === '')) &&
    question.options?.length === 4 && expected.options.every((choice,i) =>
      Object.entries(choice).every(([key,value]) => question.options[i]?.[key] === value)));
}
