/**
 * PAGE ONE GAPS (2026-12-22): the questions page one leaves open, answered on
 * the page that should rank for them.
 *
 * Dan sent the "God-Mode SEO" method: read page one, the top videos and the
 * forums for a query, find the question none of them answers, answer it, and
 * link the whole cluster. The site already had about 900 guides, so this adds
 * NO new URLs. Each entry strengthens one existing page and links its cluster.
 *
 * Rules for an entry:
 *   - What page one covered and missed for each query is recorded in
 *     docs/seo/page-one-gaps-research.md, so it can be rechecked.
 *   - An outside fact carries its source. A tax figure comes from
 *     poker-tax-calculator.mjs, a freeroll fact from freeBuySchedule.mjs and
 *     the VIP renewal from vipSignupPromo.mjs. Never type a copy here.
 *   - A computed figure is recomputed by the law test.
 *   - No "only", "first" or "best in the world" claim. The research found
 *     several other free PLO5 and PLO6 calculators.
 *   - No link exchange. Google lists excessive exchanges as link spam.
 *
 * Law: __tests__/page-one-gaps.law.test.mjs
 */
import {
  POKER_TAX_ILLUSTRATIVE_FIGURES as TAX,
  POKER_TAX_LOSS_RULE_LINE,
  pokerTaxLossExample,
  formatTaxDollars as usd,
} from '../../lib/poker/tools/poker-tax-calculator.mjs';
import { FREE_BUY_COUNT } from '../../lib/freerolls/freeBuySchedule.mjs';
import { VIP_SIGNUP_PROMO_COPY } from '../../lib/store/vipSignupPromo.mjs';

export const PAGE_ONE_GAPS_RESEARCHED_ON = '2026-12-22';

/** Monte Carlo equities, Omaha rules. Hands are named in the second PLO answer. */
export const PLO = Object.freeze({
  premium4: 70.7, premium5: 63.8, premium6: 63.1,
  bare4: 50.1, bare5: 46.3, bare6: 42.0,
});

/** 95% margin in points for a rate p after n chances. */
export const marginPoints = (p, n) => 196 * Math.sqrt((p * (1 - p)) / n);
const m1 = (p, n) => marginPoints(p, n).toFixed(1);
export const STAT = Object.freeze({
  v50: m1(0.25, 50), v100: m1(0.25, 100), v500: m1(0.25, 500), v1000: m1(0.25, 1000), t100: m1(0.08, 100),
});
const BREAK_EVEN = pokerTaxLossExample(50000, 50000);
const pct = (n) => `${n.toFixed(1)}%`;

