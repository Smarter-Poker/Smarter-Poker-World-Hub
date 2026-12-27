/**
 * Long form study guides for Bankroll Manager, Training Games and the
 * Personal Poker Assistant / Leak Finder. Each guide is a public
 * /guides/<slug> page with a Quick Answer, steps, FAQ and Article schema.
 * Titles stay at or under 44 characters.
 *
 * Existing /learn bankroll lessons stay the teaching pages. These guides
 * answer the search questions and link those lessons instead of copying them.
 *
 * House style: Title Case, no em dashes, no hyphens between words.
 */

function guide(partial) {
  return {
    rankedOptions: partial.rankedOptions,
    matrixColumns: partial.matrixColumns,
    matrixRows: partial.matrixRows,
    howToVet: partial.howToVet,
    faqs: partial.faqs,
    relatedLinks: partial.relatedLinks,
    ...partial,
  };
}

export const STUDY_GUIDES = {
  'how-much-bankroll-for-1-2': guide({
    slug: 'how-much-bankroll-for-1-2',
    canonical: '/guides/how-much-bankroll-for-1-2',
    parentLabel: 'Bankroll Manager',
    parentHref: '/features/bankroll-tax-tracker',
    eyebrow: 'Bankroll Manager Guide',
    title: 'How Much Bankroll For $1/$2',
    heading: 'How Much Bankroll For $1/$2',
    description:
      'How Much Bankroll You Need For $1/$2 Cash Games, With A Worked Dollar Example And A Link To The Smarter.Poker Bankroll Manager.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20Much%20Bankroll%20For%20%241%2F%242',
    quickAnswer:
      'For A $1/$2 Cash Game, A Common Guideline Is 20 To 50 Buy Ins. If The Room Buy In Is $200, 20 Buy Ins Is $4,000 And 30 Buy Ins Is $6,000. Confirm The Actual Buy In Before You Sit. Log Each Session In Bankroll Manager So The Count Stays Honest. These Counts Are Conventions, Not A Smarter.Poker Measurement.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Bankroll Manager',
        bestFor: 'Best Free Session Log For The Count',
        verdict:
          'Log The $1/$2 Buy In, Cash Out And Time. Session Logging And The Profit Graph Are Free. The Ledger Does Not Hold Money.',
        pros: [
          'Free Session Logging',
          'Profit Graph From The Sessions You Enter',
          'Links To The Cash Game Bankroll Lesson',
        ],
        cons: ['You Still Choose The Buy In Count Yourself'],
      },
      {
        rank: 2,
        name: 'A Written Buy In Count',
        bestFor: 'Players Who Want The Guideline On Paper',
        verdict:
          'Write The Stake, The Room Buy In And The Number Of Buy Ins You Will Keep. Recheck It After A Downswing.',
        pros: ['Works Without An App', 'Makes The Move Up Or Down Explicit'],
        cons: ['Easy To Lose Track Of After Several Sessions'],
      },
      {
        rank: 3,
        name: 'A Spreadsheet',
        bestFor: 'Players Who Already Keep One',
        verdict:
          'A Sheet Can Hold The Same Session Lines. It Does Not Grade Hands Or Open Leak Finder.',
        pros: ['Full Control Of The Columns'],
        cons: ['No Built In Profit Graph Unless You Build One'],
      },
    ],
    matrixColumns: ['Step', 'What To Check', 'Where To Do It'],
    matrixRows: [
      ['Confirm The Buy In', 'The $1/$2 Room Cap, Often Near $200', 'Ask The Room'],
      ['Pick A Count', '20 To 50 Buy Ins', 'Cash Game Bankroll Lesson'],
      ['Log The Session', 'Buy In, Cash Out, Time', 'Bankroll Manager'],
      ['Review The Graph', 'Wins, Losses And Trend', 'Bankroll Manager Dashboard'],
    ],
    howToVet: [
      'Ask The Room For The $1/$2 Buy In Before You Sit. Do Not Assume Every Room Uses The Same Cap.',
      'Multiply That Buy In By The Count You Chose. Write The Dollar Total Down.',
      'Log Every Session In Bankroll Manager So The Remaining Count Is Based On Real Results.',
      'If The Count Falls Below Your Floor, Move Down Or Stop. Do Not Reload From Money You Need Elsewhere.',
    ],
    faqs: [
      {
        q: 'How Much Bankroll Do I Need For $1/$2?',
        a: 'A Common Guideline Is 20 To 50 Buy Ins. If The Buy In Is $200, That Is $4,000 To $10,000. Confirm The Room Buy In First.',
      },
      {
        q: 'How Much Bankroll Do I Need For $2/$5?',
        a: 'Use The Same Count At The Higher Stake. If The $2/$5 Buy In Is $500, 20 Buy Ins Is $10,000.',
      },
      {
        q: 'Is 20 Buy Ins Enough For $1/$2?',
        a: '20 Buy Ins Is The Low End Of The Common Cash Game Range. A Tougher Game Or A Player Who Wants A Quieter Downswing Often Keeps More.',
      },
      {
        q: 'Does Bankroll Manager Tell Me When To Move Up?',
        a: 'It Shows The Sessions And The Profit Graph. You Still Choose The Stake. The Cash Game Lesson Explains The Guideline.',
      },
      {
        q: 'Is Bankroll Manager Free?',
        a: 'Session Logging, Win Loss Tracking And The Profit Graph Are Free. Pro Tools Need VIP Or A 24 Hour Pass For 25 Diamonds.',
      },
      {
        q: 'Where Is The Cash Game Bankroll Lesson?',
        a: 'Open https://smarter.poker/learn/cash-game-bankroll. This Guide Links That Lesson Instead Of Repeating It.',
      },
    ],
    primaryCta: { label: 'Open Bankroll Manager', href: '/hub/bankroll-manager' },
    secondaryCta: { label: 'Read The Bankroll Guide', href: '/features/bankroll-tax-tracker' },
    relatedLinks: [
      { label: 'How To Track Poker Results', href: '/guides/how-to-track-poker-results' },
      { label: 'Bankroll Rules For Cash Games', href: '/learn/cash-game-bankroll' },
      { label: 'Bankroll Manager Feature Page', href: '/features/bankroll-tax-tracker' },
      { label: 'Open Bankroll Manager', href: '/hub/bankroll-manager' },
    ],
  }),

  'how-to-track-poker-results': guide({
    slug: 'how-to-track-poker-results',
    canonical: '/guides/how-to-track-poker-results',
    parentLabel: 'Bankroll Manager',
    parentHref: '/features/bankroll-tax-tracker',
    eyebrow: 'Bankroll Manager Guide',
    title: 'How To Track Poker Results',
    heading: 'How To Track Poker Results',
    description:
      'How To Track Poker Results Session By Session, What To Write Down, And How Bankroll Manager Totals The Ledger.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Track%20Poker%20Results',
    quickAnswer:
      'To Track Poker Results, Write One Line Per Session: Date, Place, Game, Stake, Buy In, Cash Out And Time Played. Smarter.Poker Bankroll Manager Stores Those Sessions, Totals Wins And Losses, And Draws A Profit Graph. Session Logging Is Free. The Ledger Records What You Enter. It Does Not Hold Money.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Bankroll Manager',
        bestFor: 'Best Free Poker Session Ledger',
        verdict:
          'Log Cash Games And Tournaments, See The Profit Graph, And Keep Receipts And Tax Records With Bankroll Pro.',
        pros: ['Free Session Logging', 'Hourly Results With Bankroll Pro', 'CSV, JSON Or PDF Export With Bankroll Pro'],
        cons: ['You Must Enter Each Session'],
      },
      {
        rank: 2,
        name: 'A Pocket Notebook',
        bestFor: 'A Live Session With No Phone Habit',
        verdict: 'Write The Same Fields Before You Leave The Room, Then Copy Them Into The Ledger.',
        pros: ['Works When The Phone Stays In A Pocket'],
        cons: ['Easy To Skip A Line'],
      },
      {
        rank: 3,
        name: 'A Spreadsheet',
        bestFor: 'Players Who Already Total Columns',
        verdict: 'A Sheet Can Hold The Same Fields. Bankroll Manager Adds The Graph And The Pro Tax Tools.',
        pros: ['Custom Columns'],
        cons: ['No Shared Link To Leak Finder Or Training Games'],
      },
    ],
    matrixColumns: ['Field', 'Why It Matters', 'Where It Lives'],
    matrixRows: [
      ['Date And Place', 'Separates One Session From The Next', 'Bankroll Manager'],
      ['Stake And Game', 'Keeps $1/$2 Apart From $2/$5', 'Bankroll Manager'],
      ['Buy In And Cash Out', 'The Result Of The Session', 'Bankroll Manager'],
      ['Time Played', 'Hourly Results With Bankroll Pro', 'Bankroll Manager'],
    ],
    howToVet: [
      'Write The Session Before You Spend The Cash Out. Memory Drops Small Losing Sessions First.',
      'Use Dollar Stakes Such As $1/$2 Or $2/$5, And The Actual Buy In You Used.',
      'Log The Session In Bankroll Manager The Same Day.',
      'Read The Profit Graph After A Block Of Sessions, Not After One Night.',
    ],
    faqs: [
      {
        q: 'How Do I Track Poker Results?',
        a: 'Log Each Session With Date, Game, Stake, Buy In, Cash Out And Time. Bankroll Manager Totals The Results.',
      },
      {
        q: 'What Should A Poker Session Log Include?',
        a: 'Date, Place, Game, Stake, Buy In, Cash Out And Time Played. Add Notes If A Session Was Unusual.',
      },
      {
        q: 'Is Session Logging Free?',
        a: 'Yes. Session Logging, Win Loss Tracking And The Profit Graph Are Free.',
      },
      {
        q: 'Can I Track Tournament Results Too?',
        a: 'Yes. Bankroll Manager Records Cash Games And Tournaments In One Ledger.',
      },
      {
        q: 'Can I Export The Results?',
        a: 'Yes, With Bankroll Pro. Download CSV, JSON Or PDF. Those Files Are Records For You Or Your Preparer.',
      },
      {
        q: 'Where Do I Open The Ledger?',
        a: 'Open https://smarter.poker/hub/bankroll-manager.',
      },
    ],
    primaryCta: { label: 'Open Bankroll Manager', href: '/hub/bankroll-manager' },
    secondaryCta: { label: 'Read The Bankroll Guide', href: '/features/bankroll-tax-tracker' },
    relatedLinks: [
      { label: 'How Much Bankroll For $1/$2', href: '/guides/how-much-bankroll-for-1-2' },
      { label: 'Bankroll Manager Feature Page', href: '/features/bankroll-tax-tracker' },
      { label: 'Best Free Poker Bankroll Trackers', href: '/compare/best-free-poker-bankroll-tracker-apps' },
    ],
  }),

  'best-poker-training-games': guide({
    slug: 'best-poker-training-games',
    canonical: '/guides/best-poker-training-games',
    parentLabel: 'Training Games',
    parentHref: '/features/poker-training-games',
    eyebrow: 'Training Games Guide',
    title: 'Best Poker Training Games',
    heading: 'Best Poker Training Games',
    description:
      'Best Poker Training Games On Smarter.Poker: 107 Server Graded Games For Cash, Tournaments And Spins, With The First Three Levels Free.',
    ogImage: 'https://smarter.poker/api/og/compare?title=Best%20Poker%20Training%20Games',
    quickAnswer:
      'The Best Poker Training Games On Smarter.Poker Are The 107 Server Graded Games For Cash, Tournaments, Spins, Mental Game And Advanced Spots. Pick The Format You Play, Answer Before You Look, And Read The Grade. Levels 1 To 3 Of Every Game Are Free With An Account. Higher Levels Need VIP Or A 24 Hour Pass For 25 Diamonds.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Training Games',
        bestFor: 'Best Free Starting Set Of Graded Hands',
        verdict:
          '107 Games, Server Grades, And A Path Into Leak Finder When The Same Mistake Keeps Coming Back.',
        pros: ['Levels 1 To 3 Free', 'Cash, Tournament And Spins Games', 'Server Grades Every Answer'],
        cons: ['Higher Levels Need VIP Or A Day Pass'],
      },
      {
        rank: 2,
        name: 'One Decision For A Week',
        bestFor: 'Practice That Carries To The Table',
        verdict: 'Stay On One Spot, Say The Reason Aloud, And Repeat Misses On Another Day.',
        pros: ['Easier To Recall', 'Fits A Short Session'],
        cons: ['Feels Slower Than Mixing Many Spots'],
      },
      {
        rank: 3,
        name: 'A Solver File Alone',
        bestFor: 'Players Who Already Read Ranges',
        verdict: 'A Solver File Shows Frequencies. Training Games Ask You To Choose First, Then Show The Grade.',
        pros: ['Deep Study For One Spot'],
        cons: ['No Session Grade Unless You Build One'],
      },
    ],
    matrixColumns: ['Goal', 'Where To Start', 'What You Get'],
    matrixRows: [
      ['Cash Decisions', 'Cash Games In Training', 'A Grade After Each Answer'],
      ['Tournament Decisions', 'Tournament Games', 'A Grade After Each Answer'],
      ['Short Stack Spins', 'Spins Games', 'A Grade After Each Answer'],
      ['Repeated Misses', 'Leak Finder', 'A Ranked List Of Leaks'],
    ],
    howToVet: [
      'Pick The Format You Actually Play: Cash, Tournaments Or Spins.',
      'Play Levels 1 To 3 First. They Are Free With An Account.',
      'Answer Before You Reveal The Grade.',
      'If The Same Miss Repeats, Open Leak Finder And Drill That Spot.',
    ],
    faqs: [
      {
        q: 'What Are The Best Poker Training Games?',
        a: 'On Smarter.Poker, Start With The Cash, Tournament Or Spins Games That Match How You Play. There Are 107 Games.',
      },
      {
        q: 'Are The Training Games Free?',
        a: 'Levels 1 To 3 Of Every Game Are Free With An Account. Higher Levels Need VIP Or A 24 Hour Pass For 25 Diamonds.',
      },
      {
        q: 'How Are Answers Graded?',
        a: 'The Server Grades Every Answer. Solver Drills Use The Solved Strategy For The Hand And Ranges Shown.',
      },
      {
        q: 'Can I Train Tournament Poker Here?',
        a: 'Yes. There Are Separate Tournament Games Beside Cash And Spins.',
      },
      {
        q: 'Where Do Training Games Link To Leak Finder?',
        a: 'Open https://smarter.poker/hub/personal-assistant/leaks After You Have Recorded Hands Or Training Decisions.',
      },
      {
        q: 'Where Do I Start?',
        a: 'Open https://smarter.poker/hub/training.',
      },
    ],
    primaryCta: { label: 'Start Training Games', href: '/hub/training' },
    secondaryCta: { label: 'Read The Training Guide', href: '/features/poker-training-games' },
    relatedLinks: [
      { label: 'How To Practice Poker Decisions', href: '/guides/how-to-practice-poker-decisions' },
      { label: 'Training Games Feature Page', href: '/features/poker-training-games' },
      { label: 'How To Find Leaks In Your Game', href: '/guides/how-to-find-leaks-in-your-game' },
    ],
  }),

  'how-to-practice-poker-decisions': guide({
    slug: 'how-to-practice-poker-decisions',
    canonical: '/guides/how-to-practice-poker-decisions',
    parentLabel: 'Training Games',
    parentHref: '/features/poker-training-games',
    eyebrow: 'Training Games Guide',
    title: 'How To Practice Poker Decisions',
    heading: 'How To Practice Poker Decisions',
    description:
      'How To Practice Poker Decisions With Server Graded Training Games, One Spot At A Time, Then Review Misses In Leak Finder.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Practice%20Poker%20Decisions',
    quickAnswer:
      'To Practice Poker Decisions, Pick One Spot, Answer Before You Look, And Read The Server Grade. Repeat The Misses On Another Day. Smarter.Poker Training Games Grade Each Answer. When The Same Miss Repeats, Open Leak Finder And Drill That Leak. Levels 1 To 3 Of Every Game Are Free With An Account.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Training Games',
        bestFor: 'Best Graded Practice Loop',
        verdict: 'Choose An Action, Then See The Grade And Why. Solver Drills Also Show How Often Each Action Is Used.',
        pros: ['Server Grades', 'Free First Three Levels', 'Links To Leak Finder'],
        cons: ['Higher Levels Need VIP Or A Day Pass'],
      },
      {
        rank: 2,
        name: 'A Written Hand Review',
        bestFor: 'Live Hands You Cannot Upload Yet',
        verdict: 'Write The Street, The Action And Why. Later, Type The Hand Into The Personal Poker Assistant.',
        pros: ['Works At A Live Table After The Hand'],
        cons: ['No Grade Until You Review It'],
      },
      {
        rank: 3,
        name: 'Watching A Solver Without Answering',
        bestFor: 'A First Look At A New Spot',
        verdict: 'Watching Helps Once. Practice Needs You To Choose Before You See The Answer.',
        pros: ['Fast Overview'],
        cons: ['Easy To Feel Ready Without Deciding'],
      },
    ],
    matrixColumns: ['Step', 'What To Do', 'Where'],
    matrixRows: [
      ['Pick One Spot', 'One Position Or Street', 'Training Games'],
      ['Answer First', 'Choose Before The Grade', 'Training Games'],
      ['Read The Grade', 'Best Answer And Why', 'Training Games'],
      ['Repeat Misses', 'Same Spot Another Day', 'Training Games Or Leak Finder'],
    ],
    howToVet: [
      'Choose One Decision, Such As A Flop Continuation Or A River Call.',
      'Answer Before You Reveal The Grade.',
      'Write Why You Chose That Action.',
      'Return To The Misses On Another Day, Then Check Leak Finder If The Miss Repeats.',
    ],
    faqs: [
      {
        q: 'How Should I Practice Poker Decisions?',
        a: 'Pick One Spot, Answer Before You Look, Read The Grade, And Repeat Misses On Another Day.',
      },
      {
        q: 'How Long Should A Practice Session Be?',
        a: 'A Short Session On One Spot Beats A Mix Of Twenty Spots You Cannot Recall.',
      },
      {
        q: 'Do Training Games Show Why An Answer Missed?',
        a: 'Yes. After The Grade You See The Best Answer And Why. Solver Drills Also Show How Often Each Action Is Used.',
      },
      {
        q: 'What If I Keep Missing The Same Spot?',
        a: 'Open Leak Finder. It Groups Repeated Mistakes And Lets You Open A Drill From The Leak.',
      },
      {
        q: 'Is Practice Free?',
        a: 'Levels 1 To 3 Of Every Game Are Free With An Account.',
      },
      {
        q: 'Where Do I Start?',
        a: 'Open https://smarter.poker/hub/training.',
      },
    ],
    primaryCta: { label: 'Start Training Games', href: '/hub/training' },
    secondaryCta: { label: 'Read The Training Guide', href: '/features/poker-training-games' },
    relatedLinks: [
      { label: 'Best Poker Training Games', href: '/guides/best-poker-training-games' },
      { label: 'How To Find Leaks In Your Game', href: '/guides/how-to-find-leaks-in-your-game' },
      { label: 'Open Training Games', href: '/hub/training' },
    ],
  }),

  'how-to-find-leaks-in-your-game': guide({
    slug: 'how-to-find-leaks-in-your-game',
    canonical: '/guides/how-to-find-leaks-in-your-game',
    parentLabel: 'Personal Poker Assistant',
    parentHref: '/features/poker-ai-coach',
    eyebrow: 'Leak Finder Guide',
    title: 'How To Find Leaks In Your Game',
    heading: 'How To Find Leaks In Your Game',
    description:
      'How To Find Leaks In Your Poker Game With Smarter.Poker Leak Finder: Group Repeated Mistakes, Rank Them By Cost, Then Drill Them.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Find%20Leaks%20In%20Your%20Game',
    quickAnswer:
      'To Find Leaks In Your Poker Game, Review Finished Hands And Look For The Same Mistake In The Same Spot More Than Once. Smarter.Poker Leak Finder Groups Repeated Mistakes By Position, Street And Action, Then Ranks Them By What They Cost. One Cooler Is Not A Leak. Running An Audit Needs VIP Or A 24 Hour Pass For 100 Diamonds. Study After The Session, Never During A Hand.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Leak Finder',
        bestFor: 'Best Grouped Leak List From Your Hands',
        verdict:
          'It Groups Repeated Mistakes From Recorded Hands And Training, Ranks Them By Cost, And Opens A Drill From The Leak.',
        pros: ['Groups Repeats, Not One Hand', 'Ranks By Cost', 'Opens A Practice Drill'],
        cons: ['An Audit Needs VIP Or A Day Pass'],
      },
      {
        rank: 2,
        name: 'A Hand Review Notebook',
        bestFor: 'Live Hands You Write Down',
        verdict: 'Mark The Street And The Action. A Leak Is The Mark That Keeps Coming Back.',
        pros: ['Works With No Upload'],
        cons: ['You Must Group The Repeats Yourself'],
      },
      {
        rank: 3,
        name: 'Win Rate Alone',
        bestFor: 'A Long Sample Of Results',
        verdict: 'Results Show Whether You Won. They Do Not Name The Street Or Position That Cost You.',
        pros: ['Simple To Track In Bankroll Manager'],
        cons: ['Does Not Name The Leak'],
      },
    ],
    matrixColumns: ['Step', 'What To Look For', 'Where'],
    matrixRows: [
      ['Collect Hands', 'Finished Hands Only', 'Personal Poker Assistant'],
      ['Replay The Hand', 'Street By Street', 'Review My Play'],
      ['Group Repeats', 'Same Position, Street And Action', 'Leak Finder'],
      ['Drill The Leak', 'The Spot That Keeps Costing', 'Training Drill'],
    ],
    howToVet: [
      'Wait Until The Hand Is Finished. Do Not Ask For Help During The Hand.',
      'Upload A Hand History Or Type The Live Hand In Plain English.',
      'Run Leak Finder And Read The Highest Cost Repeat First.',
      'Open The Drill For That Leak And Practice It In Training Games.',
    ],
    faqs: [
      {
        q: 'How Do I Find Leaks In My Poker Game?',
        a: 'Review Finished Hands And Look For The Same Mistake In The Same Spot. Leak Finder Groups Those Repeats And Ranks Them By Cost.',
      },
      {
        q: 'Is One Bad Session A Leak?',
        a: 'No. A Leak Is A Repeated Mistake In The Same Kind Of Spot. One Cooler Is Variance.',
      },
      {
        q: 'Is Leak Finder Free?',
        a: 'Opening The Assistant And Replaying Hands Are Free. Running An Audit Needs VIP Or A 24 Hour Pass For 100 Diamonds.',
      },
      {
        q: 'Can I Use Leak Finder During A Hand?',
        a: 'No. It Is For Study After The Session.',
      },
      {
        q: 'What Do I Do After I See A Leak?',
        a: 'Open The Practice Drill From That Leak And Repeat The Spot.',
      },
      {
        q: 'Where Do I Open Leak Finder?',
        a: 'Open https://smarter.poker/hub/personal-assistant/leaks.',
      },
    ],
    primaryCta: { label: 'Open Leak Finder', href: '/hub/personal-assistant/leaks' },
    secondaryCta: { label: 'Read The Assistant Guide', href: '/features/poker-ai-coach' },
    relatedLinks: [
      { label: 'How To Review Poker Hands', href: '/guides/how-to-review-poker-hands' },
      { label: 'Personal Poker Assistant Feature Page', href: '/features/poker-ai-coach' },
      { label: 'Best Poker Training Games', href: '/guides/best-poker-training-games' },
    ],
  }),

  'how-to-review-poker-hands': guide({
    slug: 'how-to-review-poker-hands',
    canonical: '/guides/how-to-review-poker-hands',
    parentLabel: 'Personal Poker Assistant',
    parentHref: '/features/poker-ai-coach',
    eyebrow: 'Personal Poker Assistant Guide',
    title: 'How To Review Poker Hands',
    heading: 'How To Review Poker Hands',
    description:
      'How To Review Poker Hands After A Session: Replay Each Street, Grade Only Solved Spots, Then Send Repeats To Leak Finder.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Review%20Poker%20Hands',
    quickAnswer:
      'To Review Poker Hands, Wait Until The Session Is Over, Then Replay Each Street. Smarter.Poker Personal Poker Assistant Grades A Decision Only When It Matches A Solved Spot. Other Hands Stay Replay Only. Upload A Supported Hand History Or Type A Live Hand In Plain English. Opening Review Is Free. There Is No Chat And No Voice Entry.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Personal Poker Assistant',
        bestFor: 'Best Free Hand Replay After A Session',
        verdict:
          'Replay Street By Street. Solved Spots Show A Grade. Unsolved Spots Stay Replay Only, So You Do Not Study A Made Up Number.',
        pros: ['Free Replay', 'Honest Replay Only Mark', 'Path Into Leak Finder'],
        cons: ['Not For Use During A Hand'],
      },
      {
        rank: 2,
        name: 'A Written Street Log',
        bestFor: 'Live Hands With No Export',
        verdict: 'Write Positions, Stacks, Board And Actions. Type The Hand Later In Plain English.',
        pros: ['Works In A Card Room After The Hand'],
        cons: ['Easy To Miss A Stack Size'],
      },
      {
        rank: 3,
        name: 'A General Chatbot',
        bestFor: 'Explaining A Term, Not Settling A Close Spot',
        verdict: 'A Chatbot Can Invent A Pot Or A Range. Prefer A Replay That Keeps The Actual Hand.',
        pros: ['Can Explain A Word'],
        cons: ['Can Describe A Different Hand From Yours'],
      },
    ],
    matrixColumns: ['Step', 'What To Keep', 'Where'],
    matrixRows: [
      ['Save The Hand', 'Positions, Stacks, Board, Actions', 'Upload Or Type'],
      ['Replay Streets', 'One Street At A Time', 'Review My Play'],
      ['Read The Grade', 'Only On A Solved Spot', 'Hand Review'],
      ['Send Repeats', 'The Same Miss Again', 'Leak Finder'],
    ],
    howToVet: [
      'Review After The Session, Never During A Hand.',
      'Keep The Actual Positions, Stacks And Board.',
      'If The Spot Is Not Solved, Treat The Hand As Replay Only.',
      'When The Same Miss Repeats, Open Leak Finder.',
    ],
    faqs: [
      {
        q: 'How Do I Review Poker Hands?',
        a: 'After The Session, Replay Each Street. Use The Personal Poker Assistant To Upload Or Type The Hand.',
      },
      {
        q: 'Does Every Hand Get A Grade?',
        a: 'No. A Decision Gets A Grade Only When It Matches A Solved Spot. Other Hands Stay Replay Only.',
      },
      {
        q: 'Can I Type A Live Hand?',
        a: 'Yes. You Can Type A Live Hand In Plain English If You Have No Export.',
      },
      {
        q: 'Is Hand Review Free?',
        a: 'Opening The Assistant And Replaying Hands Are Free. Leak Audits Need VIP Or A 24 Hour Pass For 100 Diamonds.',
      },
      {
        q: 'Is There A Chat Coach?',
        a: 'No. There Is No Chat And No Voice Entry.',
      },
      {
        q: 'Where Do I Open Review?',
        a: 'Open https://smarter.poker/hub/personal-assistant/review.',
      },
    ],
    primaryCta: { label: 'Open Personal Poker Assistant', href: '/hub/personal-assistant' },
    secondaryCta: { label: 'Read The Assistant Guide', href: '/features/poker-ai-coach' },
    relatedLinks: [
      { label: 'How To Find Leaks In Your Game', href: '/guides/how-to-find-leaks-in-your-game' },
      { label: 'Open Hand Review', href: '/hub/personal-assistant/review' },
      { label: 'Personal Poker Assistant Feature Page', href: '/features/poker-ai-coach' },
    ],
  }),
};

export const STUDY_GUIDE_LIST = Object.freeze(Object.values(STUDY_GUIDES));

export const STUDY_GUIDE_PATHS = Object.freeze(STUDY_GUIDE_LIST.map((guide) => guide.canonical));

export function getStudyGuide(slug) {
  return STUDY_GUIDES[slug] || null;
}
