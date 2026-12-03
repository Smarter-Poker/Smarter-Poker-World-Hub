/** /learn SEO guides (2026-12-03): six long form guides from the best Smarter.Poker social topics.
 *  Same shape as every lesson plus optional metaTitle, metaDescription and faq [{question, answer}].
 *  Plain case; Title Cased by ../lessons.js. Prose stays inside the 350-700 word law; the FAQ adds the rest. */
export const GUIDE_LESSONS = [
  {
    "slug": "ace-jack-facing-a-3-bet",
    "title": "How To Play Ace-Jack Facing A 3-Bet",
    "category": "Preflop",
    "metaTitle": "How To Play Ace-Jack Facing A 3-Bet | Poker Strategy",
    "metaDescription": "Ace-jack facing a 3-bet: when to call, when to fold and when to 4-bet, with real equity numbers, position rules and the mistakes that cost the most BB.",
    "summary": "Facing a 3-bet, ace-jack is a hand you call in position against a wide range, fold out of position against a tight one, and only 4-bet as an occasional bluff, because it is dominated by the very hands a strong 3-bet range contains.",
    "sections": [
      {
        "heading": "Why Ace-Jack Is A Trap Hand",
        "paragraphs": [
          "Ace-jack looks strong because it beats most random hands. The problem is that a 3-bet is not a random hand. When a careful player re-raises, their range leans toward pocket queens, kings, aces and ace-king, and against that group ace-jack is in terrible shape. Ace-jack offsuit has only about 25% equity against queens or better plus ace-king, and ace-jack suited has about 29%.",
          "The real damage happens after the flop. When you hit your ace you often face an opponent holding ace-king or ace-queen, so your top pair is outkicked and you lose a big pot. When you hit your jack, an overpair is waiting. Hands that are dominated win small pots and lose large ones, and that is exactly how ace-jack bleeds BB over time."
        ]
      },
      {
        "heading": "The Price Of Calling",
        "paragraphs": [
          "Run the numbers on a common spot. The cutoff opens to 2.5 BB, the button 3-bets to 7.5 BB and the blinds fold. The pot is now 11.5 BB and the cutoff must call 5 BB more to see a flop. That is 5 BB to win a final pot of 16.5 BB, so the call needs about 30% equity before you count anything else.",
          "Against a tight 3-bet range, ace-jack offsuit has less than that, and it will also realise less than its raw equity because it is hard to play after the flop. Against a wide button range that includes ace-queen, suited aces, suited broadways and some bluffs, ace-jack offsuit climbs to about 41% and ace-jack suited to about 44%, which makes a call reasonable, especially when you will have position."
        ]
      },
      {
        "heading": "Position Changes Everything",
        "paragraphs": [
          "In position, you act last on every street. You can check behind when you are unsure, take free cards and control the size of the pot. That is why calling a 3-bet with ace-jack suited on the button against a cutoff or blind 3-bet is often fine. You realise more of your equity and you can fold cheaply when the board goes wrong.",
          "Out of position, the same hand becomes a problem. If you open ace-jack from early position and the button 3-bets, you will be guessing on every street against a player who sees your action first. Most solid strategies simply fold ace-jack offsuit here, and treat ace-jack suited as a close decision that depends on how wide the 3-bettor is."
        ]
      },
      {
        "heading": "When A 4-Bet Makes Sense",
        "paragraphs": [
          "Ace-jack is too weak to 4-bet for value against most players, because the hands that call a 4-bet crush it. It can work as an occasional bluff against an aggressive player who 3-bets very wide. The ace in your hand is a blocker, which means it removes some of the aces and ace-king combinations from their range, and that makes a fold more likely.",
          "Keep these bluffs rare and choose them by opponent, not by mood. Against a player who rarely 3-bets, fold ace-jack and move on. Against a player who 3-bets everything, call in position more often and mix in an occasional small 4-bet. The worst habit is calling out of position by default because ace-jack feels too pretty to fold."
        ]
      },
      {
        "heading": "A Simple Plan To Follow",
        "paragraphs": [
          "Ask three questions every time. Who 3-bet, and how wide do they do it? Will I have position after the flop? Is my ace-jack suited or offsuit? Tight opponent and no position means fold. Wide opponent and position means call. Very wide opponent and a good image means an occasional 4-bet. Drill the spot until the answer comes without thinking, then the hand stops costing you."
        ]
      }
    ],
    "faq": [
      {
        "question": "Should I ever fold ace-jack preflop?",
        "answer": "Yes. Folding ace-jack offsuit to a 3-bet from a tight player when you are out of position is a standard, winning fold. It has about 25% equity against a range of queens or better plus ace-king, and it plays badly after the flop."
      },
      {
        "question": "Is ace-jack suited much better than offsuit?",
        "answer": "It is a little better. Suited ace-jack gains a few percent of equity and can make the nut flush, so it is the version you call with in position. It is still dominated by ace-king and ace-queen."
      },
      {
        "question": "Can I 4-bet ace-jack as a bluff?",
        "answer": "Occasionally, against an aggressive player who 3-bets very wide. The ace blocks some of their strongest hands. Against a tight player it is a losing bluff, so fold instead."
      },
      {
        "question": "How do I practise this spot?",
        "answer": "Use the Smarter.Poker facing a 3-bet drill and the Preflop Range Lab to repeat the decision with different positions and opponents until it is automatic."
      },
      {
        "question": "Does stack depth change how I play ace-jack against a 3-bet?",
        "answer": "Yes. With deeper stacks the domination problem gets worse, because you can lose more when your top pair is outkicked, so fold more often. With shorter stacks, such as 25 BB in a tournament, ace-jack can become a hand you are happy to move all in with."
      }
    ],
    "related": [
      "facing-a-3-bet",
      "3-bet-sizing",
      "blockers",
      "how-to-play-pocket-pairs-preflop"
    ],
    "glossary": [
      "3-bet",
      "4-bet",
      "blocker",
      "out-of-position",
      "in-position"
    ],
    "train": {
      "game": "cash-008",
      "tool": "/hub/preflop-charts"
    }
  },
  {
    "slug": "why-limping-loses-money",
    "title": "Why Limping Loses Money",
    "category": "Preflop",
    "metaTitle": "Why Limping Loses Money In Poker And What To Do Instead",
    "metaDescription": "Why open limping is a losing habit: no fold equity, bigger multiway pots and a free look for the BB. Learn the raise-or-fold rule and when a limp is fine.",
    "summary": "Open limping loses because it gives up the chance to win the blinds right away, invites several players into the pot with you, and lets the big blind see a flop for free, so the strong default is to raise or fold when you are first in.",
    "sections": [
      {
        "heading": "What Limping Gives Away",
        "paragraphs": [
          "Limping means calling the big blind instead of raising when nobody has entered the pot. It feels safe because it costs only 1 BB. In practice it is one of the most expensive habits a player can have, because it throws away the single biggest advantage of acting first: the chance to win the pot without a fight.",
          "When you open to 2.5 BB, the 1.5 BB already in the middle from the blinds is there to be won. Every time everyone folds, you collect it. A limp almost never wins that way. The big blind gets to see a flop for no extra cost, and the small blind can complete for half a big blind. You have turned a pot you could take now into a pot you must earn later."
        ]
      },
      {
        "heading": "Limped Pots Get Crowded",
        "paragraphs": [
          "A limp tells the table you do not want to put in much. Players behind you will happily call with almost anything, and aggressive players will raise to punish you. Either way, you end up in spots you did not choose. Multiway pots make strong hands less valuable, because more opponents means more chances that someone outdraws you.",
          "Limping also shrinks your edge when you do hold a good hand. Pocket kings that limp may see five players and a flop full of straight and flush cards. The same kings, raised, usually play against one opponent in a pot where they are a big favourite. Raising builds the pot when you are ahead and thins the field when you are not."
        ]
      },
      {
        "heading": "Your Hand Becomes Easy To Read",
        "paragraphs": [
          "Most players who limp do it with middling hands such as small suited cards, weak aces and low pairs. Observant opponents notice. Once they know your limping range is weak and capped, they raise it constantly, and you face a choice between folding the money you already put in or calling out of position with a hand that wanted to see a cheap flop.",
          "A raise-first strategy hides your hand. Because you raise both your strong hands and your playable speculative hands, an opponent cannot tell which one you have. That balance is what makes your later bets believable."
        ]
      },
      {
        "heading": "A Quick Example",
        "paragraphs": [
          "Picture a typical hand. You limp from middle position with king, ten offsuit. The cutoff limps behind, the button limps, the small blind completes and the big blind checks. Five players see a flop of king, eight, five and you have top pair with a weak kicker. Any bet you make can be called by a better king, a set, or a draw, and you will often be guessing on the turn and river.",
          "Now replay it with a raise to 2.5 BB. The cutoff and button fold, the blinds fold, and you win 1.5 BB with no risk. Or the big blind calls and you play the same flop against one opponent, in position, with the betting lead. The raised version wins more pots outright and leaves you with far easier decisions in the ones that continue."
        ]
      },
      {
        "heading": "When A Limp Is Fine",
        "paragraphs": [
          "There are exceptions. Over-limping behind players who already limped can be reasonable with small pairs and suited connectors, because the price is good and you are getting implied odds. Completing from the small blind in some solver strategies is also legitimate. These are specific spots with a reason, not a default.",
          "If you are first into the pot, the simple rule is raise or fold. Use opening ranges by position: tight from early seats, wider from the cutoff and button. That one habit removes a large leak from most beginner and intermediate games."
        ]
      }
    ],
    "faq": [
      {
        "question": "Is limping ever a good idea?",
        "answer": "Sometimes. Over-limping behind other limpers with small pairs or suited connectors can be fine, and completing in the small blind appears in some strategies. Open limping as your default first-in play is the leak to fix."
      },
      {
        "question": "What should I do instead of limping?",
        "answer": "Raise or fold when you are first in. A raise to around 2.5 BB online, or a little more in live games, wins the blinds often and keeps pots heads up."
      },
      {
        "question": "Why do so many players limp?",
        "answer": "It feels cheap and safe, and it avoids getting re-raised. Over many hands it costs more than it saves because it gives up fold equity and creates difficult multiway pots."
      },
      {
        "question": "How do I build a raise-first range?",
        "answer": "Start with a position based opening chart, such as the Smarter.Poker Preflop Range Lab, and drill opening decisions seat by seat until raising feels natural."
      },
      {
        "question": "Is it ok to limp in live low stakes games?",
        "answer": "Live games often have many limpers, which makes over-limping with speculative hands more reasonable. When you are first in, raising is still the stronger default, and raising a little bigger works well against players who call too often."
      }
    ],
    "related": [
      "preflop-ranges-by-position",
      "button-opening-range",
      "big-blind-defense"
    ],
    "glossary": [
      "rfi",
      "fold-equity",
      "range",
      "blinds"
    ],
    "train": {
      "game": "cash-001",
      "tool": "/hub/preflop-charts"
    }
  },
  {
    "slug": "c-betting-dry-vs-wet-boards",
    "title": "C-Betting On Dry Vs Wet Boards",
    "category": "Postflop",
    "metaTitle": "C-Betting On Dry Vs Wet Boards: Size And Frequency",
    "metaDescription": "How board texture changes your continuation bet: small and often on dry boards, bigger and more selective on wet boards, with break-even math and examples.",
    "summary": "On dry boards you can continuation bet small and often because your range hits them better and your opponent rarely has a strong draw, while on wet boards you should check more and bet bigger with a smaller, stronger range.",
    "sections": [
      {
        "heading": "What Makes A Board Dry Or Wet",
        "paragraphs": [
          "A dry board has few ways for hands to connect. King, seven, two with three different suits is a classic example: no flush draw, almost no straight draws, and only a few hands improve on the turn. A wet board is the opposite. Nine, eight, seven with two hearts gives straights, straight draws, flush draws and two pair combinations to many hands.",
          "Texture matters because it changes two things at once: how often each player has a strong hand right now, and how much the next card can change who is ahead. Your continuation bet, the bet you make on the flop after raising before it, should respond to both."
        ]
      },
      {
        "heading": "Dry Boards: Small And Often",
        "paragraphs": [
          "On a dry, high card board the preflop raiser usually has the range advantage. You hold more strong kings and overpairs, while the caller has many small and medium hands that missed. Because draws are rare, there is little risk in giving a free card, but there is also little reason to bet big. A small bet of about a quarter to a third of the pot does the job.",
          "The math helps here. A bet of one third of the pot risks 1 to win 3, so it needs to work only 25% of the time to break even as a pure bluff. Against a range full of missed hands, it succeeds far more often than that, and it lets you bet your whole range, strong and weak, without giving away which is which."
        ]
      },
      {
        "heading": "Wet Boards: Bigger And More Selective",
        "paragraphs": [
          "On a wet, low and connected board the caller often has the advantage. Hands like suited connectors and small pairs, which they call with more often than you raise, connect well. Many of their hands are strong draws, and almost every turn card changes something. Betting small here gives those draws a cheap price and gets raised often.",
          "So split your range. Check many of your medium strength hands and pure air. Bet bigger, around two thirds to three quarters of the pot, with hands that want protection or have strong equity: sets, two pair, overpairs with a draw and big combination draws. A bet of three quarters of the pot needs to work about 43% of the time as a bluff, so choose bluffs that have equity if called."
        ]
      },
      {
        "heading": "Two Flops Side By Side",
        "paragraphs": [
          "Say you open from the cutoff and the big blind calls. On a flop of ace, seven, two rainbow, you have many aces and overpairs, and the big blind has fewer strong hands because they 3-bet many of their best ones. A one third pot bet with your entire range is a fine plan. Your opponent will fold a lot, and when they call they are usually holding a weak pair or a gutshot.",
          "Change the flop to ten, nine, six with two diamonds. The big blind now has many two pair hands, straights, pair plus draw combinations and flush draws. Here you check most of your ace high hands and weak pairs, and you bet about three quarters of the pot with sets, overpairs with a diamond and strong draws such as queen, jack. The same preflop action leads to two very different flop plans."
        ]
      },
      {
        "heading": "Common Mistakes To Avoid",
        "paragraphs": [
          "The first mistake is betting the same size on every flop out of habit. The second is continuation betting every single time, which experienced opponents exploit by raising wet boards. The third is giving up too often on dry boards, where a small bet prints. Ask before each flop: who does this board favour, and how much can the turn change it?"
        ]
      }
    ],
    "faq": [
      {
        "question": "How much should I c-bet on a dry board?",
        "answer": "A small size of about a quarter to a third of the pot works on most dry, high card boards. It needs to succeed only about 25% of the time as a bluff and lets you bet a wide range."
      },
      {
        "question": "Should I always c-bet after raising preflop?",
        "answer": "No. On wet, connected boards that favour the caller, check a large part of your range and bet bigger with strong hands and good draws."
      },
      {
        "question": "What counts as a wet board?",
        "answer": "Boards with connected cards and two of one suit, such as nine, eight, seven with two hearts, where many hands have made straights, two pair or strong draws."
      },
      {
        "question": "How can I practise board texture?",
        "answer": "Use the Smarter.Poker board texture drills to see many flops in a row and choose a bet size and frequency for each one."
      },
      {
        "question": "Does c-betting change in multiway pots?",
        "answer": "Yes. With two or more opponents, someone is much more likely to have connected with the board, so bet less often and mainly with strong hands and good draws, whatever the texture."
      }
    ],
    "related": [
      "continuation-betting",
      "board-texture",
      "check-raising",
      "pot-odds-made-simple"
    ],
    "glossary": [
      "c-bet",
      "board-texture",
      "wet-board",
      "range-advantage",
      "nut-advantage"
    ],
    "train": {
      "game": "cash-022"
    }
  },
  {
    "slug": "how-to-play-pocket-pairs-preflop",
    "title": "How To Play Pocket Pairs Preflop",
    "category": "Preflop",
    "metaTitle": "How To Play Pocket Pairs Preflop: Small, Medium And Big",
    "metaDescription": "How to play pocket pairs preflop by size: raise big pairs for value, play medium pairs by position and set mine small pairs only when stacks are deep enough.",
    "summary": "Play big pocket pairs fast for value, play medium pairs by position and opponent, and play small pairs mainly to flop a set, which only pays when the stacks behind are deep enough to win a large pot the roughly one time in eight you hit.",
    "sections": [
      {
        "heading": "Big Pairs: Build The Pot",
        "paragraphs": [
          "Pocket aces, kings and queens are the best starting hands in the game. Raise them when you are first in, 3-bet them when someone has raised, and usually 4-bet aces and kings when you face a 3-bet. The goal is simple: get more BB into the middle while you are a big favourite.",
          "Slow playing big pairs preflop is rarely right. Limping or flat calling invites more players and lets weaker hands see cheap flops. Each extra opponent reduces how often your pair holds up. Pocket jacks and tens sit just below this group. They are strong opening hands and good 3-betting hands, but they become tricky when overcards land, so do not fall in love with them on an ace high or king high flop."
        ]
      },
      {
        "heading": "Medium Pairs: Position Decides",
        "paragraphs": [
          "Pairs from sevens to nines are flexible. Open them from almost every seat in a typical six handed game. Facing a raise, calling in position is usually better than 3-betting, because these pairs play well as a set or as a modest pair on a low board, but they rarely want to put a large part of the stack in before the flop.",
          "Out of position against a strong raiser, medium pairs lose value. They face overcards on most flops, and it is hard to know where you stand. Against an aggressive player who opens wide, a 3-bet with medium pairs can work because it takes the initiative and often wins the pot preflop."
        ]
      },
      {
        "heading": "Small Pairs: The Set Mining Math",
        "paragraphs": [
          "Pairs from deuces to sixes win mostly by making three of a kind. You flop a set or better about 11.8% of the time, roughly one flop in eight and a half. That means you miss about seven times out of eight, and you need to win enough when you hit to pay for all those misses.",
          "A common guideline is that the effective stack, the smaller of your stack and your opponent's, should be at least 15 to 20 times the amount you call. Calling 3 BB with 100 BB stacks works. Calling 10 BB with 60 BB stacks does not, because even when you hit you cannot win enough. These are guidelines, not laws, and they depend on how often your opponent pays off."
        ]
      },
      {
        "heading": "Playing The Flop After You Miss",
        "paragraphs": [
          "Most of the time a small or medium pair misses the flop and faces overcards. The key is to stay disciplined. If you called a raise to hit a set and the flop comes queen, jack, four, your pair of fives is rarely the best hand once the preflop raiser bets, and folding is usually correct. Chasing a two outer turn card is one of the most common and expensive leaks with small pairs.",
          "When the flop is low and dry, such as eight, four, two with a pair of nines, your hand becomes a solid one pair. You can check and call a bet or make a small value bet, but avoid building a huge pot. Medium pairs win a lot of small pots, and that is fine."
        ]
      },
      {
        "heading": "Pairs Against Short Stacks And All-Ins",
        "paragraphs": [
          "When stacks are short, the logic flips. Small pairs lose their implied odds, but they gain value as all-in hands, because a pair is a small favourite against two overcards. Deuces have about 52% equity against ace-king offsuit. With 15 BB or less in a tournament, moving all in with pairs is often stronger than calling."
        ]
      }
    ],
    "faq": [
      {
        "question": "How often do pocket pairs flop a set?",
        "answer": "About 11.8% of the time, roughly one flop in eight and a half. That figure includes the rare four of a kind."
      },
      {
        "question": "What is set mining?",
        "answer": "Calling a raise with a small pair mainly to hit three of a kind. It works only when the stacks are deep enough to win a big pot the times you hit."
      },
      {
        "question": "Should I ever fold pocket pairs preflop?",
        "answer": "Yes. Small pairs facing a large raise with shallow stacks, or medium pairs out of position against a tight 3-bet, are often folds."
      },
      {
        "question": "Where can I practise these decisions?",
        "answer": "The Smarter.Poker Preflop Range Lab and training games let you repeat pocket pair decisions by position and stack depth."
      },
      {
        "question": "Should I 3-bet small pocket pairs?",
        "answer": "Usually not against tight players, because small pairs play poorly in bloated pots and gain most of their value from seeing cheap flops. Against loose openers in late position, an occasional 3-bet can work as a semi bluff that wins the pot right away."
      }
    ],
    "related": [
      "implied-odds",
      "facing-a-3-bet",
      "preflop-ranges-by-position",
      "ace-jack-facing-a-3-bet"
    ],
    "glossary": [
      "implied-odds",
      "effective-stack",
      "spr",
      "3-bet"
    ],
    "train": {
      "game": "cash-006",
      "tool": "/hub/preflop-charts"
    }
  },
  {
    "slug": "bankroll-discipline-for-poker-players",
    "title": "Bankroll Discipline For Poker Players",
    "category": "Mental Game",
    "metaTitle": "Bankroll Discipline For Poker Players: Habits That Last",
    "metaDescription": "Bankroll discipline as a skill: play stakes your results can handle, set session limits, move down without ego and judge decisions, not short term results.",
    "summary": "Bankroll discipline is the skill of choosing stakes and session limits that let you keep making good decisions through normal swings, and on Smarter.Poker you can practise it with play credit only and no real money gambling.",
    "sections": [
      {
        "heading": "Discipline Is A Skill, Not Luck",
        "paragraphs": [
          "Every poker player loses sessions they played well and wins sessions they played badly. That is variance, the natural swing of results around your true win rate. Discipline is what keeps those swings from changing how you play. A player who stays calm and keeps making sound decisions through a bad week will beat a more talented player who panics.",
          "Think of your bankroll as the set of resources that lets you keep practising and competing. On Smarter.Poker that means play credit only, with no real money gambling. The habits are the same ones strong players use anywhere: protect your ability to keep playing your best game."
        ]
      },
      {
        "heading": "Choose Stakes Your Results Can Handle",
        "paragraphs": [
          "A common guideline is to keep 20 to 40 buy-ins for the cash game level you play and more for tournaments, where swings are larger. The exact number depends on how aggressive your style is and how tough the games are. The point is not the exact figure. It is having enough room that one bad run cannot force you out of your normal game.",
          "Playing above that level creates pressure. Pressure leads to tight, scared folds and wild, frustrated calls. When the stakes feel too big to think clearly, they are too big, regardless of what any rule says."
        ]
      },
      {
        "heading": "Set Limits Before You Sit Down",
        "paragraphs": [
          "Decide your limits while you are calm, not in the middle of a hand. Good examples are a maximum session length, a stop after losing a set number of buy-ins, and a stop after two or three big pots that left you angry. Write them down. A limit you make up in the moment is a limit you will break.",
          "Plan your move down rule in advance too. If your bankroll drops below the level for your current stakes, step down a level and rebuild. Moving down is not failure. It is the professional response to variance, and every long term winner has done it."
        ]
      },
      {
        "heading": "Know The Warning Signs",
        "paragraphs": [
          "Discipline usually breaks in small steps. You extend the session by an hour to get back to even. You start playing more hands because folding feels boring. You sit in a tougher game because it looks more exciting. Each step feels harmless alone, but together they turn a normal losing day into a big one.",
          "Learn your own signs and treat them like a red light. Common ones are replaying a bad beat in your head, speeding up your decisions, and feeling the need to win a specific pot back. When you notice one, take a short break, breathe, and check your limits. If the feeling does not pass, end the session. The game will be there tomorrow, and you will play it better."
        ]
      },
      {
        "heading": "Judge Decisions, Not Results",
        "paragraphs": [
          "After a session, review the key hands instead of the final score. Ask whether each big decision was right with the information you had. A good call that lost is still a good call. A bad call that won is still a leak. Tracking decisions this way keeps your confidence tied to things you control.",
          "Rest matters as much as study. Tired players make worse decisions and take bigger risks. The best discipline is often simply closing the session."
        ]
      }
    ],
    "faq": [
      {
        "question": "How many buy-ins do I need?",
        "answer": "A common guideline is 20 to 40 buy-ins for cash games and more for tournaments. Treat it as a starting point and adjust for your style and the games you play."
      },
      {
        "question": "When should I move down in stakes?",
        "answer": "Set the rule in advance, for example when your bankroll falls below the buy-in count for your current level. Moving down protects your game during a normal downswing."
      },
      {
        "question": "Is bankroll discipline really a skill?",
        "answer": "Yes. Choosing stakes, setting limits and judging decisions instead of results are learned habits that separate steady players from players who go on tilt."
      },
      {
        "question": "Is Smarter.Poker free to practise on?",
        "answer": "Yes. Smarter.Poker is play credit only, with no real money gambling, so you can practise discipline and strategy without financial risk."
      },
      {
        "question": "How do I avoid tilt during a bad run?",
        "answer": "Set limits before you play, take breaks when you notice warning signs like speeding up or chasing losses, and end the session if the feeling does not pass. Tools like the Smarter.Poker Tilt Guard help you build the habit."
      }
    ],
    "related": [
      "variance-and-downswings",
      "tilt-control",
      "results-oriented-thinking"
    ],
    "glossary": [
      "variance",
      "tilt",
      "expected-value"
    ],
    "train": {
      "game": "psy-016",
      "tool": "/hub/training/tilt-guard"
    }
  },
  {
    "slug": "pot-odds-made-simple",
    "title": "Pot Odds Made Simple",
    "category": "Math",
    "metaTitle": "Pot Odds Made Simple: A Quick Guide For Every Call",
    "metaDescription": "Pot odds made simple: divide your call by the final pot to get the equity you need, then use the rule of 2 and 4 to count outs and decide fast at the table.",
    "summary": "Pot odds tell you the equity a call needs, and you find it by dividing the amount you must call by the size of the pot after your call, so a half pot bet needs 25% equity and a pot sized bet needs about 33%.",
    "sections": [
      {
        "heading": "The One Formula You Need",
        "paragraphs": [
          "Every call is a price. Pot odds turn that price into a percentage you can compare with your chance of winning. The formula is the amount you must call divided by the total pot after you call. If the pot is 100 and your opponent bets 50, the pot becomes 150 and you must call 50. After your call the pot is 200, so you need 50 divided by 200, or 25% equity.",
          "If your hand wins more often than that, the call makes money over time. If it wins less, it loses. That is the whole idea. Everything else is about estimating your equity quickly and honestly."
        ]
      },
      {
        "heading": "Common Bet Sizes At A Glance",
        "paragraphs": [
          "You do not need to calculate from scratch every time, because the same bet sizes keep coming up. Memorise the table below and most decisions become instant. Notice that bigger bets demand more equity, which is exactly why players bet big with strong hands and draws they want to push out."
        ],
        "table": {
          "caption": "Equity needed to call common bet sizes",
          "head": [
            "Bet Size",
            "You Call",
            "Final Pot",
            "Equity Needed"
          ],
          "rows": [
            [
              "One Third Pot",
              "1",
              "5",
              "20%"
            ],
            [
              "Half Pot",
              "1",
              "4",
              "25%"
            ],
            [
              "Two Thirds Pot",
              "2",
              "7",
              "28.6%"
            ],
            [
              "Pot Sized",
              "1",
              "3",
              "33.3%"
            ],
            [
              "Double Pot",
              "2",
              "5",
              "40%"
            ]
          ]
        }
      },
      {
        "heading": "Counting Outs With The Rule Of 2 And 4",
        "paragraphs": [
          "Outs are the cards that improve you to the best hand. A flush draw has 9 outs, an open ended straight draw has 8, and a gutshot has 4. To estimate equity, multiply your outs by 2 for one card to come, or by 4 for two cards to come when you will see both without facing another bet.",
          "With a flush draw on the turn, 9 outs times 2 is about 18%, close to the exact 19.6%. Facing a half pot bet that needs 25%, the draw alone is not enough. On the flop with both cards to come and no more betting, 9 times 4 gives about 36%, so the same draw could call. The rule slightly overstates large numbers of outs, so shave a little when you have more than 8."
        ]
      },
      {
        "heading": "A Worked Example",
        "paragraphs": [
          "You hold the ace and king of hearts on a board of queen of hearts, seven of hearts, two of spades and four of clubs. You have the nut flush draw with one card to come. The pot is 60 BB and your opponent bets 30 BB. You must call 30 to win a final pot of 120, so you need 25% equity.",
          "You have 9 flush outs. An ace or a king might also give you the best hand, but your opponent may already have a strong pair, so count them as only partial outs. With 9 clean outs, the rule of 2 gives about 18%. Counting a few extra partial outs brings you to roughly 22% to 24%, still a little short of 25%. This is a close spot where implied odds decide. If your opponent will pay you off when the flush comes, the call is fine. If they will fold to any big river bet, folding is better.",
          "Working through hands like this away from the table is what makes the math fast during play. After a few hundred repetitions, you will know the answer before you finish reading the bet."
        ]
      },
      {
        "heading": "Beyond Pot Odds",
        "paragraphs": [
          "Pot odds are the floor, not the whole story. Implied odds add the chips you expect to win on later streets when you hit. Reverse implied odds subtract the chips you lose when you hit a hand that is still second best. Start with pot odds on every call, then adjust for what is likely to happen next."
        ]
      }
    ],
    "faq": [
      {
        "question": "How do I calculate pot odds quickly?",
        "answer": "Divide the amount you must call by the total pot after your call. A half pot bet needs 25% equity and a pot sized bet needs about 33%."
      },
      {
        "question": "What is the rule of 2 and 4?",
        "answer": "Multiply your outs by 2 to estimate your equity with one card to come, or by 4 with two cards to come when you will see both cards."
      },
      {
        "question": "Are pot odds the same as implied odds?",
        "answer": "No. Pot odds use only the chips in the pot now. Implied odds also count the chips you expect to win later when you hit your hand."
      },
      {
        "question": "Where can I practise pot odds?",
        "answer": "The Smarter.Poker equity calculator and pot odds training games let you test calls with instant feedback."
      },
      {
        "question": "Do pot odds work in tournaments?",
        "answer": "Yes, the formula is the same. In tournaments, chip value can change near the money because of ICM, so some calls that are fine by pot odds are too risky, especially on the bubble."
      },
      {
        "question": "What if I am not sure how many outs I have?",
        "answer": "Count only the outs that almost certainly give you the best hand, and treat the rest as partial outs worth about half. Being conservative is better than overcounting."
      }
    ],
    "related": [
      "pot-odds",
      "implied-odds",
      "counting-outs",
      "minimum-defense-frequency"
    ],
    "glossary": [
      "pot-odds",
      "equity",
      "outs",
      "implied-odds"
    ],
    "train": {
      "game": "adv-006",
      "tool": "/hub/training/equity-calculator"
    }
  }
];