export const PAGE_ONE_GAPS = Object.freeze({
  'poker-dealer-toke-tracker': {
    route: '/features/poker-dealer-toke-tracker',
    items: [
      {
        question: 'Does The Federal Tip Deduction Cover Poker Dealers?',
        answer: 'Yes. The Final Rule Lists Gambling Dealers As A Tipped Occupation. For Tax Years 2025 Through 2028 You Can Deduct Up To $25,000 Of Qualified Tips From Federal Taxable Income, Whether Or Not You Itemize. It Phases Out Above $150,000 Of Modified Adjusted Gross Income, Or $300,000 For Joint Filers. It Lowers Income Tax Only: Social Security And Medicare Tax Still Apply To Tokes.',
        sources: [{ label: 'IRS: No Tax On Tips', href: 'https://www.irs.gov/newsroom/what-the-no-tax-on-tips-deduction-means-for-you' }, { label: 'Federal Register: Qualified Tips Final Rule', href: 'https://www.govinfo.gov/content/pkg/FR-2026-04-13/html/2026-07104.htm' }],
      },
      {
        question: 'Do Tokes Paid In Casino Chips And Pooled Tokes Count?',
        answer: 'Casino Chips Count As Cash Tips Because They Convert To A Fixed Amount Of Cash, And A Share A Dealer Receives Through Tip Sharing Can Qualify. A Manager Or Supervisor Is Treated Differently: Money Received Through A Tip Pool Is Not A Qualified Tip For Them. If You Deal Some Shifts And Supervise Others, Log The Two Separately.',
        sources: [{ label: 'Federal Register: Qualified Tips Final Rule', href: 'https://www.govinfo.gov/content/pkg/FR-2026-04-13/html/2026-07104.htm' }],
      },
      {
        question: 'Which Form Do Dealers Use To Report Tokes Now That Form 4070 Is Gone?',
        answer: 'The IRS Made Form 4070 And Form 4070A Historical In 2024, Along With Publication 1244. The Duty Did Not Change. Keep A Daily Record, And Give Your Employer A Signed Written Statement By The 10th Of The Next Month For Any Month With $20 Or More In Cash Tips. Many Rooms Collect It Through Payroll. Only Reported Tips Can Be Deducted.',
        sources: [{ label: 'IRS Publication 531', href: 'https://www.irs.gov/pub/irs-pdf/p531.pdf' }, { label: 'Federal Register: Qualified Tips Final Rule', href: 'https://www.govinfo.gov/content/pkg/FR-2026-04-13/html/2026-07104.htm' }],
      },
      {
        question: 'What Should A Down-By-Down Log Show If The Room Reports A Different Number?',
        answer: 'Record The Date, Room, Table, Down Start, Cash Or Tournament, Tokes Kept, And Tokes Paid Out To Others. Then Compare Your Monthly Total With Your Pay Statement. A Gap You Can Trace To One Date Is Easy To Raise With Payroll. A Gap In A Yearly Total Is Not.',
      },
    ],
    cluster: [
      { href: '/guides/articles/dealer', label: 'Reconcile A Shift With Several Downs' },
      { href: '/research/poker-dealer-toke-and-hourly-rate-benchmark', label: 'Dealer Toke And Hourly Rate Benchmark' },
      { href: '/compare/best-poker-dealer-toke-tracker-apps', label: 'Dealer Toke Tracker Apps Compared' },
    ],
  },
  'bankroll-tax-tracker': {
    route: '/features/bankroll-tax-tracker',
    items: [
      {
        question: 'Can I Owe Tax In A Year When I Only Broke Even?',
        answer: `${POKER_TAX_LOSS_RULE_LINE} Example: ${usd(BREAK_EVEN.wins)} Won And ${usd(BREAK_EVEN.losses)} Lost Leaves ${usd(BREAK_EVEN.taxable)} Taxable For A Player Who Itemizes. Bills To Restore The Full Deduction Were Pending When This Was Checked On December 22, 2026, So Confirm The Rule Before You File.`,
        sources: [{ label: 'Tax Code Section 165', href: 'https://www.law.cornell.edu/uscode/text/26/165' }, { label: 'US Poker: Status Of The Repeal', href: 'https://www.uspoker.com/blog/senate-stopgap-omits-gambling-loss-fix-leaving-90-cap-in-place-for-2026-returns/47189/' }],
      },
      {
        question: 'What Should A Gambling Log Include For Slots, Blackjack, Sports And Poker?',
        answer: 'Use One Line Per Session: Date, Place, Game Type, Start And Stop Time, Money In, Money Out, And Who Was With You. Keep Tickets, Statements And Any W-2G With It. Bankroll Manager Has Session Types For Slots, Blackjack And Sports Betting As Well As Poker, So One Ledger Can Cover All Of Them.',
      },
      {
        question: 'Does The Higher W-2G Threshold Mean Smaller Wins Are Tax Free?',
        answer: `No. The General Reporting Minimum Rose To ${usd(TAX.w2gGeneralMinimumThresholdDollars)} For ${TAX.taxYear} Payments, So You May Receive Fewer Forms. Winnings Are Taxable With Or Without A Form. Fewer Forms Make Your Own Log More Important, Because It May Be The Only Record Of The Smaller Sessions.`,
        sources: [{ label: 'IRS Instructions For Form W-2G', href: 'https://www.irs.gov/instructions/iw2g' }],
      },
      {
        question: 'Can A Recreational Player Deduct Travel, Meals And Hotels?',
        answer: 'Generally No. Those Are Business Expenses For Someone Who Gambles As A Profession, And For That Player They Fall Under The Same 90% Limit As Losses. A Recreational Player Should Still Track Them, Because A Trip That Won 400 At The Table And Cost 650 Was Not A Winning Trip. Ask A Tax Professional About Your Status.',
      },
    ],
    cluster: [
      { href: '/tools/poker-tax-calculator', label: 'Poker Tax Calculator' },
      { href: '/guides/articles/bankroll', label: 'Why A Bankroll Can Rise After A Losing Session' },
      { href: '/guides/articles/receipts', label: 'What Happens After I Scan A Receipt' },
      { href: '/guides/articles/trips', label: 'Record A Series Across Two Trips' },
    ],
  },
  'poker-equity-calculators': {
    route: '/features/poker-equity-calculators',
    items: [
      {
        question: 'How Much Do Aces Lose When You Add A Fifth And Sixth Card?',
        answer: `Against A Random Hand, Double-Suited A-A-K-K Has ${pct(PLO.premium4)} Equity In Four-Card Omaha. Add An Offsuit Queen For ${pct(PLO.premium5)} In PLO5, And An Offsuit Queen And Jack For ${pct(PLO.premium6)} In PLO6. Against A Strong Rundown, Aces With Low Side Cards Go From ${pct(PLO.bare4)} In PLO4 To ${pct(PLO.bare5)} In PLO5 And ${pct(PLO.bare6)} In PLO6. In The Bigger Games, Unsupported Aces Become The Underdog.`,
      },
      {
        question: 'Which Hands Were Used, So I Can Check Those Numbers?',
        answer: 'The Aces Are As Ah 7c 2d, Then 3h, Then 4c. The Rundown Is Jd Td 9c 8c, Then Qh, Then 6c. Each Figure Comes From 700,000 To 1,500,000 Random Deals Under Omaha Rules, Two Hole Cards And Three Board Cards, With A Sampling Error Under 0.15 Points. Enter The Same Hands In The Odds Calculator To Compare.',
      },
      {
        question: 'Is A PLO5 Or PLO6 Result Exact Or An Estimate?',
        answer: 'Ask Any Calculator This. Ours Counts Every Remaining Board Once A Flop Is Set. Before The Flop It Samples 10,000 Random Deals, Which Can Move A Result By About One Point. Treat 51% Against 49% Before The Flop As A Tie.',
      },
      {
        question: 'Are There Other Free Calculators For Five-Card And Six-Card Omaha?',
        answer: 'Yes, Several. Phil Galfond Hosts A Free One That Supports Ranges. Ours Suits A Quick Hand-Against-Hand Answer At The Table Size You Play: Up To Three Opponents In PLO5 And PLO6, Six Games On One Screen, Dead Cards, And No Account.',
        sources: [{ label: 'Phil Galfond Equity Tool', href: 'https://www.philgalfond.com/equity/faq' }],
      },
    ],
    cluster: [
      { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
      { href: '/tools/plo-outs-calculator', label: 'PLO Outs Calculator' },
      { href: '/tools/plo-bet-calculator', label: 'PLO Pot Bet Calculator' },
      { href: '/games/five-card-omaha-plo5', label: 'Five-Card Omaha Rules' },
      { href: '/games/six-card-omaha-plo6', label: 'Six-Card Omaha Rules' },
      { href: '/guides/articles/odds', label: 'Test A Claim About A Draw' },
    ],
  },
  'preflop-charts-matrix': {
    route: '/features/preflop-charts-matrix',
    items: [
      {
        question: 'Can I Use An Online Preflop Chart When Live Players Open To 5x?',
        answer: 'Use It For Opening, Not For Defending The Big Blind. Facing A 2.5 Big Blind Open With The Small Blind Folded, You Call 1.5 To Win 4, So You Need 27.3% Equity. Facing 5 Big Blinds, You Call 4 To Win 6.5 And Need 38.1%. Drop The Weakest Offsuit Hands First.',
      },
      {
        question: 'Why Do Two Good Charts Disagree About The Same Hand?',
        answer: 'They Answered Different Questions. Check Four Settings Before You Blame Either One: Stack Depth, Open Size, Rake And Number Of Players. A Hand At The Edge Of A Range Is Worth Close To Zero Either Way, So A Disagreement There Costs Little.',
      },
      {
        question: 'Which Chart Should I Memorize First?',
        answer: 'Start With First-In Raises From Every Seat, Because You Use Them Most. Then Learn The Big Blind Against A Button Open. Leave Four-Bet Charts Until Those Two Are Automatic.',
      },
    ],
    cluster: [
      { href: '/guides/articles/charts', label: 'Why Two Charts Differ On Ace-Jack' },
      { href: '/tools/preflop-ranges', label: 'Preflop Ranges' },
      { href: '/tools/pot-odds-calculator', label: 'Pot Odds Calculator' },
      { href: '/learn/big-blind-defense', label: 'Big Blind Defense' },
    ],
  },
  'poker-training-games': {
    route: '/features/poker-training-games',
    items: [
      {
        question: 'Is GTO Practice Useful If My Live Game Never Bluffs The River?',
        answer: 'Yes, As A Baseline You Then Leave On Purpose. Facing A Pot-Size River Bet You Need To Win 33.3% Of The Time. If This Opponent Bluffs Only 15% Of The Time, Calling With A Hand That Beats Only Bluffs Loses 0.55 Pots On Average. Drill The Baseline, Then Fold More Against That Player.',
      },
      {
        question: 'How Should I Practice So It Carries Over To The Table?',
        answer: 'Pick One Decision And Stay On It For A Week. Answer Before You Look, Say The Reason Aloud, And Repeat The Ones You Missed On Another Day. Mixing Twenty Spots In One Night Feels Productive And Is Harder To Recall.',
      },
      {
        question: 'What Is Free And What Is Not?',
        answer: 'The First Three Levels Of Each Training Game Are Free. Higher Levels, Autopilot And Some Chart Sets Need VIP Or A Diamond Day Pass.',
      },
    ],
    cluster: [
      { href: '/guides/training', label: 'Build A Session Around One Mistake' },
      { href: '/guides/drills', label: 'Find A Game By The Decision You Miss' },
      { href: '/tools/bluff-catching-calculator', label: 'Bluff Catching Calculator' },
      { href: '/compare/best-free-gto-poker-trainers-2027', label: 'Free GTO Trainers Compared' },
    ],
  },
  'poker-ai-coach': {
    route: '/features/poker-ai-coach',
    items: [
      {
        question: 'Can I Trust A General Chatbot With A Poker Hand?',
        answer: 'Not Without Checking It. Published Tests Found That General Chatbots Play Too Tight Or Too Loose Compared With Solver Ranges, And One Well-Known Writer Watched A Chatbot Get Nearly Every Step Of A Simulated Hand Wrong. Use Them To Explain Ideas, Not To Settle A Close Decision.',
        sources: [{ label: 'Study: Are ChatGPT And GPT-4 Good Poker Players?', href: 'https://arxiv.org/abs/2308.12466' }, { label: 'Nate Silver On ChatGPT And Poker', href: 'https://www.natesilver.net/p/chatgpt-is-shockingly-bad-at-poker' }],
      },
      {
        question: 'How Do I Spot A Wrong AI Answer In One Minute?',
        answer: 'Check Three Things. Does The Pot Add Up On Every Street? Did It Keep The Right Stacks And Positions? Does It Name The Hands The Opponent Can Hold? If One Fails, The Advice Rests On A Different Hand From Yours.',
      },
      {
        question: 'Can I Use An AI Coach During A Hand?',
        answer: 'No. Real-Time Help Is Against The Rules At Most Sites And Live Rooms. Write The Hand Down, Play On, And Review It After The Session.',
      },
    ],
    cluster: [
      { href: '/guides/articles/jarvis', label: 'Ask A Question Another Player Can Check' },
      { href: '/guides/hand-review', label: 'How To Review A Hand' },
      { href: '/guides/articles/session-study', label: 'Connect A Result To The Hand That Mattered' },
      { href: '/compare/best-ai-poker-coaches-2027', label: 'AI Poker Coaches Compared' },
    ],
  },
  'virtual-poker-sandbox': {
    route: '/features/virtual-poker-sandbox',
    items: [
      {
        question: 'Why Can The Hand With More Equity Be Worth Less?',
        answer: 'Equity Assumes Every Hand Reaches The River For Free. Real Hands Fold. A Weak Pair May Show 45% And Still Give Up To A Turn Bet, While A Nut Flush Draw With Less Equity Can Keep Going And Win A Big Pot. Use The Sandbox Number To Start The Discussion, Then Ask How Often You Get To Showdown.',
      },
      {
        question: 'Should I Test Against One Hand Or A Range?',
        answer: 'A Range. Putting An Opponent On Exactly Ace-King Turns A Guess Into A Fact. Give The Opponent Every Hand They Would Play The Same Way, Then Remove The Ones That Do Not Fit The River Action.',
      },
      {
        question: 'Does The Sandbox Tell Me If My Play Was Right?',
        answer: 'No. It Is An Ungraded Lab That Reports Equity For The Setup You Build. Graded Practice Is In GTO Training.',
      },
    ],
    cluster: [
      { href: '/guides/articles/spot-lab', label: 'Compare Two Strategies In A Spot' },
      { href: '/tools/multi-street-ev-calculator', label: 'Multi-Street EV Calculator' },
      { href: '/tools/spr-calculator', label: 'SPR Calculator' },
    ],
  },
  'club-commander': {
    route: '/features/club-commander',
    items: [
      {
        question: 'How Many Names Do I Need Before I Open A Second Table?',
        answer: 'Count People In The Building, Not Names. If Ten Names Are On The List And Three Have Not Arrived, You Have Seven Players And A Short Game. Call The List, Mark Who Is Present, And Open When The Players On Hand Fill The Seats You Need.',
      },
      {
        question: 'How Can I Estimate When A Tournament Will Finish?',
        answer: 'Add Up Every Chip In Play And Divide By 20. Play Usually Ends Near The Level Where The Big Blind Reaches That Number. With 40 Entries Of 10,000 There Are 400,000 Chips, So Look For The 20,000 Big Blind Level And Count The Minutes To It. It Is A Rule Of Thumb, And Rebuys Push It Later.',
      },
      {
        question: 'What Equipment Does A Small Room Need On Opening Night?',
        answer: 'One Screen The Players Can See And One Device For The Desk. The Display Runs In A Browser On A Smart TV, So Test It On The Room Wi-Fi The Day Before And Keep A Paper List As A Backup.',
      },
    ],
    cluster: [
      { href: '/guides/articles/operator', label: 'Practical Operator Questions' },
      { href: '/tools/blind-structure-calculator', label: 'Blind Structure Calculator' },
      { href: '/club-commander/hardware-guide', label: 'Room Hardware Guide' },
      { href: '/club-commander/startup-cost-calculator', label: 'Startup Cost Calculator' },
    ],
  },
  'poker-near-me': {
    route: '/features/poker-near-me',
    items: [
      {
        question: 'Does A Listed Game Mean The Table Is Running Right Now?',
        answer: 'No. A Listing Shows The Games A Room Spreads. A Running Count Needs A Live Report From That Room. When We Have No Qualified Report, We Show The Count As Unavailable And Do Not Guess. For Tonight, Call The Room.',
      },
      {
        question: 'Why Does A Room Appear In One App And Not Another?',
        answer: 'Some Apps List Only The Rooms That Use Their Own Management System. Bravo Says This In Its Store Listing. A Room Missing From One App May Still Be Open, So Check A Directory And The Room Itself.',
        sources: [{ label: 'Bravo Poker Live Store Listing', href: 'https://apps.apple.com/us/app/id470322257' }],
      },
      {
        question: 'What Should I Ask When I Call A Poker Room?',
        answer: 'Ask Three Questions. How Many Tables Of My Game Are Open? How Many Names Are Ahead Of Me? Is There A Must-Move Game? The Answers Tell You More Than A Table Count, And Most Rooms Can Add You To The List On The Same Call.',
      },
    ],
    cluster: [
      { href: '/guides/articles/rooms', label: 'Is A Room Worth The Drive Tonight' },
      { href: '/guides/articles/room-arrival', label: 'What To Do When You Arrive' },
      { href: '/tools/poker-trip-planner', label: 'Poker Trip Planner' },
      { href: '/guides/research/live-poker-rooms-2026', label: 'Live Poker Room Data Study' },
    ],
  },
  'home-poker-games': {
    route: '/features/home-poker-games',
    items: [
      {
        question: 'What Makes A Friendly Home Game A Legal Problem?',
        answer: 'Rules Differ By State, But One Question Comes Up In Most Of Them: Does The Host Profit From Running The Game? A Rake, A Seat Fee Or A Cut Of The Prize Pool Can Turn A Social Game Into Illegal Gambling. Some States Restrict Home Games Even Without A Rake. Read Your State Law Or Ask A Lawyer. This Is Not Legal Advice.',
        sources: [{ label: 'Minnesota Gambling Control Board Example', href: 'https://mn.gov/gcb/manual/internal-operations-oversight/internal-controls/illegal-gambling/is-it-illegal-gambling.jsp' }],
      },
      {
        question: 'How Do I Stop Last-Minute Cancellations From Killing The Game?',
        answer: 'Set A Reply Deadline The Day Before, Keep A Waitlist In Order, And Invite Two More Players Than You Have Seats For Only If Everyone Knows The Order. When Someone Cancels, Offer The Seat To The Next Name With A Time Limit, Then Move On.',
      },
      {
        question: 'How Should We Settle Up At The End Of A Cash Game?',
        answer: 'Write Down Every Buy-In As It Happens. At The End, Count All Chips Before Anyone Pays. The Total Must Equal The Buy-Ins. If It Is Short, Fix It Before Players Leave, Because Nobody Will Agree About It Tomorrow.',
      },
    ],
    cluster: [
      { href: '/guides/home-games', label: 'Host A Recurring Poker Night' },
      { href: '/tools/home-game-kit', label: 'Home Game Kit' },
      { href: '/tools/home-game-director', label: 'Home Game Director' },
      { href: '/hub/home-games/host-guide', label: 'Host Guide' },
    ],
  },
  'private-poker-clubs': {
    route: '/features/private-poker-clubs',
    items: [
      {
        question: 'Are Club Chips Worth Real Money?',
        answer: 'No. On Smarter.Poker, Club Chips Are Play Credits With No Cash Value.',
      },
      {
        question: 'How Do I Compare The Rake In Two Clubs?',
        answer: 'Put Both In Big Blinds. A 5% Rake Capped At 3 Big Blinds Reaches Its Cap When The Pot Hits 60 Big Blinds. Below That You Pay The Full 5%. Two Clubs With The Same Percentage Can Cost Very Different Amounts If One Has A Lower Cap.',
      },
      {
        question: 'What Should I Set Up Before I Invite Friends To A New Club?',
        answer: 'Create One Table, Seat Two People And Play Ten Hands. Check The Blinds, Buy-In Limits And Time Bank. Then Send Invitations With A Start Time. A Club With One Busy Table Feels Alive, And Five Empty Tables Do Not.',
      },
    ],
    cluster: [
      { href: '/guides/poker-arena', label: 'Start A Private Club With Friends' },
      { href: '/guides/arena-tables', label: 'Choose A Table And Read The Action' },
      { href: '/tools/rake-calculator', label: 'Rake Calculator' },
      { href: '/compare/best-poker-club-apps', label: 'Poker Club Apps Compared' },
    ],
  },
  'poker-trivia': {
    route: '/features/poker-trivia',
    items: [
      {
        question: 'Which Trivia Format Helps My Poker?',
        answer: 'Untimed Questions With An Explanation, Repeated A Few Days Later. A Clock Tests Recall And Also Adds Rushing Errors. Start Untimed, Note What You Miss, Then Use The Timed Modes To See Whether The Answer Comes Quickly.',
      },
      {
        question: 'Is Every Trivia Mode Free?',
        answer: 'No. Some Rooms Are Free And Challenge Modes Cost Diamonds To Enter. The Entry Cost And Reward Limits Are Shown Before You Start.',
      },
      {
        question: 'How Do I Run A Quiz At A Home Game?',
        answer: 'Pick Five Questions On One Subject. Everyone Writes An Answer Before Anyone Speaks. Then Ask Two People Who Disagree To Explain. The Argument Teaches More Than The Score.',
      },
    ],
    cluster: [
      { href: '/guides/trivia', label: 'Run A Poker Quiz That Teaches' },
      { href: '/guides/articles/trivia-night', label: 'Trivia Night Questions' },
      { href: '/tools/poker-iq-test', label: 'Poker IQ Test' },
    ],
  },
  'poker-reels-social-feed': {
    route: '/features/poker-reels-social-feed',
    items: [
      {
        question: 'How Do I Post A Hand So People Give Useful Answers?',
        answer: 'Give The Stacks, Positions, Blinds And Every Bet In Order. Stop At Your Decision And Leave Out The Result. Readers Who Know You Lost Will Find A Reason To Fold. End With One Question, Not Five.',
      },
      {
        question: 'Is A Clip Enough To Judge A Play?',
        answer: 'Usually Not. A Short Clip Hides The Preflop Action And The Stacks. Find The Start Of The Hand Before You Argue About The River.',
      },
      {
        question: 'What Should I Remove Before I Share?',
        answer: 'Other Players’ Names, Club Names And Anything That Shows An Account. A Hand Is Just As Useful With Seats Named By Position.',
      },
    ],
    cluster: [
      { href: '/guides/community', label: 'Turn A Clip Into A Study Discussion' },
      { href: '/guides/articles/social', label: 'Share A Hand Without Exposing The Table' },
      { href: '/tools/hand-converter', label: 'Hand History Converter' },
    ],
  },
  'interactive-video-coaching': {
    route: '/features/interactive-video-coaching',
    items: [
      {
        question: 'Why Does Watching Poker Videos Not Improve My Results?',
        answer: 'Broadcasts Show Both Hands, So Every Decision Looks Obvious. Cover The Hole Cards Or Pause Before The Action, Commit To A Play, Then Continue. If You Cannot Say Why, You Watched A Show.',
      },
      {
        question: 'How Do I Build A Study List From Videos?',
        answer: 'Choose One Decision, Such As Facing A Turn Raise, And Collect Three Examples. Save The Time Just Before Each Decision. Three Examples Of One Spot Beat An Hour Of Highlights.',
      },
      {
        question: 'Do All Videos Have Pause Quizzes?',
        answer: 'No. Some Do. For The Rest, Pause By Hand And Write Your Answer First.',
      },
    ],
    cluster: [
      { href: '/guides/articles/video', label: 'Build A Study Queue From A Broadcast' },
      { href: '/hub/video-library/players', label: 'Browse Videos By Player' },
      { href: '/hub/video-library/channels', label: 'Browse Video Channels' },
    ],
  },
  'poker-messenger-video-calls': {
    route: '/features/poker-messenger-video-calls',
    items: [
      {
        question: 'Can We Talk On A Call While We Play Online Together?',
        answer: 'Talk Between Hands And Never About A Live One. Naming A Folded Card Changes The Odds For Everyone Still In. Agree On It Before The First Deal, And Mute Anyone Who Is In A Hand.',
      },
      {
        question: 'What Is The Best Way To Send A Hand To A Study Partner?',
        answer: 'Send The Replay Or The Full Action, Then One Question. Ask Them To Answer Before You Give Your View, Because The First Opinion Usually Becomes The Only One.',
      },
    ],
    cluster: [
      { href: '/guides/articles/social', label: 'Share A Hand Safely' },
      { href: '/guides/articles/session-study', label: 'Study A Session Together' },
      { href: '/guides/community', label: 'Study Discussions' },
    ],
  },
  'freerolls': {
    route: '/freerolls',
    items: [
      {
        question: 'Is A Freeroll Free If The Site Asks For A Deposit First?',
        answer: 'Read The Entry Rule, Not The Headline. Some Money Sites Limit Freerolls To Players Who Have Deposited. The Smarter.Poker Free Buys Have Zero Buy-In And No Deposit.',
        sources: [{ label: 'PokerNews On 888poker Freeroll Entry', href: 'https://www.pokernews.com/888-poker/freerolls.htm' }],
      },
      {
        question: 'What Are The Chips I Win Worth?',
        answer: 'They Are Club Chips With No Cash Value. You Use Them To Play In The Club. If You Want Cash Prizes, A Play-Chip Tournament Is The Wrong Place To Look.',
      },
      {
        question: `Which Of The ${FREE_BUY_COUNT} Daily Events Should I Pick?`,
        answer: 'The Morning Event Guarantees 250 Chips And The Afternoon Event Guarantees 500. The Other Three Build The Prize Pool From The Field. If You Want Practice With Fewer Distractions, Pick The Time You Can Play To The End.',
      },
    ],
    cluster: [
      { href: '/hub/daily-tournaments', label: 'Daily Tournament Schedules' },
      { href: '/guides/arena-events', label: 'A Tournament From Announcement To Results' },
      { href: '/tools/m-ratio-calculator', label: 'M-Ratio Calculator' },
      { href: '/tools/push-fold-calculator', label: 'Push Fold Calculator' },
    ],
  },
  'poker-academy': {
    route: '/hub/poker-academy',
    items: [
      {
        question: 'How Long Does It Take To Finish A Beginner Poker Course?',
        answer: 'This One Has 100 Short Lessons. At Three Or Four A Day That Is About A Month. Going Slower Is Fine. Going Faster Usually Means Reading Without Practice.',
      },
      {
        question: 'I Already Watched Beginner Videos. Where Should I Start?',
        answer: 'Take The Placement Test, Then Begin At The First Topic You Miss. Many Players Who Know The Rules Still Misread Split Pots, Side Pots And Minimum Raises.',
      },
      {
        question: 'Should A Beginner Memorize Charts First?',
        answer: 'No. Learn To Read Who Acts, Who Is All-In And Which Five Cards Win. A Chart Cannot Help A Player Who Misreads The Board.',
      },
    ],
    cluster: [
      { href: '/hub/poker-academy/placement-test', label: 'Placement Test' },
      { href: '/hub/poker-academy/lessons', label: 'All Lessons' },
      { href: '/guides/academy', label: 'Read A Hand Before A Chart' },
      { href: '/guides/articles/study', label: 'Where A First-Time Player Begins' },
    ],
  },
  'poker-news': {
    route: '/hub/news',
    items: [
      {
        question: 'How Do I Know A Poker Headline Is Confirmed?',
        answer: 'Open The Original Story And Look For Who Said It. A Result Should Trace To The Event Organizer, And A Rule Change To The Tour Or Regulator. Five Sites Repeating One Post Is Still One Source.',
      },
      {
        question: 'How Often Is This Feed Updated?',
        answer: 'Several Times A Day From Published Outlets. Every Story Links To The Outlet That Published It, So You Can Read The Original.',
      },
      {
        question: 'Where Can I Find Older Poker News?',
        answer: 'The Archive Is Sorted By Date. Search The Event Name With The Year, Because Many Series Reuse The Same Name.',
      },
    ],
    cluster: [
      { href: '/hub/news/archive', label: 'Poker News Archive' },
      { href: '/hub/news/sources', label: 'News Sources' },
      { href: '/guides/articles/media', label: 'Publish A Weekly Reading List' },
    ],
  },
  'marketplace': {
    route: '/hub/diamond-store',
    items: [
      {
        question: 'What Happens After The First VIP Month?',
        answer: `${VIP_SIGNUP_PROMO_COPY.renewalDisclosure}`,
      },
      {
        question: 'Can I Turn Diamonds Or Chips Into Cash?',
        answer: 'No. Diamonds And Chips Have No Cash Value. Buy Only What You Plan To Use On The Platform.',
      },
      {
        question: 'What Should I Check Before I Buy?',
        answer: 'Check Three Things: The Item, The Club It Applies To, And How Long It Lasts. Then Keep The Receipt. Most Order Questions Come From An Item Sent To A Different Club Than Expected.',
      },
    ],
    cluster: [
      { href: '/guides/articles/market', label: 'Find A Club Item, Gift Or Order' },
      { href: '/guides/articles/rewards', label: 'Why A Reward Is Missing' },
      { href: '/guides/arena-rewards', label: 'Check A Balance Or Item' },
    ],
  },
  'player-stats': {
    route: '/learn/hud-stats',
    items: [
      {
        question: 'How Far Off Can A VPIP Be After 50 Hands?',
        answer: `About ${STAT.v50} Points Either Way. A True 25% Player Can Easily Show 13% Or 37%. The Margin Is About ${STAT.v100} Points At 100 Hands, ${STAT.v500} At 500 And ${STAT.v1000} At 1,000. So 50 Hands Can Separate A Very Tight Player From A Very Loose One, But Not A 22 From A 28.`,
      },
      {
        question: 'Why Does A 3-Bet Number Take So Much Longer?',
        answer: `It Counts Only Hands Where The Player Could 3-Bet. After 100 Of Those Chances, An 8% Stat Still Has A Margin Of About ${STAT.t100} Points. Look At The Chances, Not The Total Hands.`,
      },
      {
        question: 'How Were Those Margins Calculated?',
        answer: 'They Are 95% Intervals: 1.96 Times The Square Root Of P Times (1 Minus P) Divided By The Number Of Chances. You Can Check Them With Any Calculator. They Assume The Player Does Not Change Style.',
      },
    ],
    cluster: [
      { href: '/guides/arena-stats', label: 'Read The Smarter HUD' },
      { href: '/guides/articles/preflop-hud', label: 'Preflop HUD Numbers' },
      { href: '/guides/articles/postflop-hud', label: 'Postflop HUD Numbers' },
      { href: '/tools/winrate-confidence-calculator', label: 'Winrate Confidence Calculator' },
    ],
  },
});

export const pageOneGapsFor = (route) =>
  Object.values(PAGE_ONE_GAPS).find((entry) => entry.route === route) || null;

/** The same questions for the page's plain-text twin. */
export function pageOneGapsMarkdown(route) {
  const entry = pageOneGapsFor(route);
  if (!entry) return [];
  return [
    '## Questions Other Guides Leave Open',
    '',
    ...entry.items.flatMap((item) => [
      `### ${item.question}`,
      item.answer,
      ...(item.sources ? [`Sources: ${item.sources.map((s) => `[${s.label}](${s.href})`).join(', ')}`] : []),
      '',
    ]),
    '### Keep Reading',
    ...entry.cluster.map((link) => `- [${link.label}](https://smarter.poker${link.href})`),
    '',
  ];
}
