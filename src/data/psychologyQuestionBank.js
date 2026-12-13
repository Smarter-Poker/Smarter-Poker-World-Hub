/**
 * PSYCHOLOGY QUESTION BANK
 * ===========================================================================
 * Deterministic question source for SCENARIO games (psy-001..psy-020 and
 * cash-020). These are authored concepts, not solver recommendations.
 * Bank membership is not individual approval: the trusted question-review
 * ledger must bind each exact served question before a player can see it.
 * Runtime selection is deterministic and does not generate new advice.
 *
 * Each raw question:
 *   q  - question text
 *   s  - scenario description (rendered above the question)
 *   o  - exactly 4 option strings, exactly one clearly best
 *   c  - index (0-3) of the correct option
 *   e  - 2-3 sentence explanation teaching the principle
 *   d  - difficulty 1-5
 *   m  - optional metadata { tiltLevel, emotionalState, triggerType }
 *        (PsychologyTiltControlUI renders a tilt meter when present)
 *
 * Bank contract:
 *   Every SCENARIO game bucket holds at least 30 distinct entries, because a
 *   Level 12 attempt requires 30 mastery hands (trainingMasteryMinimum) and
 *   the batch-preload route de-duplicates canonical question ids. The
 *   selector never pads a batch by repeating an entry: when a bucket is
 *   exhausted the caller receives fewer questions and must report the
 *   shortfall honestly rather than serve the same hand twice.
 *
 * Public API:
 *   getPsychologyQuestions(gameId, level, count, seenIds) -> formatted
 *   questions matching the training contract consumed by useGTOTrainer /
 *   GTOQuestionCard:
 *   { id, gameId, level, question, scenario: { isPsychology, description },
 *     options: [{ id, text }], correctAnswer, explanation,
 *     gtoFrequencies: { <optionId>: 0-100 }, difficulty, metadata? }
 * ===========================================================================
 */

const OPTION_IDS = ['a', 'b', 'c', 'd'];

const BANK = {

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-001: TILT CONTROL — Emotional regulation
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-001': [
        {
            "q": "Which First Step Follows Your Reset Routine?",
            "s": "You Notice Anger After Losing A Pot. Your Routine Starts With One Deliberate Breath And A Word For What You Feel.",
            "o": [
                "Take A Slow Breath And Name The Feeling",
                "Restrict Your Next Few Hands To Premium Pairs",
                "Play Faster To Get Past The Lost Pot",
                "Change Stakes To Try To Restore Confidence"
            ],
            "c": 0,
            "e": "Your Routine Begins With Recognizing Your Reaction. Changing Speed, Stakes Or Starting Hands Skips That Step. Check Whether You Are Ready To Continue Before Playing Again.",
            "d": 1
        },
        {
            "q": "What Is Missing From This Reset Plan?",
            "s": "Your Note Says To Stay Calm After Losing Two Pots In A Row. A Practice Partner Wants To Rehearse The Plan With You.",
            "o": [
                "A Specific Action To Practice When The Trigger Occurs",
                "A Prediction Of The Size Of The Next Lost Pot",
                "A Minimum Number Of Wins To Restore Confidence",
                "A List Of Hands That Would Have Won Both Pots"
            ],
            "c": 0,
            "e": "The Trigger Is Clear But The Response Is Vague. An Action Such As Marking The Hand And Checking Your Focus Gives You Something Concrete To Rehearse.",
            "d": 1
        },
        {
            "q": "Which Cue Appeared Before The First Missed Decision Check?",
            "s": "Your Notes Show A Tight Grip On The Chips At 8 PM, A Skipped Pot Count At 8:05 PM, A Rushed Call At 8:10 PM And An Argument At 8:15 PM.",
            "o": [
                "The Change In Your Grip On The Chips",
                "The First Time You Skipped Counting The Pot",
                "The Call You Made In A Hurry",
                "The Argument That Followed The Hand"
            ],
            "c": 0,
            "e": "In This Record The Grip Changed Five Minutes Before The First Skipped Check. You Can Use It As A Personal Reminder Without Assuming The Same Cue Has The Same Meaning For Other Players.",
            "d": 1
        },
        {
            "q": "Which Thought Shows A Revenge Motive?",
            "s": "A Player Who Just Beat You Joins Another Table. You Are Trying To Identify Why You Want To Follow.",
            "o": [
                "I Want That Player To Feel The Loss I Felt",
                "I Want A Table With More Seats Available",
                "I Want To Practice Playing With Deeper Stacks",
                "I Want A Game That Fits My Planned Schedule"
            ],
            "c": 0,
            "e": "The Wish To Make A Specific Opponent Suffer Describes Retaliation. If You Notice That Motive, Pause And Reconsider Why You Want To Play Before Choosing A Table.",
            "d": 1
        },
        {
            "q": "What Does The Written Limit Decide?",
            "s": "You Decide Before Playing To End The Session At A Net Loss Of 100 Chips. You Have Reached That Loss And Still Feel Upset.",
            "o": [
                "When To Stop Under Your Existing Plan",
                "How Strongly You Will React To A Loss",
                "Which Earlier Call Caused The Session Loss",
                "When You Will Recover The Lost Chips"
            ],
            "c": 0,
            "e": "The Rule Sets A Stopping Point. It Cannot Determine Your Feelings, Diagnose A Past Decision Or Predict Future Results. The Amount Is Specific To This Example.",
            "d": 1
        },
        {
            "q": "Which Check Applies At The Start Of This Session?",
            "s": "You Ended Yesterday's Session Distracted. Today You Plan To Start Only If You Can Follow A Practice Hand And Recall The Action.",
            "o": [
                "Replay A Practice Hand And Reconstruct The Betting",
                "Use Yesterday's Final Result As The Readiness Test",
                "Use The Hours Since Your Last Session As Proof",
                "Check Whether The Previous Opponent Is Still Playing"
            ],
            "c": 0,
            "e": "Your Starting Condition Is About Following The Action Today. A Practice Hand Tests That Condition Directly. Time Elapsed And The Previous Result Do Not Measure It.",
            "d": 2
        },
        {
            "q": "Which Note Identifies Both The Change And Its Motive?",
            "s": "You Record Three Opens Outside Your Planned Range. Your Note At The Time Says You Wanted To Get Even Before Leaving.",
            "o": [
                "I Opened Outside My Range To Chase The Session Loss",
                "I Opened Outside My Range Because The Table Got Tighter",
                "I Used Larger Sizes To Discourage Three-Bets",
                "I Played Fewer Hands To Protect My Remaining Chips"
            ],
            "c": 0,
            "e": "The Record Identifies Opens Outside Your Range And A Wish To Recover Losses. A Shift In Table Conditions Or Bet Sizing Is Not Documented. Review The Decisions Separately Before Judging Their Value.",
            "d": 2
        },
        {
            "q": "How Can You Check Whether You Used The Pause?",
            "s": "Your Goal Is To Count To Three Before Each Practice Decision After A Marked Loss. You Want To Track Whether You Followed Through.",
            "o": [
                "Log Each Eligible Decision And Whether You Paused",
                "Count How Often Your Next Hand Won The Pot",
                "Measure The Average Size Of The Next Pot",
                "Rate How Calm You Felt At The End Of The Day"
            ],
            "c": 0,
            "e": "Track The Behavior You Planned To Practice. A Win, A Smaller Pot Or A Calm Evening Does Not Establish Whether You Paused At Each Decision.",
            "d": 2
        },
        {
            "q": "Which Thought Treats Study As A Claim On This Pot?",
            "s": "A Player Has Studied For Weeks And Feels Frustrated After Being Outdrawn. You Are Looking For A Belief That Effort Entitles Someone To Win.",
            "o": [
                "I Studied Harder So This Pot Should Be Mine",
                "I Studied This Spot And Want To Check My Notes",
                "I Feel Frustrated Even After All That Practice",
                "I Want To Practice This Decision Again Tomorrow"
            ],
            "c": 0,
            "e": "Effort Can Be Part Of Preparation. It Does Not Determine The Runout. Feeling Frustrated Or Wanting To Study Again Does Not By Itself Express Entitlement.",
            "d": 1
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            "q": "Which Entry Shows A Decision Process Changed?",
            "s": "Your Tilt Log Uses Two Columns, Feelings And Changes In How You Play. You Need An Entry For The Second Column.",
            "o": [
                "I Skipped My Usual Check Of The Effective Stack",
                "I Felt Disappointed When The River Arrived",
                "I Was Annoyed By How Long The Hand Took",
                "I Felt Nervous About Meeting My Study Partner"
            ],
            "c": 0,
            "e": "Skipping A Check Is A Change In Behavior. The Other Entries Describe Feelings. Record Both When Relevant Without Assuming One Caused The Other.",
            "d": 1
        },
        {
            "q": "Which Question Tests Whether Identity Is Driving Your Choice?",
            "s": "You Want To Call A Bet After Losing A Pot To The Same Opponent. You Want To Isolate Your Urge To Settle A Score While Holding All Strategic Reads Fixed.",
            "o": [
                "Would I Choose This Against An Identical Unnamed Opponent?",
                "Would I Choose This If The Bet Were Much Smaller?",
                "Would I Choose This If I Held A Stronger Hand?",
                "Would I Choose This With Another Player Still To Act?"
            ],
            "c": 0,
            "e": "Keep The Cards, Price, Action And Opponent Tendencies Fixed. Changing Just The Personal Identity Can Help You Examine A Grudge. Changing The Bet Or The Cards Tests A Different Question.",
            "d": 3
        },
        {
            "q": "Which Statement Adds An Unsupported Claim About Fairness?",
            "s": "Your Log Shows Three Consecutive Hands You Lost To The Same Opponent. It Contains No Information About The Shuffle.",
            "o": [
                "The Cards Were Arranged To Punish Me",
                "My Opponent Won All Three Recorded Hands",
                "I Lost Three Consecutive Hands In This Log",
                "I Need More Evidence To Evaluate The Deal"
            ],
            "c": 0,
            "e": "The Log Shows The Results. It Does Not Establish Deliberate Targeting. A Concern About The Deal Requires Evidence Beyond A Short Sequence Of Losses.",
            "d": 1
        },
        {
            "q": "Which Entry Gives You A Sequence You Can Reconstruct?",
            "s": "You Want Tomorrow's Review To Capture A Trigger, Your Reaction And The Next Action You Took, In That Order.",
            "o": [
                "Lost A Pot, Felt Angry, Then Skipped My Checklist",
                "Lost A Pot, Lost Another, Then Finished Down",
                "Felt Angry, Frustrated And Tired At The Table",
                "Skipped A Check, Rushed A Bet And Missed A Raise"
            ],
            "c": 0,
            "e": "The Selected Note Connects A Specific Event, A Feeling And A Behavior In Time. This Gives You A Sequence To Examine Without Assuming That One Event Caused The Next.",
            "d": 2
        },
        {
            "q": "What Does This Record Say About Your Calling Rate?",
            "s": "In A Practice Drill You Called 6 Of 20 Decisions Before A Distraction And 4 Of 10 Afterward. Compare The Observed Rates.",
            "o": [
                "It Rose From 30% To 40%",
                "It Fell From 60% To 40%",
                "It Fell From 30% To 20%",
                "It Rose From 30% To 44%"
            ],
            "c": 0,
            "e": "Divide Calls By Decisions In Each Period. Six Divided By Twenty Is 30% And Four Divided By Ten Is 40%. The Change Alone Cannot Establish A Cause Or Whether Those Calls Were Correct.",
            "d": 3
        },
        {
            "q": "Which Reminder Restores The Step You Missed?",
            "s": "During A Frustrating Drill You Checked Your Cards And Position But Kept Acting Before Counting The Pot. You Want A Short Reminder For That Specific Omission.",
            "o": [
                "Count The Pot Before Choosing An Action",
                "Identify Your Seat Before Looking At The Cards",
                "Recall The Last Showdown Before Betting",
                "Review The Opponent's Name Before Acting"
            ],
            "c": 0,
            "e": "The Missing Step Was Counting The Pot. A Useful Reminder Names That Step And When To Take It. The Reminder Does Not Prescribe An Action Or A Bet Size.",
            "d": 1
        },
        {
            "q": "Which Evidence Would Reveal A Change In Quiet Play?",
            "s": "You Remain Silent At The Table Even When Upset. Your Study Partner Wants To Check Whether You Skip More Decision Steps After A Loss.",
            "o": [
                "Compare Checklist Omissions Per Decision Before And After Losses",
                "Count The Number Of Outbursts During Losing Sessions",
                "Compare The Number Of Hands Won By Quiet Players",
                "Track The Number Of Words You Use After Each Pot"
            ],
            "c": 0,
            "e": "Count Missed Steps Relative To The Number Of Decisions In Each Period. Speech And Pot Results Do Not Measure Whether You Used Your Checklist.",
            "d": 2
        },
        {
            "q": "At Which Rating Does This Stop Rule First Apply?",
            "s": "Your Plan Says To End The Session When Your Own Frustration Rating Reaches 7 Out Of 10 Or More. Your Recorded Ratings In Order Are 3, 6, 7 And 8.",
            "o": [
                "At The First Rating Of 7",
                "At The First Rating Of 6",
                "At The First Rating Of 8",
                "At The Second Rating Above 7"
            ],
            "c": 0,
            "e": "The Rule Includes 7. A Rating Of 6 Is Below The Threshold And Waiting For 8 Would Delay The Planned Stop. This Is A Personal Rule For This Exercise.",
            "d": 1
        },
        {
            "q": "Which Factor Changed Alongside Your Frustration?",
            "s": "During The First Half Of Practice You Played One Table And Felt Calm. During The Second Half You Played Three Tables And Felt Frustrated. Errors Increased.",
            "o": [
                "The Number Of Tables Also Increased",
                "The Stakes Also Increased During Practice",
                "The Opponents Also Became More Aggressive",
                "The Planned Session Length Also Doubled"
            ],
            "c": 0,
            "e": "The Table Count Changed At The Same Time As Your Mood. The Record Does Not Isolate The Effect Of Either Change On Your Errors.",
            "d": 2
        },
        {
            "q": "Which Decision Keeps The Time Limit Intact?",
            "s": "You Set A Firm End Time Of 9 PM. The Last Hand Has Finished At 9 PM And You Are Down 40 Chips. You Want To Keep Playing Until You Break Even.",
            "o": [
                "End The Session At The Planned Time",
                "Extend Play Until You Recover Half The Loss",
                "Add A Short Session At A Different Table",
                "Play One More Orbit Before Deciding Again"
            ],
            "c": 0,
            "e": "The Agreed End Time Has Arrived And No Hand Is In Progress. Extending Play To Recover Chips Or Changing Tables Would Override The Same Limit.",
            "d": 1
        },
        {
            "q": "What Would Turn This Pattern Into A Personal Warning Sign?",
            "s": "On Four Occasions You Started Complaining About Luck Just Before Skipping Your Usual Range Review. You Want A Cue You Can Notice Before The Next Omission.",
            "o": [
                "Use The First Complaint As A Reminder To Check Your Process",
                "Wait For The Final Session Total Before Checking Your Process",
                "Use A Missed Range Review To Predict The Previous Complaint",
                "Wait Until You Have Counted Every Mistake After The Session"
            ],
            "c": 0,
            "e": "The Complaint Appeared Before Each Recorded Omission. It Can Serve As A Cue To Test In Future Practice. The Four Observations Do Not Prove That Complaining Caused A Mistake.",
            "d": 2
        },
        {
            "q": "What Is Still Unknown After Checking Your Results?",
            "s": "Your Session Ended Down 50 Chips. You Remember An Unlucky River But Have Not Examined Your Earlier Decisions.",
            "o": [
                "Whether Your Earlier Decisions Were Sound",
                "Whether Your Session Ended With A Net Loss",
                "Whether You Remember A Difficult River",
                "Whether The Session Cost You 50 Chips"
            ],
            "c": 0,
            "e": "The Net Result And Your Memory Of A River Are Given. Evaluating Earlier Decisions Requires Their Own Context, Including The Choices Available At The Time.",
            "d": 1
        },
        {
            "q": "Which Exercise Tests Your Readiness To Resume This Drill?",
            "s": "You Paused Because You Kept Losing Track Of The Pot. Your Practice Plan Requires Two Correct Pot Counts In A Row Before Resuming.",
            "o": [
                "Reconstruct Two Test Pots And Check Both Totals",
                "Wait Five Minutes Without Checking A Pot",
                "Recall How Many Chips You Lost In The Session",
                "Check Your Account Balance Twice Before Returning"
            ],
            "c": 0,
            "e": "The Plan Requires Two Consecutive Correct Counts. Rebuild Each Test Pot And Compare It With The Answer Key. A Delay Or An Account Check Does Not Test The Skill.",
            "d": 2
        },
        {
            "q": "Which Comparison Tests This Claim More Directly?",
            "s": "You Think You Make Fewer Errors When Angry. You Have Mood Ratings Recorded Before Each Drill And Results For Matched Sets Of Equal Difficulty.",
            "o": [
                "Compare Errors Per Decision Across The Recorded Mood Groups",
                "Compare Your Largest Wins On Days You Remember Being Angry",
                "Compare The Total Chips Won In Sessions Of Different Lengths",
                "Compare Your Mood After Winning With Your Mood After Losing"
            ],
            "c": 0,
            "e": "Use The Ratings Recorded Before Practice And Compare Error Rates On Matched Tasks. That Tests An Association In These Records. It Cannot Establish That Anger Improves Play.",
            "d": 3
        },
        {
            "q": "Which Statement Avoids A Prediction About The Next Deal?",
            "s": "You Just Lost Three Pots And Want A Reminder That Directs Attention Back To A Decision You Can Control.",
            "o": [
                "I Can Check The Price Before I Act",
                "My Next Hand Is Likely To Recover The Loss",
                "The Next Board Will Favor My Range",
                "The Next Opponent Will Fold To My Raise"
            ],
            "c": 0,
            "e": "Checking The Price Is A Step You Can Take. The Results Of The Next Hand, Board And Opponent Response Are Unknown In This Scenario.",
            "d": 1
        },
        {
            "q": "When Can You First Reassess Under This Rule?",
            "s": "At 8:54 PM You Start A Ten-Minute Break. Your Rule Says To Wait The Full Break Before Deciding Whether To Return.",
            "o": [
                "At 9:04 PM, After Ten Minutes",
                "At 9:00 PM, After Six Minutes",
                "At 9:03 PM, After Nine Minutes",
                "At 9:14 PM, After Twenty Minutes"
            ],
            "c": 0,
            "e": "Six Minutes Take You To 9 PM And Four More Complete The Break. Reaching 9:04 PM Allows Reassessment. You Do Not Have To Resume Play.",
            "d": 1
        },
        {
            "q": "Which Event Meets Your Definition Of A Trigger?",
            "s": "For This Exercise A Trigger Is An Event Followed Within Two Decisions By A Missed Check. You Recorded Four Separate Sequences.",
            "o": [
                "A Taunt Followed By A Missed Check On The Next Decision",
                "A Long Wait Followed By Three Completed Checks",
                "A Lost Pot Followed By A Missed Check Four Decisions Later",
                "A Loud Noise Followed By Two Completed Checks"
            ],
            "c": 0,
            "e": "The Taunt Is Followed By A Missed Check Within The Specified Window. This Exercise Uses A Timing Rule To Flag Events For Review. It Does Not Establish Causation.",
            "d": 2
        },
        {
            "q": "What Should You Practice To Address This Specific Mistake?",
            "s": "A Replay Confirms You Misread A Raise To 60 As A Raise By 60. You Are Upset And Want To Practice The Distinction Away From The Table.",
            "o": [
                "Compare The New Street Total With The Increase Over The Prior Bet",
                "Review Only Hands Where The Final Board Improved Your Hand",
                "Practice Recognizing Which Opponent Won The Most Pots",
                "Repeat The Session Until You Reach The Same Net Result"
            ],
            "c": 0,
            "e": "A Raise To An Amount Names The New Total For That Street. A Raise By An Amount Names The Increase Over The Previous Bet. Comparing Both On Examples Addresses The Documented Confusion.",
            "d": 2
        },
        {
            "q": "What Can You Conclude From These Timing Records?",
            "s": "Your Recorded Decision Times Fell From An Average Of 12 Seconds To 6 Seconds After An Argument. No Decision Has Been Graded Yet.",
            "o": [
                "Your Average Decision Time Was Cut In Half",
                "Your Decision Error Rate Doubled After The Argument",
                "Your Faster Decisions Were Worth Fewer Chips",
                "Your Opponents Could Identify Every Rushed Decision"
            ],
            "c": 0,
            "e": "Six Seconds Is Half Of Twelve. Timing Alone Does Not Reveal Accuracy, Expected Value Or What An Opponent Noticed. Review The Decisions Before Drawing Strategic Conclusions.",
            "d": 2
        },
        {
            "q": "Which Entry Separates A Recent Event From Earlier Frustration?",
            "s": "At 7 PM You Rated Your Frustration At 6 Out Of 10. A Comment At 7:10 PM Was Followed By A Rating Of 8. You Want To Describe The Timeline Accurately.",
            "o": [
                "Frustration Was Already At 6 Before The Comment",
                "The Comment Accounted For All Eight Points",
                "The Earlier Rating Was Zero Before The Comment",
                "The Higher Rating Proves The Comment Was Intentional"
            ],
            "c": 0,
            "e": "The First Rating Shows That Frustration Was Present Before The Comment. The Later Increase Does Not Establish What Caused It Or What The Speaker Intended.",
            "d": 2
        },
        {
            "q": "Which Measure Tracks Progress Toward Your Stated Goal?",
            "s": "Your Goal Is To Notice A Warning Sign And Use Your Reset Routine Before The Next Decision. You Record Each Warning Sign And Whether You Used The Routine In Time.",
            "o": [
                "The Share Of Warning Signs Followed By A Timely Reset",
                "The Share Of Sessions That Finished With A Profit",
                "The Share Of Hands That Reached A Showdown",
                "The Share Of Opponents Who Left Before You Did"
            ],
            "c": 0,
            "e": "Divide The Number Of Timely Resets By The Number Of Recorded Warning Signs When At Least One Sign Occurs. This Measures Follow-Through. It Does Not Measure Profit Or Prove That You Felt Calm.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-002: TIMING DISCIPLINE — Consistent action speed
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-002': [
        {
            q: 'Why is a consistent pre-action routine (same pace for most decisions) valuable in poker?',
            s: 'A live regular snap-folds trash, snap-raises premiums, and tanks only with medium-strength hands.',
            o: [
                'It makes sessions finish faster',
                'It keeps action speed from revealing hand strength',
                'It is required by casino rules',
                'It intimidates recreational players into folding',
            ],
            c: 1,
            e: 'Varying your tempo by hand strength creates one of the most reliable live tells: instant actions with easy decisions and tanks with marginal ones. A consistent baseline pace strips that signal away and also gives every decision a minimum standard of thought.',
            d: 1,
        },
        {
            q: 'You feel the urge to snap-call a river shove "because you already decided on the turn." What is the disciplined response?',
            s: 'Villain overbet-jams a river that completes the obvious flush draw. You hold top set.',
            o: [
                'Snap-call; changing plans mid-hand is weak',
                'Take your standard time anyway and re-evaluate',
                'Tank for three minutes to look strong, then call',
                'Fold without extra review because the river completed the most obvious draw',
            ],
            c: 1,
            e: 'A turn plan is a hypothesis, not a contract; the river card and villain\'s chosen sizing are new data that deserve a full evaluation at your normal pace. Snap-acting on stale conclusions is how prepared players still make unforced errors.',
            d: 2,
        },
        {
            q: 'What is the main mental-game cost of chronically rushing decisions when multi-tabling online?',
            s: 'A 6-tabling grinder notices he clicks within one second on almost every street, even in raised pots.',
            o: [
                'Higher rake per hour',
                'The B-game and C-game become the trained default',
                'Opponents can see his timing and adjust in real time',
                'Its main practical cost is physical strain from repeated clicking and keyboard use',
            ],
            c: 1,
            e: 'You do not just play hands, you train habits with every rep; rushed, thoughtless clicks groove autopilot into your unconscious game. Cutting tables or forcing a beat of deliberation on non-trivial spots ensures each rep reinforces your A-game process instead of eroding it.',
            d: 3,
        },
        {
            q: 'Which timing behavior most often signals YOUR OWN rising tilt rather than an opponent tell?',
            s: 'You are reviewing your session tape to build self-awareness.',
            o: [
                'Taking the same 5 seconds on every preflop decision',
                'Actions become faster and more impulsive after losses',
                'Occasionally tanking on a genuinely close river decision',
                'Using a time bank in a tough multiway spot',
            ],
            c: 1,
            e: 'Acceleration after losses is a classic behavioral marker of tilt: the emotional brain wants action and revenge, so it strips out deliberation. Monitoring your own tempo is a cheap, objective tilt alarm because pace changes before results collapse.',
            d: 2,
            m: { tiltLevel: 'Medium', emotionalState: 'Impulsive', triggerType: 'Recent Losses' },
        },
        {
            q: 'What is the best use of a structured decision checklist (range, position, sizing, plan) during play?',
            s: 'A student wants to stop making impulsive calls but worries a checklist will make him too slow.',
            o: [
                'Run it consciously on every significant decision until it becomes automatic',
                'Only run it when you are already tilted',
                'Use it in theory study but rarely at the table',
                'Replace it with gut feel as soon as possible, since checklists are for beginners',
            ],
            c: 0,
            e: 'Skills move from conscious effort to unconscious competence only through repeated deliberate use; the checklist feels slow precisely because it is still being learned. Once ingrained, the same quality of thought happens in seconds, which is the entire goal of process training.',
            d: 3,
        },
        {
            q: 'In a live game, an opponent is berating you for "taking too long" on a genuinely difficult river decision. What is the correct response?',
            s: 'You face a large check-raise on a paired river with a bluff-catcher, and a regular starts needling you about speed.',
            o: [
                'Snap-act to end the criticism',
                'Calmly finish your normal process',
                'Berate him back to establish dominance',
                'Fold immediately as a punishment to yourself for being slow',
            ],
            c: 1,
            e: 'Needling a tanking player is a common pressure tactic aimed at forcing a rushed mistake. Yielding trains opponents that pressure works on you; completing your standard process shows the needle costs him nothing but gains him nothing either.',
            d: 2,
            m: { tiltLevel: 'Low', emotionalState: 'Pressured', triggerType: 'Opponent Needle' },
        },
        {
            q: 'Why do mental-game coaches recommend acting at a steady pace even with the nuts?',
            s: 'You flop a royal flush draw and complete it on the turn. Your instinct is to bet instantly with excitement.',
            o: [
                'Fast bets are illegal with strong hands',
                'Different timing by hand class creates an exploitable pattern',
                'Slow play is usually more profitable with strong hands',
                'It gives you time to celebrate internally',
            ],
            c: 1,
            e: 'If your strong hands come out fast and your bluffs come out slow (or vice versa), observant opponents get a free read on every bet you make. Uniform tempo is the timing equivalent of range balance: it makes each individual action uninformative.',
            d: 2,
        },
        {
            q: 'A player uses his full time bank on trivial decisions to "annoy the table." What is the mental-game assessment of this habit?',
            s: 'An online regular stalls every fold in the big blind, hoping to tilt opponents.',
            o: [
                'It is a costless exploit worth keeping',
                'It is a negative-EV habit',
                'It is the strongest known form of table image control',
                'It is mandatory in tournament play',
            ],
            c: 1,
            e: 'Deliberate stalling rarely tilts competent opponents but reliably degrades your own rhythm, attention, and the game\'s overall quality. Angle-adjacent habits like this usually originate from the staller\'s own frustration, which is the actual problem to address.',
            d: 4,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the main purpose of taking the same amount of time on strong hands, weak hands, and bluffs?',
            s: 'A coach tells you to count to three before every action regardless of what you hold.',
            o: [
                'To slow the game down so that opponents become impatient and start making careless mistakes against you',
                'To remove timing as a source of information about your hand',
                'To give the dealer time to confirm the pot size before you commit chips',
                'To reduce acting out of turn by slowing every decision, even when the action is already clear',
            ],
            c: 1,
            e: 'Opponents read speed as strength or weakness, and a player who snap-calls with medium hands but tanks with monsters is broadcasting. A consistent pace makes every action look the same, so the only information available is the action itself.',
            d: 1,
        },
        {
            q: 'You have already decided to fold, but the pot is huge and you feel you "should" think longer. What is correct?',
            s: 'Facing a river shove with a clear fold, you notice an urge to hold the cards for a while so the table sees you took it seriously.',
            o: [
                'Hold the cards for at least thirty seconds so opponents believe you had a difficult decision and respect your future folds',
                'Act within your normal pace once the decision is made',
                'Show the fold to the table so that your image as a thinking player is reinforced for later hands',
                'Ask the dealer for a count and then fold slowly, because the count itself is useful information for later',
            ],
            c: 1,
            e: 'Performing a decision that is already made only leaks information about how you behave when you are not actually torn. A steady routine means acting at your normal pace once the analysis is finished, whatever the pot size.',
            d: 2,
        },
        {
            q: 'What is the disciplined way to use a shot clock or time bank in a difficult spot?',
            s: 'An online table gives you fifteen seconds plus a time bank, and you face a genuinely close river decision.',
            o: [
                'Use the full time bank on every decision so that the difficult spots do not stand out from the easy ones',
                'Use the time you need to run your checklist, then act',
                'Act quickly so that the opponent cannot draw any conclusions from your hesitation on this street',
                'Wait until the last second and then call, because opponents assume a last-second call means a weak hand',
            ],
            c: 1,
            e: 'Time is a tool for thinking, not a signal to manage. Running your checklist takes as long as it takes, and acting when it is done keeps your pace honest without rushing the hard decisions that deserve the extra seconds.',
            d: 2,
        },
        {
            q: 'Which habit most reliably prevents acting out of turn in a live game?',
            s: 'You have twice this session started to bet before the player on your right had acted.',
            o: [
                'Announcing your intention out loud before you touch any chips so the table can correct you in time',
                'Looking at the player to your right and confirming the action has reached you before deciding',
                'Look at your cards as soon as they arrive so your decision is finished before action reaches you',
                'Asking the dealer to point at you whenever it is your turn for the rest of the session',
            ],
            c: 1,
            e: 'Acting out of turn comes from attention running ahead of the action. The simplest durable fix is a physical habit: check the action has reached you before you begin your decision, every hand, so the sequence becomes automatic.',
            d: 1,
        },
        {
            q: 'What does a sudden change in your own action speed most often indicate?',
            s: 'You notice you snap-called three river bets in a row after playing at a steady pace all night.',
            o: [
                'That you have finally found your rhythm and should keep the faster pace for the rest of the session',
                'That your emotional state has changed and your process is being skipped',
                'That the opponents have become predictable enough that no thinking is required against them',
                'That the table has sped up and you are correctly matching its tempo to avoid standing out',
            ],
            c: 1,
            e: 'Your normal pace is the sound of your process running. When the pace changes without a strategic reason, the most likely explanation is that emotion has taken over and steps are being skipped, which is worth checking before the next decision.',
            d: 2,
        },
        {
            q: 'How should you respond to an opponent who acts instantly on every street to pressure you?',
            s: 'A player snap-bets every street against you and stares while you think.',
            o: [
                'Match his speed so that he cannot gain an advantage from making you look slow and uncertain at the table',
                'Keep your own pace and treat his speed as information about him, not as a demand on you',
                'Take extra time on every decision against him specifically, so that he becomes frustrated and starts making mistakes',
                'Ask the floor to slow him down, because instant action is a form of angle shooting in most card rooms',
            ],
            c: 1,
            e: 'An opponent controls his tempo, not yours. Keeping your own pace protects your process, and his instant actions become a pattern you can observe rather than a pressure you have to answer.',
            d: 2,
        },
        {
            q: 'Why is a written pre-action checklist more useful than trying to "think about everything" on each street?',
            s: 'Your coach hands you a five-item card to run through before every significant decision.',
            o: [
                'Because a written list impresses opponents and makes them play more cautiously against a prepared player',
                'Because a fixed sequence keeps the process complete under pressure and takes about the same time every hand',
                'Because the checklist lets you omit low-frequency factors and spend more time on common ones',
                'Because opponents cannot see which item you are considering, which hides your hand better than free thinking',
            ],
            c: 1,
            e: 'Under pressure the mind drops steps, usually the ones that matter most in that spot. A fixed sequence protects completeness, and because the sequence is the same every hand, it also produces the consistent pace that timing discipline depends on.',
            d: 3,
        },
        {
            q: 'A regular takes twenty seconds before every bet, then acts instantly whenever he checks. What have you learned?',
            s: 'You have watched this player for three orbits and the pattern has held every single time.',
            o: [
                'Nothing useful, because timing tells are unreliable and should be ignored against every opponent',
                'That his timing separates betting from checking, which is a leak you can use',
                'That he is deliberately reverse-telling and the pattern will flip as soon as you try to use it',
                'That he is inexperienced because strong regulars tend to decide routine checks much faster',
            ],
            c: 1,
            e: 'A consistent pattern observed across many hands is real information. His timing sorts his decisions into two visible groups before the chips move, which is exactly the kind of leak that steady-pace discipline is designed to prevent in your own game.',
            d: 3,
        },
        {
            q: 'What is the right amount of time to spend on a decision when you are dealt a premium hand preflop?',
            s: 'You look down at aces in the cutoff after folding for an hour.',
            o: [
                'Act faster than usual, because a quick raise looks like a steal and gets more action from the blinds',
                'The same time you would spend on any other opening decision',
                'Take extra time, because the size of the raise with aces deserves more thought than a normal open',
                'Wait until the players behind you look away, then raise, because they will assume you are stealing',
            ],
            c: 1,
            e: 'Premium hands are where timing leaks are most expensive. Spending the same time as on any other open means your best hands are indistinguishable from your steals, which is the entire point of a consistent routine.',
            d: 1,
        },
        {
            q: 'How does fatigue typically show up in timing before it shows up in results?',
            s: 'Eight hours into a session your win rate looks fine but something about your play feels different.',
            o: [
                'Decisions become slower across the board, because tired players compensate by thinking harder about everything',
                'Easy decisions get slower while hard decisions get faster, as the process degrades unevenly',
                'Timing does not change with fatigue, because action speed is a habit that operates independently of energy',
                'Only preflop timing changes, because postflop decisions are more engaging and keep a tired player alert',
            ],
            c: 1,
            e: 'A tired mind struggles with routine tasks and shortcuts the difficult ones, which inverts the normal pattern. Noticing that inversion in your own timing is one of the earliest warnings that decision quality is about to drop.',
            d: 3,
        },
        {
            q: 'What should you do when an opponent calls the clock on you during a legitimately difficult decision?',
            s: 'You have been thinking for about a minute in a large pot and a player across the table asks the floor for a clock.',
            o: [
                'Fold immediately to avoid the embarrassment of being timed out in front of the whole table',
                'Finish your decision within the allotted time without letting the interruption change the analysis',
                'Call regardless of your analysis, because folding after a clock is called looks weak and invites future clocks',
                'Argue with the floor that the clock was called too early so that you gain extra time to think',
            ],
            c: 1,
            e: 'The clock is a rule, not an insult, and the analysis you were doing is still the analysis that matters. Letting the interruption push you into a fold or a call abandons the decision to someone else\'s impatience.',
            d: 2,
        },
        {
            q: 'Why do coaches recommend deciding your action before the dealer finishes dealing the next street when possible?',
            s: 'You are asked to plan your response to the main turn cards while the flop action is still closing.',
            o: [
                'Because planning ahead protects your table image by making later decisions look confident',
                'Because planning ahead spreads the thinking out, so the visible decision time stays steady',
                'Because acting quickly increases hourly volume, which outweighs any timing information leaked',
                'Because planning ahead removes the need to look at the turn card carefully once it arrives',
            ],
            c: 1,
            e: 'Planning branches in advance means the arrival of the card triggers a prepared response rather than a fresh analysis. The visible result is steady timing regardless of how difficult the card turned out to be.',
            d: 3,
        },
        {
            q: 'What is the mental-game reason to avoid speaking or gesturing while an opponent is deciding?',
            s: 'A player facing your river bet is taking a long time, and you feel the urge to say something.',
            o: [
                'Because silence preserves a serious image that earns more folds in later hands',
                'Because it keeps your own routine clean and denies the opponent any extra information',
                'Because conversation tends to provoke defensive calls from opponents who feel challenged',
                'Because silence makes you look weak and encourages the opponent to make the call you want',
            ],
            c: 1,
            e: 'Every word and gesture is information, and a player who behaves the same way whether bluffing or value betting gives nothing away. Staying still and quiet during an opponent\'s decision is simply timing discipline applied to the rest of your body.',
            d: 2,
        },
        {
            q: 'How should multi-tabling players protect their decision quality when several tables demand action at once?',
            s: 'Four tables light up simultaneously and one of them holds a large river decision.',
            o: [
                'Act on all four tables as quickly as possible so that no table times out and no decision is lost',
                'Use the time bank on the difficult table while clearing the routine tables at your normal pace',
                'Fold the difficult hand so that attention can go to the tables where the decisions are easier',
                'Close two tables for the session because timing errors are a reliable sign that the load is too high',
            ],
            c: 1,
            e: 'The time bank exists for exactly this moment: it lets the difficult decision receive full attention while the routine ones proceed. Rushing the big pot to keep pace is the most expensive way to save a few seconds.',
            d: 3,
        },
        {
            q: 'What is the danger of "instant folding" marginal hands preflop as a matter of habit?',
            s: 'You notice you muck suited connectors on the button before the action even reaches you.',
            o: [
                'There is little danger because fast folds on marginal holdings preserve attention for larger pots',
                'It removes a decision that deserves evaluation and hands opponents a speed pattern',
                'It makes the dealer suspicious that you are looking at other players\' cards during the deal',
                'It is only a problem in tournaments, where every marginal hand must be played to build a stack',
            ],
            c: 1,
            e: 'A hand that is sometimes a raise and sometimes a fold depends on the action in front of you, and deciding before that action arrives throws the decision away. The habit also creates a visible speed difference between your folds and your raises.',
            d: 2,
        },
        {
            q: 'A player deliberately hesitates before betting the nuts to look weak. Why do coaches discourage this?',
            s: 'A student explains that he pauses and sighs before betting monsters because "it always gets paid."',
            o: [
                'Because the delay costs enough hands per hour to outweigh any extra value calls',
                'Because the performance is a pattern, and observant opponents learn it faster than it earns',
                'Because it slows the game down and other players complain to the floor about the delay',
                'Because hesitation makes the player himself doubt his hand and leads to smaller value bets',
            ],
            c: 1,
            e: 'Every deliberate performance is a repeatable behaviour, and repeatable behaviour becomes a read. The sigh before the nuts works against inattentive opponents for a while and then becomes the most reliable tell at the table.',
            d: 3,
        },
        {
            q: 'What is the best way to rebuild a steady pace after you notice it has fallen apart?',
            s: 'You realize you have been alternating between snap decisions and long tanks for the last hour.',
            o: [
                'Force yourself to act within five seconds on every decision for the rest of the session',
                'Return to the checklist on the next hand and let the routine restore the rhythm',
                'Take a fifteen-minute break and then play only premium hands until the pace feels natural again',
                'Ask a friend at the table to tap you on the shoulder whenever you act too fast or too slow',
            ],
            c: 1,
            e: 'Pace is a by-product of process, so the way back is to run the process again rather than to time yourself. The checklist gives every decision the same shape, and the same shape produces the same rhythm.',
            d: 2,
        },
        {
            q: 'Which timing behaviour is most valuable to track in your own hand histories?',
            s: 'Your tracking software records how long you took on each decision this month.',
            o: [
                'The total time spent per session, because longer sessions usually contain more mistakes',
                'Decisions where your time differed sharply from your usual, and what happened in them',
                'The fastest decision of the session, because it shows the peak of your instinctive play',
                'How your average speed compares with the other regulars, because slower players are usually the stronger ones',
            ],
            c: 1,
            e: 'Outliers in timing mark the hands where the routine broke, and those hands are where emotional or attention leaks live. Studying them shows you what pulled you off your process and what it cost.',
            d: 4,
        },
        {
            q: 'How does timing discipline help when you are considering a large bluff?',
            s: 'You have planned a river bluff and notice your heart rate rising as the card falls.',
            o: [
                'It lets you act faster than normal, which signals strength and makes the opponent fold more often',
                'It gives you a rehearsed sequence to follow, so the bluff looks like every other bet',
                'It allows you to delay the bluff until the opponent looks away, which improves its success rate',
                'It has no effect on bluffs, because bluff success depends only on the opponent\'s hand strength',
            ],
            c: 1,
            e: 'Nerves change behaviour, and behaviour that changes only when bluffing is a tell. The rehearsed routine carries you through the moment on autopilot so that the bluff has the same shape as your value bets.',
            d: 3,
        },
        {
            q: 'What is the correct interpretation when you notice you are making decisions faster at the end of a winning session?',
            s: 'You are up four buy-ins and the last orbit felt effortless and quick.',
            o: [
                'You have reached a flow state and should play as long as the fast pace continues',
                'Your process may be shortening because winning feels easy, which deserves a check',
                'Winning tends to speed decisions because confidence has already calibrated the player correctly',
                'You should slow down artificially so that opponents do not realize you are running well',
            ],
            c: 1,
            e: 'Speed that arrives with a good result often means steps are being skipped, and skipped steps are how winning sessions give money back. A quick check that the checklist is still running costs nothing.',
            d: 3,
        },
        {
            q: 'Why does a consistent tempo make it easier to notice your own tilt?',
            s: 'A coach says your baseline pace is the most useful tilt detector you own.',
            o: [
                'Because tilted players tend to slow down, so a slower tempo is enough to diagnose tilt',
                'Because a stable baseline makes any deviation obvious, and deviations usually have an emotional cause',
                'Because opponents will tell you when your pace changes, which gives you an external warning system',
                'Because timing changes mainly with hand complexity, so it is a poor tilt signal',
            ],
            c: 1,
            e: 'You cannot notice a change without a baseline. A steady tempo turns your own behaviour into a measurable signal, so the moment the rhythm shifts you have a concrete prompt to check your state.',
            d: 4,
        },
        {
            q: 'What is the professional response when you realize you misclicked or acted with the wrong chips?',
            s: 'You meant to call but pushed out a raise-sized stack of chips before you noticed.',
            o: [
                'Argue with the dealer that your intention was clear, because intention decides the action in most rooms',
                'Accept the ruling, note the lapse in attention, and return to your routine on the next hand',
                'Leave the table immediately, because a player who misclicks is too tired to keep playing',
                'Play the hand aggressively to make the accidental raise look deliberate to the other players',
            ],
            c: 1,
            e: 'The ruling is the floor\'s job; the lapse is yours to learn from. Treating the mistake as information about your attention, rather than as an injustice or a reason to improvise, protects the rest of the session.',
            d: 2,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-003: COOLER CAGE — Bad beat resilience
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-003': [
        {
            "q": "Which Conclusion Is Supported By The Result Alone?",
            "s": "You Moved All In And Lost A Large Pot. The Full Action, Ranges, And Available Alternatives Have Not Been Reviewed.",
            "o": [
                "The Result Alone Does Not Establish Decision Quality",
                "Committing The Stack Was The Correct Poker Decision",
                "A Fold Would Have Been The Correct Poker Decision",
                "The Opponent's Winning Hand Reveals A Dealing Problem"
            ],
            "c": 0,
            "e": "Review The Information Available Before The Action, Including The Price, Plausible Ranges, And Relevant Game Rules. Seeing The Winning Hand Does Not By Itself Establish Whether Your Decision Was Correct.",
            "d": 1
        },
        {
            "q": "Which Statement Describes The River Chance Before The Deal?",
            "s": "Exactly Two Of The 44 Unseen Cards Would Win For Your Opponent. Each Card Was Equally Likely, And One Of Those Two Cards Arrived.",
            "o": [
                "The Chance Was 2 In 44 Before The Card Was Dealt",
                "The Chance Was 1 In 44 Because One Card Arrived",
                "The Chance Was 2 In 42 Because 42 Cards Would Lose",
                "The Chance Was 1 In 2 Because Either Player Could Win"
            ],
            "c": 0,
            "e": "Count Both Winning Cards And Divide By All 44 Possible Cards. Seeing The Result Does Not Change That Earlier Probability. This Calculation Alone Does Not Establish The Value Of A Call.",
            "d": 2
        },
        {
            "q": "How Should The Two Results Appear In Your Chip Record?",
            "s": "You Won 80 Chips In One Pot And Lost 80 Chips In Another. Both Figures Are Net Changes After All Costs. The Loss Felt Much Larger.",
            "o": [
                "Record A Net Change Of Zero Across The Two Pots",
                "Record A Loss Reflecting The Stronger Emotional Reaction",
                "Record A Gain By Removing The Unusual Losing Runout",
                "Record A Loss By Excluding The Earlier Winning Pot"
            ],
            "c": 0,
            "e": "The Net Changes Add To Zero. You Can Record The Emotional Impact In A Separate Note Without Changing Either Chip Result.",
            "d": 1
        },
        {
            "q": "What Is A Useful Next Step In Your Session Review?",
            "s": "Your Session Lost Chips, And Your Tracker's All-In Equity Adjusted Result Is Higher Than Your Actual Result. Several Decisions Still Need Review.",
            "o": [
                "Review Decisions And Separate Mistakes From Runout Results",
                "Extend The Session Until The Actual Results Line Catches Up",
                "Classify The Whole Session As Bad Play From The Chips Lost",
                "Treat The Adjusted Line As Proof Each Decision Was Sound"
            ],
            "c": 0,
            "e": "An All-In Equity Adjustment Describes Eligible Recorded Runouts. It Does Not Certify Every Earlier Decision Or Compare Every Available Action. Review Those Decisions Separately And Keep Unresolved Questions In Your Notes.",
            "d": 2
        },
        {
            "q": "How Can You Check Whether Your Impression Matches The Evidence?",
            "s": "Your Three Most Memorable River Cards Were Losses. You Feel That Nearly Every Lead Disappears, But You Have Not Checked The Full Record.",
            "o": [
                "Compare The Complete Records With The Relevant Probabilities",
                "Use The Three Memorable Losses As The Full Statistical Sample",
                "Assume Your Hands Held More Often Without Checking The Records",
                "Change Bet Sizes Until The Recent Losses Feel Less Important"
            ],
            "c": 0,
            "e": "Selected Memories Do Not Establish The Observed Frequency. Check The Complete Sample And The Probabilities Relevant To Those Hands. A Small Sample May Leave Substantial Uncertainty; Do Not Invent What The Records Will Show.",
            "d": 2
        },
        {
            "q": "Which Observation Can You Verify From This Recording?",
            "s": "A Video Shows A Player Lose A Large Pot, Remain Silent For A Minute, Then Ask To Sit Out. The Player Has Not Explained Why.",
            "o": [
                "The Player Requested A Break After The Loss",
                "The Player Had Regained Focus Before The Break",
                "The Player Was Hiding Anger During The Pause",
                "The Player Had Decided The Hand Was Misplayed"
            ],
            "c": 0,
            "e": "You Can Confirm The Request From The Recording. Silence And A Break Do Not Tell You What The Player Felt Or Thought About The Hand.",
            "d": 1
        },
        {
            "q": "What Is The Probability Of Losing All Five Trials?",
            "s": "This Is A Probability Exercise With Five Independent Trials. Each Trial Has Exactly A 30% Chance Of Losing And No Ties.",
            "o": [
                "0.243%",
                "1.500%",
                "15.000%",
                "30.000%"
            ],
            "c": 0,
            "e": "Under The Stated Independence Assumption, Multiply 0.30 Five Times: 0.30^5 = 0.00243, Or 0.243%. The Sequence Is Possible. This Calculation Does Not Promise That Any Particular Player Will Experience It Or Receive Compensating Wins.",
            "d": 2
        },
        {
            "q": "Which Adjustment Fits The Pattern You Have Observed?",
            "s": "You Have Retold The Same Losing Hand Several Times And Notice That You Become Angrier After Each Retelling.",
            "o": [
                "Pause The Retelling And Try A Brief Factual Debrief",
                "Repeat The Story Until More People Agree With Your Reaction",
                "Keep Retelling It Because Repetition Must Reduce The Anger",
                "Conclude That Discussing Any Losing Hand Is Harmful To Players"
            ],
            "c": 0,
            "e": "The Scenario Gives A Specific Observation: This Repeated Retelling Is Increasing Your Anger. Change That Approach, Record The Facts, And Identify Any Decision Still To Review. Constructive Discussion Can Still Be Useful; No Universal Claim About Sharing Is Needed.",
            "d": 2
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            "q": "Which Detail Explains The Label In This Review?",
            "s": "Your Study Group Uses Cooler To Describe A Collision Of Two Very Strong Hands. A Full House Lost To Four Of A Kind In A Small Pot.",
            "o": [
                "Both Players Showed Very Strong Hands",
                "The Pot Was Small Relative To The Stacks",
                "The Losing Player Acted First On The River",
                "The Winner Made A Poor Call On The Turn"
            ],
            "c": 0,
            "e": "The Two Hands Fit The Definition Your Group Uses. Neither Pot Size Nor Action Order Defines The Term Here. The Showdown Does Not Establish That Either Player Made A Mistake.",
            "d": 1
        },
        {
            "q": "Which Change Would Keep The Result Hidden During Review?",
            "s": "You Want To Study A Turn Decision Without Seeing The River Or The Opponent's Cards. Your Replay Shows Both At The Start.",
            "o": [
                "Hide The Opponent's Cards And Stop Before The River",
                "Hide The Final Pot And Keep Both Hands Visible",
                "Hide The Opponent's Cards And Show The Full Board",
                "Hide The River And Leave Both Hands Face Up"
            ],
            "c": 0,
            "e": "The First Pass Should Include Only The Information Available At The Turn Decision. Hiding The River And The Opponent's Cards Removes Both Specified Clues. You Can Reveal Them Later.",
            "d": 2
        },
        {
            "q": "How Often Would Both Trials Be Losses In This Model?",
            "s": "A Practice Exercise Uses Two Independent Trials. Each Has A 50% Chance Of Losing. After Losing Both, A Player Calls The Sequence Impossible.",
            "o": [
                "One In Four Pairs Of Trials On Average",
                "One In Two Pairs Of Trials On Average",
                "Three In Four Pairs Of Trials On Average",
                "One In Eight Pairs Of Trials On Average"
            ],
            "c": 0,
            "e": "Multiply 0.5 By 0.5 Because The Trials Are Independent. The Probability Is 0.25. This Is A Long-Run Proportion And Does Not Predict A Particular Pair Of Results.",
            "d": 2
        },
        {
            "q": "Which Choice Follows Your Stated Stop Rule?",
            "s": "Before Playing, You Decided To End The Session If You Could No Longer Follow The Action. You Have Now Missed Several Actions And Recognize That The Condition Is Met.",
            "o": [
                "End The Session And Save The Review For Later",
                "Play Another Orbit To Test The Rule After The Loss",
                "Raise The Session Limit Because The Game Still Looks Soft",
                "Keep Playing Until You Recover The Last Lost Pot"
            ],
            "c": 0,
            "e": "Your Own Rule Specifies Ending The Session When This Condition Occurs, And The Scenario Says It Has Occurred. Following That Plan Does Not Depend On Whether The Recent Losses Were Coolers. This Is An Application Of The Stated Rule, Not A Universal Session-Length Formula.",
            "d": 1
        },
        {
            "q": "Which Basis Supports Your Next Playing Decision?",
            "s": "A Large Pot Has Settled. You Feel That You Need To Recover The Exact Amount From The Same Opponent Before Leaving.",
            "o": [
                "Current Decision Quality And Your Pre-Session Limits",
                "The Amount That The Same Opponent Now Owes You Back",
                "The Number Of Hands Needed To Erase This Specific Loss",
                "The Belief That A Large Loss Makes A Recovery Win Due"
            ],
            "c": 0,
            "e": "The Loss Still Matters To Your Bankroll And Limits. It Creates No Debt Owed By The Opponent And No Obligation To Recover It In This Session. Decide Whether To Play From Your Current Readiness And Plan, Without Assuming Future Compensation.",
            "d": 1
        },
        {
            "q": "What Can This Runout Tell You About The Opponent's Decision?",
            "s": "An Opponent Won A Pot After Being An Underdog When The Cards Were Revealed. You Have Not Reconstructed The Betting Or The Choices Available At Their Decision.",
            "o": [
                "Their Decision Quality Is Not Established By The Runout",
                "Their Win Establishes That Their Earlier Choice Was Correct",
                "Being An Underdog Establishes That Their Call Was A Mistake",
                "Your Loss Establishes That Their Strategy Should Be Copied"
            ],
            "c": 0,
            "e": "Being An Underdog Against A Revealed Hand Is Different From Having A Bad Decision. Review The Price, Plausible Range, And Available Alternatives Before Judging The Action. The Outcome Alone Does Not Supply Those Missing Facts.",
            "d": 2
        },
        {
            "q": "Which Response Fits Your Stated Goal?",
            "s": "Friends Ask About A Difficult Session. You Want Constructive Perspective Without Turning The Conversation Into A Repeated Argument About Luck.",
            "o": [
                "Give A Brief Factual Account And Invite Constructive Feedback",
                "Repeat Each Detail Until Everyone Agrees That You Were Unlucky",
                "Ask For Responses Only From Friends Who Confirm Your First View",
                "Present The Lost Pot As Proof That Your Whole Strategy Failed"
            ],
            "c": 0,
            "e": "A Factual Account And A Clear Request For Feedback Match The Goal In This Scenario. Discussion Can Be Supportive Or Useful For Review. There Is No Need To Claim That Every Retelling Harms You Or That Every Loss Reveals A Strategic Error.",
            "d": 1
        },
        {
            "q": "Which Statistical Conclusion Is Supported By This Information?",
            "s": "Your Actual Results Are Twelve Buy-Ins Below The Tracker's All-In Equity Adjusted Results. The Number Of Hands, Pot Sizes, And Equity Distribution Have Not Been Provided.",
            "o": [
                "The Gap Alone Does Not Establish How Unusual The Run Was",
                "A Twelve-Buy-In Gap Establishes That The Software Is Faulty",
                "This Gap Establishes That The Quarter Was Statistically Ordinary",
                "The Size Of The Gap Predicts A Similar Recovery Next Quarter"
            ],
            "c": 0,
            "e": "Assessing How Unusual The Gap Is Requires The Relevant Sample And A Specified Statistical Model. The Adjusted Line Also Does Not Certify Your Decisions Or Predict When A Gap Will Close. Preserve The Missing-Data Uncertainty.",
            "d": 2
        },
        {
            "q": "What Is Needed For A Meaningful Review Of The River Decision?",
            "s": "You Called A Large River Bet With A Strong Made Hand And Lost. A Friend Says That A Fold Was Obvious After Seeing The Winner's Cards. No Full Hand Record Has Been Reviewed.",
            "o": [
                "Pot, Price, Plausible Ranges, And The Relevant Game Rules",
                "The Revealed Winning Hand And The Amount Lost In The Pot",
                "The Strength Of Your Hand Name Without The Betting Context",
                "The Number Of Friends Who Agree With The Suggested Fold"
            ],
            "c": 0,
            "e": "A Strong Hand Is Not An Automatic Call, And Losing Is Not Proof Of A Bad Call. Reconstruct The Information Available At The Decision And Compare The Available Actions Under The Relevant Game Model. This Question Does Not Certify A Call Or A Fold.",
            "d": 2
        },
        {
            "q": "Which Step Restores The Missing Information?",
            "s": "After A Large Loss You Miss The Opening Action In A New Hand. It Is Your Turn And The Rules Allow You To Ask The Dealer To Confirm The Current Bet.",
            "o": [
                "Ask The Dealer To Confirm The Bet Before Acting",
                "Estimate The Bet From The Previous Pot Size",
                "Use The Amount That Player Usually Opens To",
                "Assume The Visible Chips Are The Full Bet"
            ],
            "c": 0,
            "e": "The Dealer Can Confirm The Current Bet Under The Stated Rules. Past Hands And Visible Chips Alone May Give An Incomplete Picture. This Question Does Not Recommend A Betting Action.",
            "d": 1
        },
        {
            "q": "How Should You Allocate Review Time Between These Hands?",
            "s": "Two Similar-Looking Losing Hands Had Different Bet Sizes And Effective Stacks. You Have Limited Study Time And Several Unresolved Decisions.",
            "o": [
                "Use The Same Standards, Then Prioritize Uncertainty And Learning Value",
                "Give Both Hands Equal Minutes Because Their Boards Looked Similar",
                "Study The Larger Loss First Solely Because More Chips Were Lost",
                "Skip The Smaller Pot Because Its Decision Cannot Affect Future Play"
            ],
            "c": 0,
            "e": "Apply The Same Decision-Quality Criteria, While Accounting For Each Hand's Actual Sizes And Stacks. Similar Boards Do Not Make The Decisions Identical. Review Time Can Differ According To What Is Uncertain And What You Expect To Learn.",
            "d": 2
        },
        {
            "q": "What Is A Modest, Supportable Purpose Of This Pause?",
            "s": "After Losing A Pot, You Choose To Sit Out Briefly Before Deciding Whether To Continue Playing.",
            "o": [
                "Notice Your State And Reassess Whether You Are Ready To Play",
                "Reset Your Stress Response In Ten Seconds So Focus Is Restored",
                "Change The Next Deal's Odds By Interrupting The Current Rhythm",
                "Show That The Loss Did Not Affect You By Returning Immediately"
            ],
            "c": 0,
            "e": "A Pause Gives You Time For A Readiness Check. It Does Not Promise A Physiological Reset Or A Fixed Recovery Time, And It Does Not Change The Cards. Use Your Observations And Existing Limits To Decide What Comes Next.",
            "d": 1
        },
        {
            "q": "Which Conclusion Follows From This Trial?",
            "s": "In A Stated Probability Model, An Outcome Has A 20% Chance Of Occurring In Each Independent Trial. It Occurs On The Trial You Observe.",
            "o": [
                "A Lower-Probability Outcome Occurred In This Trial",
                "This Result Raises The Chance Of The Opposite Outcome On The Next Trial",
                "The Model Is Disproved Because The Underdog Outcome Occurred",
                "This Result Establishes That Choosing The Underdog Has Higher Value"
            ],
            "c": 0,
            "e": "An Outcome With A 20% Probability Can Occur. One Such Observation Does Not By Itself Disprove The Stated Model. Under The Independence Assumption, It Does Not Change The Next Trial's Probability Or Create A Balancing Result That Is Due.",
            "d": 1
        },
        {
            "q": "Which Standard Best Assesses The Decision?",
            "s": "A Student Judges Each All-In By Whether Their Revealed Hand Was Ahead. The Coach Wants To Review The Choice Using The Information Available Before The Cards Were Revealed.",
            "o": [
                "Compare Available Actions Using Information Known At The Time",
                "Prefer The Action That Beat The Opponent's Revealed Hand",
                "Classify Being Ahead At The All-In As Proof Of The Best Action",
                "Prefer The Line That Produced The Largest Observed Winning Pot"
            ],
            "c": 0,
            "e": "Actual-Hand Equity Is Not The Same As The Value Of A Decision Against A Range. Review The Price, Ranges, Alternatives, And Relevant Utility Model. Being Ahead Or Winning This Particular Pot Does Not By Itself Establish The Best Action.",
            "d": 2
        },
        {
            "q": "Which Sample Can Measure How Often You Faced A Higher Set?",
            "s": "You Want The Fraction Of Your 40 Recorded Flop Sets That Faced A Higher Set On The Flop. Both Hands Are Known In Every Record.",
            "o": [
                "Use All 40 Records And Count Higher Sets On The Flop",
                "Use The Lost Pots And Count Higher Sets At Showdown",
                "Use The Raised Pots And Count Higher Sets On The Flop",
                "Use All 40 Records And Count Every Loss By The River"
            ],
            "c": 0,
            "e": "Use All 40 Flop Sets As The Denominator. Count Only Opponents Who Already Held A Higher Set On That Flop, Counting Each Hand Once. Later Runouts And Other Losses Answer A Different Question.",
            "d": 3
        },
        {
            "q": "What Is A Useful Next Step?",
            "s": "You Say 'That Is Poker' After A Loss, But Notice That You Are Still Angry And Distracted.",
            "o": [
                "Acknowledge Your State And Reassess Readiness To Continue",
                "Treat Saying The Phrase As Proof That The Feeling Is Resolved",
                "Assume The Anger Means That The Previous Decision Was Wrong",
                "Keep Playing To Prove That Experienced Players Are Unaffected"
            ],
            "c": 0,
            "e": "The Phrase Does Not Establish Your Readiness. Use The State You Actually Observe And Your Existing Session Plan. Neither The Words Nor A Facial Expression Proves A Particular Psychological Mechanism Or Predicts A Later Outburst.",
            "d": 1
        },
        {
            "q": "Which Plan Includes Both A Trigger And A Specific Response?",
            "s": "You Want To Prepare For The Moment After A Large Tournament Loss. Your Coach Asks You To Name A Situation You Can Recognize And An Action You Can Take.",
            "o": [
                "If I Miss The Action, I Will Ask For Clarification",
                "After A Large Loss, I Hope To Feel More Confident",
                "During This Event, I Want To Stay In Control",
                "I Will Try To Have Fewer Difficult Hands Today"
            ],
            "c": 0,
            "e": "Missing The Action Is An Observable Cue And Asking For Clarification Is A Concrete Response. The Other Choices Express Hopes Without Specifying What To Do When A Problem Occurs.",
            "d": 2
        },
        {
            "q": "Which Statement Separates Acceptance From Giving Up On Review?",
            "s": "A Player Wants To Accept A Finished Result And Still Learn From A Difficult Hand At Tomorrow's Study Session.",
            "o": [
                "The Result Stands And I Can Still Examine My Choices",
                "The Result Stands So There Is No Reason To Study It",
                "I Need To Win The Chips Back Before I Can Review It",
                "I Will Accept The Loss If My Coach Agrees I Played Well"
            ],
            "c": 0,
            "e": "The Settled Result And The Quality Of The Decision Are Separate Questions. Reviewing Your Choices Does Not Require Recovering Chips Or Securing A Favorable Verdict.",
            "d": 1
        },
        {
            "q": "Which Choice Follows The Plan You Made Before Playing?",
            "s": "Your Written Session Plan Says To Stop After Losing Three Buy-Ins, Regardless Of Whether You Think The Decisions Were Good. You Have Reached That Limit.",
            "o": [
                "End The Session As The Written Three-Buy-In Rule Specifies",
                "Add Another Buy-In Because The Recent Decisions Seemed Sound",
                "Double The Limit Because A Recovery Result Is Now More Likely",
                "Ignore The Limit If The Same Opponent Offers Another Big Pot"
            ],
            "c": 0,
            "e": "The Scenario Supplies An Explicit Rule And Says Its Condition Has Been Met. Following It Honors That Prior Commitment. This Does Not Claim That Three Buy-Ins Is A Universal Limit Or That Such A Rule Determines The Best Strategy In A Hand.",
            "d": 1
        },
        {
            "q": "Which Note Best Preserves Useful Review Information?",
            "s": "You Are Recording A Large Lost Pot. You Know The Action And Your Reaction, But Have Not Yet Established Whether The Key Decision Was Correct.",
            "o": [
                "Record The Facts, Your Reaction, And The Decision Still To Review",
                "Mark The Decision Correct Because You Remember Having A Strong Hand",
                "Omit The Hand Because A Large Loss Contains No Useful Study Data",
                "List The Unlikely Runout As Proof That Your Strategy Was Sound"
            ],
            "c": 0,
            "e": "Keep Observed Facts Separate From Conclusions That Still Need Evidence. Preserve The Hand Details For Later Analysis And Note Your Response. Appropriate Odds Or Range Calculations Can Be Useful During That Review; The Note Should Not Prejudge Its Result.",
            "d": 1
        },
        {
            "q": "What Does Feeling Disappointed Establish About The Decision?",
            "s": "A Player Understands That Losing Outcomes Are Possible And Still Feels Disappointed After A Large Loss. The Hand Has Not Been Reviewed.",
            "o": [
                "The Feeling Alone Does Not Establish A Strategic Mistake",
                "The Feeling Establishes That The Player Does Not Understand Odds",
                "The Feeling Establishes That The Stakes Exceeded The Player's Means",
                "The Feeling Establishes That Continuing Is The Right Response"
            ],
            "c": 0,
            "e": "An Emotional Reaction Is Not Evidence Of The Best Poker Action. The Hand Requires Its Own Review, And The Next Playing Decision Requires A Check Of Readiness And Limits. No Single Cause Of The Disappointment Is Established Here.",
            "d": 1
        },
        {
            "q": "What Is The Best Next Step In This Stated Situation?",
            "s": "After A Tournament Elimination, You Feel Distracted And Want To Register Immediately For Another Event Mainly To Recover The Loss. You Have Not Checked Your Remaining Budget Or Session Plan.",
            "o": [
                "Pause Before Another Buy-In And Reassess Your Plan And Limits",
                "Register Immediately So That The New Event Can Erase The Loss",
                "Choose A Larger Buy-In To Reduce The Number Of Wins Needed",
                "Keep Registering While The Elimination Still Feels Unfinished"
            ],
            "c": 0,
            "e": "Pause Before Making A New Spending Decision Driven By Recovery Of A Past Loss. Check Your Budget, Readiness, And Existing Plan. There Is No Fixed Recovery Time In This Scenario And No Promise That The Next Event Will Restore The Lost Chips.",
            "d": 1
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-004: PRESSURE CHAMBER — High stakes decisions
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-004': [
        {
            q: 'You take a shot at a bigger game and notice every pot feels enormous. What is the root cause and the correct fix?',
            s: 'You moved from 1/2 to 5/10 with a proper shot-taking bankroll, but your hands shake when you bet.',
            o: [
                'The larger game is strategically tougher; tighten your ranges until the field feels familiar',
                'Cash-value thinking; refocus on big blinds and decision quality',
                'Play only premium hands so the money rarely goes in',
                'Drink something calming before sessions',
            ],
            c: 1,
            e: 'Pressure at new stakes usually comes from translating chips into rent money mid-hand, which hijacks attention from strategy. Since bankroll management already answered the money question before you sat down, in-game thinking should stay in big blinds and ranges.',
            d: 2,
            m: { tiltLevel: 'Medium', emotionalState: 'Nervous', triggerType: 'Moving Up Stakes' },
        },
        {
            q: 'What does the Yerkes-Dodson principle imply about arousal and performance in big pots?',
            s: 'A coach explains why some nerves before a final table are not a problem.',
            o: [
                'Performance is best at zero arousal, so you should aim to feel nothing',
                'Moderate arousal improves performance while extreme arousal degrades it',
                'More arousal is usually better; fear means you care',
                'Arousal has no measurable effect on decisions',
            ],
            c: 1,
            e: 'The arousal-performance curve is an inverted U: too flat and you are careless, too spiked and fine judgment collapses. Elite performers do not delete nerves; they manage intensity with breathing and routine to stay in the effective band.',
            d: 3,
        },
        {
            q: 'Deep in a tournament, the money jumps are life-changing and you notice yourself avoiding every confrontation. What bias is operating?',
            s: 'You fold several profitable spots at a final table because "I cannot bust here."',
            o: [
                'Gambler\'s fallacy',
                'Payout-amplified loss aversion',
                'Sunk cost fallacy',
                'Anchoring on your starting stack',
            ],
            c: 1,
            e: 'ICM legitimately tightens some ranges, but fear-driven folding goes far beyond the math and hands aggressive opponents your equity for free. The discipline is to compute what ICM actually demands and then execute it, rather than letting the fear of busting set your ranges.',
            d: 4,
            m: { tiltLevel: 'Medium', emotionalState: 'Fearful', triggerType: 'Payout Pressure' },
        },
        {
            q: 'What is the best pre-session preparation for a match you know will be emotionally intense?',
            s: 'Tomorrow you play the biggest buy-in event of your year.',
            o: [
                'Avoid thinking about it so you arrive fresh',
                'Visualize pressure spots and rehearse composed responses',
                'Study new advanced lines all night so you have fresh weapons',
                'Plan to caffeinate heavily right before the first hand',
            ],
            c: 1,
            e: 'Mental rehearsal pre-exposes your nervous system to the stressors, so when they arrive live they are familiar rather than novel threats. Rehearsing the response, not just the scenario, is what makes the composed version of you available under fire.',
            d: 3,
        },
        {
            q: 'Mid-hand in the largest pot of your life, your mind goes blank. What is the correct emergency protocol?',
            s: 'You face a river check-raise for your tournament life and cannot form a thought.',
            o: [
                'Act immediately since thinking is not working anyway',
                'Reset physically, then reconstruct the action street by street',
                'Look at the opponent and decide purely from his face',
                'Fold because blanking suggests your subconscious detected strength you cannot articulate',
            ],
            c: 1,
            e: 'Acute stress can momentarily block working memory; the fastest route back is calming physiology first, because reasoning cannot restart while the alarm is loud. Rebuilding the action sequence step-by-step then reloads the context that panic wiped out.',
            d: 4,
            m: { tiltLevel: 'High', emotionalState: 'Frozen', triggerType: 'Huge Pot' },
        },
        {
            q: 'Why does having a clearly defined bankroll and shot-taking plan directly improve decision quality in big games?',
            s: 'Two players sit in the same 10/20 game: one with 10 buy-ins earmarked from a 150 buy-in roll and a stop-loss, one with his last 3 buy-ins.',
            o: [
                'It does not; skill is independent of funding',
                'A survivable worst case frees attention for strategy',
                'A larger roll mechanically increases the value of each correct decision',
                'The plan matters after a loss, not while choosing a line inside a pot',
            ],
            c: 1,
            e: 'Scared money plays scared because part of the brain is genuinely defending survival, and that fear taxes every close decision. A pre-approved downside converts the game back into a pure decision exercise, which is the only mode where your full skill is available.',
            d: 2,
        },
        {
            q: 'You just won the biggest pot of the session and your heart is still pounding two hands later. What is the professional move?',
            s: 'A 400BB pot shipped your way and you can feel adrenaline pushing you to "keep the rush going."',
            o: [
                'Ride the momentum with looser calls while you are running hot',
                'Treat post-win adrenaline exactly like tilt',
                'Cash out immediately; big wins must be protected at all costs',
                'Show the table your hand history to build a fearsome image',
            ],
            c: 1,
            e: 'Excitement and tilt are both high-arousal states that degrade judgment; euphoria just feels better while it costs you. Momentum is not a real force in card distribution, so the winning move is returning to baseline before adrenaline writes your next range.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Euphoric', triggerType: 'Big Win' },
        },
        {
            q: 'Which reframe best converts final-table pressure into usable focus?',
            s: 'You feel crushing weight at your first major final table.',
            o: [
                '"Everything rides on the next few hours"',
                'Pressure marks an earned chance; focus on this decision',
                '"If I lose this, the whole year was wasted"',
                '"Everyone watching expects me to fail"',
            ],
            c: 1,
            e: 'Framing pressure as evidence of earned opportunity converts threat arousal into challenge arousal, which supports rather than suppresses performance. Narrowing scope to the next decision keeps attention on what you control instead of the imagined verdict of the outcome.',
            d: 3,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the most common physical sign that pressure has started to affect your decisions?',
            s: 'You are three-handed at a final table and want to catch the moment pressure begins to matter.',
            o: [
                'Your vision narrows to the pot and your breathing becomes shallow and fast',
                'You start to feel unusually calm and detached, which most players mistake for confidence',
                'You become extremely talkative with the other players and the dealer',
                'You notice you are counting your chips more often than you normally would',
            ],
            c: 0,
            e: 'The stress response shows up first in the body: narrowed attention and shallow breathing arrive before any decision changes. Recognizing those two signs gives you a reliable early cue to slow down and reset.',
            d: 1,
        },
        {
            q: 'Why does a big pot feel harder to play than the same decision for a small pot?',
            s: 'A river call you would make instantly for 20 big blinds feels impossible for 200.',
            o: [
                'Because the odds genuinely change when the pot is larger, so the decision is objectively different',
                'Because the emotional weight of the money distorts a decision that is mathematically the same',
                'Because opponents play more honestly in big pots, which makes the call less profitable than in small pots',
                'Because large pots take longer to count, which gives the mind more time to invent reasons to fold',
            ],
            c: 1,
            e: 'Pot odds do not care how much the money means to you, but your nervous system does. Training yourself to see the decision in ratios rather than in rent money is how the same call becomes available at every size.',
            d: 2,
        },
        {
            q: 'What is the value of rehearsing high-pressure spots away from the table?',
            s: 'A coach has you visualize shoving a final-table bubble every morning for a week.',
            o: [
                'It lets you memorize an emotional script that can replace live analysis under pressure',
                'It gives the mind a familiar template, so the real moment feels less novel and less threatening',
                'Treat rehearsal as technical study only, because emotional responses require real stakes',
                'It teaches you the exact ranges to shove, which is the main thing that matters in the real moment',
            ],
            c: 1,
            e: 'Novelty is a large part of what makes pressure overwhelming. Rehearsal cannot remove the stakes, but it removes the surprise, and a mind that has been there before has more room to run its process.',
            d: 2,
        },
        {
            q: 'How should you handle the urge to "play safe" when a big decision arrives in a huge pot?',
            s: 'Deep in a major event you face a decision where the aggressive line is clearly best but the passive line feels safer.',
            o: [
                'Take the safe line, because protecting your stack usually matters more than a marginal amount of extra value',
                'Recognize that the feeling of safety is about your nerves, not about the equity, and take the best line',
                'Take the safe line this time and promise yourself the aggressive line in the next similar spot',
                'Split the difference with a medium-sized bet, which captures some of both lines\' advantages',
            ],
            c: 1,
            e: 'Safety is a feeling and equity is a fact, and under pressure the feeling disguises itself as prudence. Naming the feeling for what it is lets you act on the analysis you would trust in a calm moment.',
            d: 3,
        },
        {
            q: 'What is the role of a breathing pattern in a high-stakes decision?',
            s: 'A mental-game coach recommends a slow exhale before acting in any pot above a threshold you set.',
            o: [
                'It slows the game so much that opponents become uncomfortable and make mistakes',
                'It lowers arousal enough for reasoning to stay in charge',
                'It signals confidence to opponents, which makes bluffs more likely to succeed',
                'It has only placebo value, since breathing cannot change how a decision is made',
            ],
            c: 1,
            e: 'A slow exhale is one of the few levers that directly reduces arousal in seconds. Lower arousal keeps deliberate reasoning available, which is the whole difference between a pressured decision and a calm one.',
            d: 1,
        },
        {
            q: 'You have made a large mistake in a huge pot at a final table. What matters most in the next ten minutes?',
            s: 'You just folded the best hand for a life-changing amount and the replay is running on a loop in your head.',
            o: [
                'Working out exactly how much equity you gave up so that the size of the mistake is clear',
                'Closing the replay and giving the next hands your full attention',
                'Telling the table you know you misplayed the hand so that nobody thinks you are a weak player',
                'Playing the next few hands aggressively to recover the chips you gave away',
            ],
            c: 1,
            e: 'A mistake in a big spot is dangerous mainly because of the mistakes it produces afterwards. The hand is over; the tournament is not, and the value of the next ten minutes depends entirely on where your attention goes.',
            d: 3,
        },
        {
            q: 'What distinguishes productive pre-game nerves from harmful anxiety?',
            s: 'Before a big event you feel a buzz of energy and are not sure whether it is good or bad.',
            o: [
                'Productive nerves feel energizing, while harmful anxiety feels physically uncomfortable',
                'Productive nerves sharpen focus on the task; anxiety fixates on outcomes',
                'Productive nerves are felt only by experienced players, while anxiety is felt only by beginners',
                'There is no difference, because all pre-game arousal harms performance and must be suppressed',
            ],
            c: 1,
            e: 'Arousal directed at the task is fuel; arousal directed at what might happen is a drain. The same buzz can be either, and the question that decides it is whether your attention is on the next decision or on the prize.',
            d: 3,
        },
        {
            q: 'How does a clear shot-taking plan reduce pressure when you sit in a bigger game?',
            s: 'You have taken a shot two stakes above your normal game with a strict plan for when to leave.',
            o: [
                'It allows lower-variance lines near the stop point, so the remaining risk can be controlled in-hand',
                'It defines the worst case in advance, so the money at risk in each pot is already accepted',
                'It makes opponents respect you more, because they can tell you have a professional plan',
                'It has no effect on pressure, because pressure depends only on the size of the pots',
            ],
            c: 1,
            e: 'Uncertainty about how bad it could get is a large part of pressure. A pre-defined stop turns the unknown into a known and accepted number, which frees attention for the decisions inside that boundary.',
            d: 2,
        },
        {
            q: 'What is the correct response when your hands start shaking as you push a large bet across the line?',
            s: 'You are executing a big planned bluff and notice a visible tremor in your hands.',
            o: [
                'Pull the bet back and check instead, because a physical reaction means the bluff is a mistake',
                'Complete the action as planned and treat the tremor as a normal reaction to a big moment',
                'Apologize to the table for the delay and explain that you are cold',
                'Push the chips in faster so that the tremor is harder for opponents to see',
            ],
            c: 1,
            e: 'The body reacts to stakes whether the decision is right or wrong, so a tremor carries no information about the quality of the play. The decision was made calmly; the execution simply has to follow it.',
            d: 2,
        },
        {
            q: 'Why do pressure situations reward players who have simplified their strategy in advance?',
            s: 'Two players of equal skill reach a final table, but one has a written plan for the common spots.',
            o: [
                'Because a simplified strategy is usually more profitable than a detailed one at any stage',
                'Because working memory shrinks under stress and a plan needs less of it',
                'Because opponents can read a complex strategy more easily than a simple one',
                'Because a written plan is required by the rules of most major tournaments',
            ],
            c: 1,
            e: 'Stress reduces the number of things you can hold in mind at once. A plan made in a calm state does the heavy thinking ahead of time, so the pressured moment only has to recognize the spot and execute.',
            d: 3,
        },
        {
            q: 'A player says his heart is pounding before a big decision and asks whether he should wait until it calms. What is the best advice?',
            s: 'The pot is huge and he has a full time bank available.',
            o: [
                'Wait as long as the rules allow, because no good decision can be made while the heart is pounding',
                'Take a few slow breaths, then run the process; the pounding need not disappear first',
                'Act immediately, because the pounding will only get worse the longer he waits',
                'Fold, because a pounding heart is the body telling him that the decision is too big for his bankroll',
            ],
            c: 1,
            e: 'Waiting for the heart to fully calm is waiting for something that may not happen in the time available. A few breaths lower arousal enough to think, and the process itself is what produces a good decision, not a perfectly quiet body.',
            d: 3,
        },
        {
            q: 'What is the best use of the break before a final table?',
            s: 'You have thirty minutes before play resumes with a large amount of money on the line.',
            o: [
                'Studying push and fold charts for every stack size so that no spot can surprise you',
                'Eating, moving, and briefly rehearsing your process for the spots you expect most',
                'Watching the opponents in the lobby to gather reads on how nervous each of them looks',
                'Calculating the exact prize money at each finishing position so the stakes are clear',
            ],
            c: 1,
            e: 'The body needs fuel and movement, and the mind needs a brief rehearsal, not a cram session. Calculating prize money aims attention at outcomes, which is the wrong direction for the next three hours.',
            d: 2,
        },
        {
            q: 'How should you interpret feeling strangely calm in the biggest pot of your life?',
            s: 'You expected to feel nervous but instead feel almost nothing as you face a huge decision.',
            o: [
                'As proof that you are a natural high-stakes player who does not need mental-game work',
                'As possible dissociation, which deserves a quick check that your process is actually running',
                'As a sign that the decision does not matter, because your body would react if it did',
                'As a reason to take a bigger risk than usual, because calm players play their best when they gamble',
            ],
            c: 1,
            e: 'Numbness under extreme pressure is a known stress response, and it can feel like calm while the process has quietly switched off. A brief check that you are actually thinking through the spot separates real composure from shutdown.',
            d: 4,
        },
        {
            q: 'What is the danger of counting the prize money during a big decision?',
            s: 'Facing a call for your tournament life, you catch yourself calculating what second place pays.',
            o: [
                'There is no danger, because knowing the payouts is essential to any correct decision late in a tournament',
                'It pulls attention from the hand to the consequences, which is where pressure does its damage',
                'It slows the decision so much that the clock will be called, which forces a rushed action',
                'It pushes players toward larger bets because money-focused thinking favors forceful action',
            ],
            c: 1,
            e: 'Payout structure belongs in your preparation, not in the middle of a hand. In the moment, thinking about what the money means replaces analysis with fear, and the decision is made by the consequence rather than by the cards.',
            d: 3,
        },
        {
            q: 'Why can a run of easy decisions at a final table be a hidden danger?',
            s: 'You have folded comfortably for forty minutes and suddenly face a complicated three-way pot.',
            o: [
                'Because long periods of folding lower your chip count, which makes every later decision worse',
                'Because the mind relaxes during the easy stretch and the hard spot arrives without warning',
                'Because opponents notice a folding player and will bluff him relentlessly when a big pot arrives',
                'Because the easy decisions were probably mistakes, since good final-table play involves many raises',
            ],
            c: 1,
            e: 'Pressure is easier to handle when you are already engaged. A long quiet stretch lets attention drift, and the sudden big spot has to be met from a standing start, which is why a between-hand routine matters even when nothing is happening.',
            d: 3,
        },
        {
            q: 'What does it mean to "trust your preparation" in a high-pressure decision?',
            s: 'You have studied a spot many times and now face it for a huge amount with a strong urge to second-guess.',
            o: [
                'Acting on the studied answer without any thought, because thinking under pressure only introduces errors',
                'Running your normal process and acting on it despite the urge to reopen the question',
                'Treating the studied line as background only because live details outweigh it',
                'Asking for extra time so that the study can be repeated from scratch at the table',
            ],
            c: 1,
            e: 'Preparation earns its value when the moment is too loud to think from scratch. The process still runs, but when it confirms what was studied, the urge to reopen the question is nerves, not new information.',
            d: 3,
        },
        {
            q: 'How should you treat opponents\' visible nervousness at a high-stakes table?',
            s: 'Two players at your final table are clearly shaking and speaking in short sentences.',
            o: [
                'As proof they are weak players who should be bluffed at every opportunity',
                'As one input among many, remembering that nervous players can still act correctly',
                'Wait for the reaction to predict the same hand class twice, then treat it as a stable tell',
                'As a modest strength signal because players often relax once a strong hand reaches showdown',
            ],
            c: 1,
            e: 'Nerves tell you a player is under pressure, not what he holds or what he will do. Some nervous players freeze into passivity and others follow their plan perfectly, so the reaction is context, never a conclusion.',
            d: 4,
        },
        {
            q: 'What is the most important characteristic of an emergency routine for when your mind blanks mid-hand?',
            s: 'Your coach asks you to design a three-step routine for the moment you cannot think in a big pot.',
            o: [
                'It should be long and thorough, so that it can replace the analysis you are unable to perform',
                'It should be short and physical enough to run even when reasoning is unavailable',
                'It should involve talking to the dealer, because an external voice restarts the thinking process',
                'It should end with a fold, because folding is usually the safest action when the mind goes blank',
            ],
            c: 1,
            e: 'When reasoning is offline, only simple automatic actions are available. A short physical routine, such as a breath, a posture reset, and one anchor sentence, restarts the process without requiring the very thinking that just failed.',
            d: 4,
        },
        {
            q: 'Why do players often play their worst poker immediately after winning a huge pot rather than after losing one?',
            s: 'You doubled through the chip leader and feel euphoric as the next hand is dealt.',
            o: [
                'Because winning a huge pot usually tilts opponents, who then play back at you aggressively',
                'Because elation is arousal too, and it drives careless decisions that feel like confidence',
                'Because the bigger stack forces you to play more hands, and more hands means more mistakes',
                'Because dealers deal faster after a big pot, which shortens the time available to think',
            ],
            c: 1,
            e: 'Arousal does not care whether it came from joy or pain; either state narrows thinking. Elation is especially dangerous because it feels good and therefore goes unchecked, which is why the reset routine should fire after big wins too.',
            d: 3,
        },
        {
            q: 'What is the mature relationship between a player and the money on the table in a high-stakes game?',
            s: 'A student asks how professionals seem indifferent to pots worth more than a car.',
            o: [
                'Professionals genuinely do not care about money, which is why they can play so well',
                'Professionals have converted the money into units and decisions during the hand',
                'Professionals are wealthy enough that the amounts are trivial to them',
                'Professionals experience the same pressure but are better at hiding its visible signs',
            ],
            c: 1,
            e: 'The money matters enormously, which is precisely why it must be translated into abstractions during play. Units and equity are the language of decisions; rent and cars are the language of pressure, and only one of them belongs at the table.',
            d: 4,
        },
        {
            q: 'How should you approach a heads-up match for a large title when your opponent is famous?',
            s: 'You reach heads-up against a player whose name you have known since you started playing.',
            o: [
                'Play far tighter than usual, because a famous player will exploit any looseness immediately',
                'Play the ranges and reads in front of you; the name is not a hand',
                'Play far looser than usual to show the famous player that you are not intimidated',
                'Concede as many small pots as possible so that the match is decided by a single big hand',
            ],
            c: 1,
            e: 'Reputation is not a hand. The opponent still has to make decisions with cards, and your job is the same as against anyone: read the actual play and respond to it. Adjusting to the name instead of the play is pressure making your decisions.',
            d: 3,
        },
        {
            q: 'What long-term practice most increases tolerance for pressure at the table?',
            s: 'A player wants to become genuinely comfortable in big spots rather than just surviving them.',
            o: [
                'Playing primarily at stakes where the money does not matter, so pressure rarely arises',
                'Gradual exposure to larger spots within a bankroll plan, with review after each',
                'Avoiding all big spots until you have won enough small ones to feel invincible',
                'Watching videos of professionals playing huge pots so that the amounts feel normal',
            ],
            c: 1,
            e: 'Pressure tolerance grows through repeated, survivable exposure followed by honest review, the same way any capacity grows. Avoidance keeps the threshold low, and watching others cannot train your own nervous system.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-005: PATIENCE MASTER — Waiting for spots
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-005': [
        {
            q: 'You have folded for 90 minutes straight in a live game. Which thought pattern signals danger?',
            s: 'Card-dead all night, you look down at K9o under the gun and feel a strong pull to "finally play a hand."',
            o: [
                '"Folding is also a decision that earns money by avoiding losses"',
                '"I am due for a playable hand, and boredom means it is time to loosen up"',
                '"My discipline is my edge over everyone else who cracks in this seat"',
                '"Blind pressure is real but small; my ranges already account for it"',
            ],
            c: 1,
            e: 'Feeling "due" is the gambler\'s fallacy, and using boredom as a range-widening signal converts an emotional state into a strategic error. The deck has no memory; K9o under the gun is the same losing open it was an hour ago.',
            d: 1,
            m: { tiltLevel: 'Low', emotionalState: 'Bored', triggerType: 'Card Dead' },
        },
        {
            q: 'What is the most productive way to spend the time while folding trash hands?',
            s: 'A student asks what "playing" actually means during the 75 percent of hands he folds preflop.',
            o: [
                'Checking your phone to keep boredom manageable',
                'Actively studying opponents',
                'Calculating exactly how much the blinds have cost you tonight',
                'Chatting constantly so opponents like you',
            ],
            c: 1,
            e: 'Folded hands are free observation time, and reads gathered while uninvolved are often cleaner because you are emotionally neutral. Boredom is a signal you have stopped working, not a signal the game has stopped offering information.',
            d: 2,
        },
        {
            q: 'Why does impatience typically cost more than most technical leaks?',
            s: 'A database review shows a player\'s biggest losses come from hands he had no business entering.',
            o: [
                'Impatience adds losing hands and compounds later errors',
                'Because impatience only affects tournament players',
                'Because technical leaks cannot be fixed while impatience can',
                'It does not; patience is overrated in aggressive modern games',
            ],
            c: 0,
            e: 'A technical leak misplays hands you should be playing; impatience manufactures losing situations that should never exist, each one dragging a full postflop tree of further losses behind it. Range discipline is therefore among the highest-ROI mental skills.',
            d: 3,
        },
        {
            q: 'A tight player finally picks up aces after hours of folding and overplays them into an obvious flopped straight. What psychological force is at work?',
            s: 'He refuses to fold despite four bets going in on a terrible runout, saying "I waited all night for this."',
            o: [
                'Outcome bias',
                'Sunk cost and entitlement',
                'Gambler\'s fallacy about flush cards',
                'Anchoring on preflop equity percentages',
            ],
            c: 1,
            e: 'Hours of folding create a felt investment, and entitlement converts aces from a strong preflop hand into a lottery ticket that must pay off. Each street is a fresh decision about current equity; the wait is a sunk cost with zero claim on this pot.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Entitled', triggerType: 'Long Card-Dead Stretch' },
        },
        {
            q: 'What distinguishes disciplined tightness from fear-based passivity?',
            s: 'Two players both fold a lot; one is a winner and one is a loser.',
            o: [
                'The winner folds less often overall',
                'Discipline folds outside strategy and attacks inside it',
                'The passive player is actually correct in tough games',
                'There is no meaningful difference; tight is tight',
            ],
            c: 1,
            e: 'Patience means waiting for profitable situations and then attacking them fully; passivity means avoiding variance even when EV commands action. The fold button is a tool in one case and a hiding place in the other.',
            d: 3,
        },
        {
            q: 'How should you respond internally when a maniac wins three huge pots with junk hands you disciplined yourself to fold?',
            s: 'The table wildman has run 74o and J3s into two stacks tonight while you fold and wait.',
            o: [
                'Loosen up to his level, since the game is obviously rewarding junk tonight',
                'Recommit to your ranges and let his short-term runout remain irrelevant',
                'Leave the table; maniacs make games unbeatable',
                'Start limping more hands to see cheap flops and out-gamble him',
            ],
            c: 1,
            e: 'Short-run results from a hyper-loose player are a variance advertisement, not a strategy lesson. Envy of his rush is a patience trap; the correct emotional stance is gratitude that the table contains a long-term donor.',
            d: 2,
            m: { tiltLevel: 'Medium', emotionalState: 'Envious', triggerType: 'Loose Player Winning' },
        },
        {
            q: 'What role does a pre-defined starting-hand strategy play in patience?',
            s: 'A coach insists his student write down opening ranges by position before the next session.',
            o: [
                'It is a beginner crutch that strong players discard',
                'Written ranges turn patience into rule-following',
                'It exists only so hands can be reviewed later',
                'It makes you predictable, which outweighs any benefit',
            ],
            c: 1,
            e: 'Willpower is a depleting resource, and re-litigating every marginal preflop temptation drains it fast. Pre-committed ranges make the fold automatic, preserving cognitive fuel for the genuinely complex decisions later in hands.',
            d: 2,
        },
        {
            q: 'Late in a long session, you notice "close enough" creeping into your preflop calls. What is actually happening and what should you do?',
            s: 'Hands like QTo in early position have started feeling "basically the same" as hands in your range.',
            o: [
                'Your ranges were too tight before and fatigue is revealing the truth',
                'Fatigue is eroding standards; use written ranges or end the session',
                'This is fine as long as you win the next few pots',
                'Switch to playing every suited hand to simplify decisions',
            ],
            c: 1,
            e: 'Fatigue lowers inhibition first, and range discipline is usually the first casualty, disguised as flexible judgment. The written range is the sober reference point; when you keep arguing with it, the argument itself is the signal to stop playing.',
            d: 4,
            m: { tiltLevel: 'Low', emotionalState: 'Fatigued', triggerType: 'Long Session' },
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the most useful way to define patience in poker?',
            s: 'A student says patience means "folding a lot" and asks whether that is enough.',
            o: [
                'Folding as many hands as possible, because the tightest player at the table usually wins in the long run',
                'Waiting for situations where your action has positive expectation, regardless of how long that takes',
                'Rarely raising before the flop unless you hold one of the top five starting hands',
                'Playing every session for at least six hours so that the good cards eventually arrive',
            ],
            c: 1,
            e: 'Patience is about the quality of the spot, not the quantity of folds. A patient player folds trash without frustration and also plays a marginal hand aggressively when the situation makes it profitable.',
            d: 1,
        },
        {
            q: 'Why does boredom cause more mistakes than most players expect?',
            s: 'After an hour of folding you notice you have started to look for reasons to play hands.',
            o: [
                'Because boredom is a physical illness that reduces the brain\'s oxygen supply during a session',
                'Because the mind craves stimulation and lowers its standards to get it, disguised as reasoning',
                'Because bored players fall asleep at the table and miss hands they should have played',
                'Because boredom only occurs at bad tables, and bad tables are where mistakes are punished most',
            ],
            c: 1,
            e: 'Boredom is uncomfortable, and the mind resolves discomfort by finding something to do. The danger is that the new standard for playing a hand feels like analysis when it is actually a craving for action.',
            d: 2,
        },
        {
            q: 'What is the correct reaction when the player next to you wins his fourth pot with a hand you would have folded?',
            s: 'A loose player has won with seven-deuce, nine-four, and two other junk hands in the last half hour.',
            o: [
                'Loosen your own range slightly, because the table conditions clearly reward playing more hands tonight',
                'Keep your standards and remember that his hands will lose far more often than they win over time',
                'Start playing the same junk hands he plays, so that you also benefit from the table\'s luck',
                'Leave the table, because a player winning with junk means the game has become unbeatable',
            ],
            c: 1,
            e: 'A short sample of junk hands winning says nothing about their profitability. Patience means your standards depend on equity, not on what happened in the last thirty minutes at someone else\'s seat.',
            d: 2,
        },
        {
            q: 'How should a patient player think about a long stretch of unplayable cards?',
            s: 'You have not seen a hand worth raising in two hours.',
            o: [
                'As a sign that the deck is cold for you tonight and that the session should end early',
                'As a normal stretch that carries no information about the next hand',
                'As proof that your starting-hand standards are too tight for this particular game',
                'As an opportunity to steal blinds with any two cards, because the table now believes you are tight',
            ],
            c: 1,
            e: 'The deck has no memory, and two hours of trash is well within ordinary distribution. Reading meaning into the stretch is how patience turns into impatience with an excuse attached.',
            d: 1,
        },
        {
            q: 'Which statement best describes the relationship between patience and aggression?',
            s: 'A coach says the most patient players he knows are also among the most aggressive.',
            o: [
                'The coach is mistaken, because patience and aggression are opposite styles that cannot coexist',
                'Patience selects the spot and aggression exploits it, so the two skills work together',
                'Aggression is only for tournaments, while patience belongs to cash games',
                'Patient players are aggressive only when they hold the nuts, which is what makes them predictable',
            ],
            c: 1,
            e: 'Waiting for the right spot is pointless if you then play it timidly. Patience and aggression are two halves of one skill: discipline about when to enter and commitment once you have entered.',
            d: 3,
        },
        {
            q: 'What is the disciplined response to a hand that is "almost good enough" to play?',
            s: 'You hold a hand just outside your opening range in a spot where you have been folding for an hour.',
            o: [
                'Play it, because ranges are guidelines and a borderline hand becomes a raise after enough folding',
                'Ask whether anything about the situation has actually changed; if not, fold',
                'Play it passively by limping, so that the mistake is smaller if the hand turns out to be a fold',
                'Play it aggressively, because the table has not seen you raise and will give you credit',
            ],
            c: 1,
            e: 'The urge to play a borderline hand after a dry stretch comes from the stretch, not from the hand. Unless something real has changed, such as a new weak opponent or a shorter stack behind you, the fold that was correct an hour ago is still correct.',
            d: 2,
        },
        {
            q: 'Why does patience become harder late in a losing session?',
            s: 'You are stuck two buy-ins and notice you are playing more hands than you did at the start.',
            o: [
                'Because the cards genuinely improve late in a session, which makes more hands playable',
                'Because being stuck creates urgency, and urgency lowers the entry standard',
                'Because opponents play worse late in a session, which makes looser play correct',
                'Because patience is a limited resource that runs out after a fixed number of folds',
            ],
            c: 1,
            e: 'A losing session attaches a goal to the remaining time: get back to even. That goal cannot be met by folding, so the mind quietly relaxes the entry standard, which is why the stop-loss and the pre-defined quitting time protect patience.',
            d: 3,
        },
        {
            q: 'What is the value of a pre-defined opening range when you are tired or frustrated?',
            s: 'You have written ranges for every position and it is now the last hour of a long session.',
            o: [
                'It has no value late in a session, because tired players cannot remember their ranges',
                'It removes the entry decision from your judgment when that judgment is least reliable',
                'It makes you predictable to observant opponents, which costs more than it saves',
                'It matters only for beginners, because experienced players adjust their ranges by feel',
            ],
            c: 1,
            e: 'A written range is a decision you made while sharp, and it holds when you are not. Late in a session, following it is how you keep playing your best game without needing your best judgment.',
            d: 2,
        },
        {
            q: 'How should you feel about folding a hand that would have won?',
            s: 'You folded a small suited connector preflop and the board came perfectly for it.',
            o: [
                'Regretful, because the fold cost a large pot and the range should be widened to include that hand',
                'Neutral, because the fold was correct on the information available and the board is not feedback',
                'Angry at yourself, because a patient player would have seen the potential in that hand',
                'Pleased, because folding a hand that would have won proves you are disciplined',
            ],
            c: 1,
            e: 'A board that comes after a fold reveals nothing about whether the fold was right. Treating it as feedback teaches the wrong lesson, and the emotional response either way is a distraction from the next decision.',
            d: 2,
        },
        {
            q: 'What is the most productive mental posture while waiting for a playable hand?',
            s: 'Your coach asks what you actually do with your attention during the folds.',
            o: [
                'Conserving attention between hands by disengaging until you enter a pot',
                'Actively observing the table and building reads',
                'Reviewing your last losing hand in detail until you understand what went wrong',
                'Planning what you will do with the money after the session ends',
            ],
            c: 1,
            e: 'Folded hands are free information: you see how opponents bet, size, and react without risking a chip. A player who watches during the wait arrives at his playable hands with far more knowledge than one who rests.',
            d: 1,
        },
        {
            q: 'A tight player picks up a monster after hours of folding and gets no action. What should he conclude?',
            s: 'You raise aces after three hours of folding and every player folds instantly.',
            o: [
                'That the table is afraid of him, so the next few hands should be played very aggressively to exploit the fear',
                'That the tight image has a cost as well as a benefit, and that the next opening spots can use it',
                'That patience does not work, because it produced a monster that won only the blinds',
                'That the players folded because they were dealt bad cards, and nothing about the image mattered',
            ],
            c: 1,
            e: 'A tight image is capital: it earns less on the monsters and more on the steals. Recognizing the trade lets you spend the image where it pays, such as opening a wider range from late position while the credit lasts.',
            d: 3,
        },
        {
            q: 'How does impatience usually disguise itself in a hand history?',
            s: 'You review a session and every hand looks defensible on its own, yet the session was full of loose plays.',
            o: [
                'As huge overbets on the river that are easy to spot in review',
                'As individually plausible calls and opens that only look loose when counted',
                'As folds of strong hands, because impatient players are more afraid of losing than of folding',
                'As long tanks on easy decisions, which are the signature of a player who cannot wait',
            ],
            c: 1,
            e: 'Impatience rarely produces one obviously bad hand. It produces many slightly loose ones, each with a justification, and the damage only appears when you count how often you entered pots compared with your plan.',
            d: 4,
        },
        {
            q: 'What is the best structural protection against impatience in a live game with slow dealers?',
            s: 'The game deals about twenty hands an hour and the pace is testing your discipline.',
            o: [
                'Playing more hands to compensate for the slow pace, so that the hourly volume of decisions stays normal',
                'Setting concrete observation tasks for each orbit so that the mind has a job between hands',
                'Playing two live tables at once so that the wait at one is filled by the other',
                'Leaving for a faster game, because slow games cannot be beaten by patient players',
            ],
            c: 1,
            e: 'The mind loosens standards when it has nothing to do. Giving it a task, such as tracking one opponent\'s sizing or another\'s timing, keeps attention engaged so that the standards do not have to move.',
            d: 2,
        },
        {
            q: 'What does it mean when a player feels relief at finally being dealt a playable hand?',
            s: 'You notice a wave of relief when you look down at a pair of jacks after ninety minutes of folding.',
            o: [
                'It means the player is well prepared, because relief is the natural reward for discipline',
                'It suggests the wait was endured as suffering, which invites overplaying the hand',
                'It means nothing, because relief is a purely physical sensation with no effect on decisions',
                'It means the player should raise larger than usual, because relief indicates the hand is strong',
            ],
            c: 1,
            e: 'Relief reveals that the fold stretch was endured rather than accepted, and a hand that arrives as a rescue tends to be played as if it must win. Noticing the relief is the cue to play the jacks as ordinary jacks.',
            d: 3,
        },
        {
            q: 'How should the length of a planned session influence patience?',
            s: 'You have decided in advance to play exactly three hours tonight.',
            o: [
                'A fixed session length makes patience harder, because the clock creates pressure to act before time runs out',
                'A fixed length supports patience, because results no longer decide when you leave',
                'Session length has little effect because patience is mainly a response to card distribution',
                'A fixed length should be abandoned whenever the cards are cold, so that the session ends with playable hands',
            ],
            c: 1,
            e: 'When the ending is decided by the clock rather than by results, there is nothing to chase. The player who knows he leaves at eleven regardless has no reason to force a hand at ten thirty.',
            d: 3,
        },
        {
            q: 'Why is "playing a hand to stay involved" a costly habit even when the hand is cheap?',
            s: 'You call a small raise with a weak hand because you have been out of the action for a long time.',
            o: [
                'Because small calls add up to a large amount of money over many sessions, and that is the entire cost',
                'Because the cheap entry leads to expensive decisions later and trains a bad habit',
                'Because the loose call will reduce fold equity for the rest of the session',
                'Because the rules of most rooms penalize players who enter pots without a strategic reason',
            ],
            c: 1,
            e: 'The preflop chips are the smallest part of the cost. A weak hand played for involvement creates postflop spots where the mistakes are larger, and each time the habit is indulged it becomes easier to indulge next time.',
            d: 2,
        },
        {
            q: 'What is the professional view of a session in which you played very few hands and finished exactly even?',
            s: 'You folded almost everything for four hours and left with the stack you sat down with.',
            o: [
                'A wasted session, because a professional should usually find a way to make money in four hours',
                'A successful session, because you did not force action the cards did not support',
                'A failed session, because breaking even proves that your patience did not produce profit',
                'An unlucky session that should be made up by playing longer tomorrow',
            ],
            c: 1,
            e: 'Profit comes from good decisions over many sessions, not from every session. A night that offered no profitable spots and lost no money to forced action is a night in which discipline held, which is exactly the goal.',
            d: 3,
        },
        {
            q: 'How does patience apply within a single hand, after the flop?',
            s: 'You flop a strong draw and feel the urge to shove immediately rather than play the streets.',
            o: [
                'It does not apply, because patience is a preflop skill and postflop play is about aggression',
                'It applies as taking the best-expectation line rather than the one that ends the tension fastest',
                'It applies as usually checking and calling with draws so that the pot stays small',
                'It applies as rarely bluffing, because bluffs are the impatient player\'s favourite move',
            ],
            c: 1,
            e: 'The urge to end a hand quickly is impatience in another form. Patient postflop play means choosing the highest-expectation line even when it leaves you in an uncomfortable spot for another street.',
            d: 3,
        },
        {
            q: 'What role does a written session plan play in keeping standards steady?',
            s: 'Before playing you wrote down the stakes, the ranges, the stop-loss, and the quitting time.',
            o: [
                'It estimates how profitable the session should be, so deviations are obvious from results',
                'It gives you a reference to check yourself against when the urge to deviate arrives',
                'It has no value once play begins, because plans cannot survive contact with the table',
                'It is mainly useful for tournaments, where the structure changes every level',
            ],
            c: 1,
            e: 'The moment you want to deviate is the moment your judgment is least trustworthy. A written plan lets you compare the urge against what a clearer version of you decided, which is often enough to hold the standard.',
            d: 2,
        },
        {
            q: 'Why do many players overplay medium-strength hands after a long wait?',
            s: 'You finally pick up top pair with a weak kicker after two hours and bet it hard on every street.',
            o: [
                'Because medium-strength hands genuinely play better after a long wait, since opponents give more credit',
                'Because the hand feels valuable in proportion to the wait rather than in proportion to its equity',
                'Because top pair is usually worth three streets of value against loose opponents',
                'Because larger bets reduce the number of difficult future-street decisions after a long wait',
            ],
            c: 1,
            e: 'The wait inflates the perceived value of whatever finally arrives. Top pair with a weak kicker is the same hand after two hours as after two minutes, and the patient player prices it by its equity, not by his relief.',
            d: 4,
        },
        {
            q: 'How should you handle a table that mocks your tight play?',
            s: 'Several players have started calling you "the rock" and joking about your folds.',
            o: [
                'Loosen up enough to stop the comments, because a mocked image costs action on your good hands',
                'Accept the image, ignore the comments, and use the credit it gives you when you choose to',
                'Explain your strategy to the table so that they understand why the tight play is correct',
                'Leave the table, because a table that mocks you will rarely pay off your strong hands',
            ],
            c: 1,
            e: 'The mockery is free information: the table has labelled you, and labels are exploitable. Reacting to the comments hands control of your strategy to the people you are trying to beat.',
            d: 3,
        },
        {
            q: 'What is the deepest reason patience is difficult even for players who understand it intellectually?',
            s: 'A player can explain why patience is profitable but still cannot execute it under pressure.',
            o: [
                'Because the mathematics of patience are too complicated for most players to apply in real time',
                'Because patience asks the mind to tolerate discomfort now for a payoff it cannot feel yet',
                'Because patient play is unpopular at most tables and social pressure usually wins',
                'Because patience only works in theory and does not actually produce results in real games',
            ],
            c: 1,
            e: 'Understanding is not the bottleneck; tolerance of discomfort is. The payoff of patience arrives over thousands of hands while the boredom arrives now, and training the capacity to sit with that gap is the actual work.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-006: FOCUS FLOW — Concentration drills
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-006': [
        {
            q: 'What is the most effective structural change for a player whose attention drifts to his phone between hands?',
            s: 'An online grinder checks messages during every hand he folds, then feels "out of the loop" in big pots.',
            o: [
                'Willpower: promise himself he will simply try harder to ignore the phone',
                'Put the phone away and block distracting sites',
                'Play more tables so there is no idle time to be distracted',
                'Keep the phone but only check it after winning pots',
            ],
            c: 1,
            e: 'Relying on in-the-moment willpower against an engineered distraction machine is a losing battle by design. Removing the cue removes the fight entirely, which is why environment design consistently beats resolve in habit research.',
            d: 1,
        },
        {
            q: 'Which practice most directly trains the skill of noticing when your mind has wandered at the table?',
            s: 'A player realizes he often "wakes up" three hands after losing focus, having absorbed nothing.',
            o: [
                'Playing longer sessions to build tolerance',
                'Mindfulness trains noticing and returning attention',
                'Drinking more caffeine before sessions',
                'Watching training videos at double speed',
            ],
            c: 1,
            e: 'Meditation is not about achieving a blank mind; every noticed drift and gentle return is one rep of the exact attention-recovery muscle poker requires. Trained daily, the gap between drifting and noticing shrinks from hands to seconds.',
            d: 2,
        },
        {
            q: 'What does flow-state research say about the difficulty level of tasks that produce deep focus?',
            s: 'A crusher feels bored and distracted in a very soft home game, yet locked-in at tougher lineups.',
            o: [
                'Flow requires tasks far below your skill so you feel safe',
                'Flow arises when challenge slightly exceeds comfortable skill',
                'Flow is random and cannot be influenced',
                'Flow only occurs in physical sports, not card games',
            ],
            c: 1,
            e: 'The flow channel sits where challenge and skill are matched with a slight stretch. In soft games you can restore engagement by raising your internal challenge, such as targeting perfect reads or exploit precision, rather than waiting for the game to demand it.',
            d: 3,
        },
        {
            q: 'You notice your focus reliably collapses after about 75 minutes of play. What is the professional response?',
            s: 'Session review shows your biggest errors cluster in the second hour of uninterrupted play.',
            o: [
                'Schedule breaks before the known focus-collapse point',
                'Push through; breaks are for weak players and you must build stamina by suffering',
                'Fix sessions at 60 minutes because stamina limits are stable and training cannot extend them',
                'Double your caffeine at the 70-minute mark',
            ],
            c: 0,
            e: 'Attention degrades on a physiological schedule and no amount of self-criticism changes that curve. Planned recovery before the cliff keeps every played minute at high quality, and stamina then extends gradually with training.',
            d: 2,
        },
        {
            q: 'Which pre-session routine element most improves in-game concentration?',
            s: 'A player wants a repeatable warm-up that gets him focused from hand one instead of hand fifty.',
            o: [
                'A 10-15 minute warm-up with review, visualization, and settling',
                'Jumping in cold to save energy for the session itself',
                'An hour of intense theory study immediately before playing',
                'Watching entertainment until the moment the session starts',
            ],
            c: 0,
            e: 'A warm-up primes the exact mental circuits the session will use and signals the brain that deep-focus mode is beginning. Consistency matters more than content volume; the ritual itself becomes a conditioned trigger for concentration.',
            d: 2,
        },
        {
            q: 'During a hand you are not in, what is the highest-value focus target?',
            s: 'You folded preflop and two regulars are now three-betting each other with 100BB stacks.',
            o: [
                'Tracking which stacks are growing',
                'The showdown-bound action',
                'Your cumulative losses for the week',
                'Replaying your most recent decision',
            ],
            c: 1,
            e: 'Hands that reach showdown are the rare moments where hidden information becomes public, letting you calibrate every read you have on those players. Watching action you are not emotionally invested in is also the easiest place to practice clean observation.',
            d: 2,
        },
        {
            q: 'What is the cognitive cost of playing while carrying an unresolved argument from earlier in the day?',
            s: 'A player sits down right after a heated phone call, insisting he can "compartmentalize."',
            o: [
                'None, if he wins the first few pots',
                'Unresolved emotion consumes working memory in the background',
                'It sharpens play by providing aggressive energy',
                'It only matters in live games where opponents can see his face',
            ],
            c: 1,
            e: 'Working memory is small, and background emotional processing occupies it whether or not you consent. A short pre-session reset, writing the issue down with a scheduled time to address it, parks the thread so the table gets your full capacity.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Distracted', triggerType: 'Off-Table Stress' },
        },
        {
            q: 'A player claims multitasking (poker plus streaming shows) costs him nothing because he wins anyway. What is the accurate assessment?',
            s: 'A winning 4-tabler always has a second monitor of entertainment running.',
            o: [
                'He has proven multitasking is free for him',
                'Attention-switching carries a measurable cost on every transition',
                'Entertainment improves poker by preventing overthinking',
                'The cost exists but only for losing players',
            ],
            c: 1,
            e: 'Task-switching research is unambiguous: each switch leaves attention residue and degrades performance on the harder task. Standard spots survive on autopilot, so the damage hides in exactly the rare, high-stakes decisions that define win rate differences.',
            d: 4,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the first step in improving concentration at the table?',
            s: 'A student says his focus is "bad" but cannot say when or how it fails.',
            o: [
                'Playing longer sessions so that the mind gets used to sustained effort',
                'Measuring when and how attention drifts before fixing it',
                'Increase caffeine before each session so early alertness lasts through the full schedule',
                'Switching to a faster game format so that there is no time to lose focus',
            ],
            c: 1,
            e: 'A vague sense of poor focus cannot be trained. Noting the time, the trigger, and the direction of each drift for a week turns "bad focus" into a specific pattern with a specific fix.',
            d: 1,
        },
        {
            q: 'Why does checking results mid-session damage concentration even when the results are good?',
            s: 'You glance at your tracker between hands and see you are up nicely for the day.',
            o: [
                'Because good results make players play worse by making them overconfident, which is the main cost',
                'Because attention returns from the tracker carrying an outcome that reframes the next decisions',
                'Because trackers are inaccurate during a session and the number is usually wrong',
                'Because opponents can see your screen and will adjust to your results',
            ],
            c: 1,
            e: 'Every glance at a result changes the frame from "make this decision well" to "protect this number" or "recover this number." Concentration is about staying inside the decision, and the tracker pulls you out of it.',
            d: 2,
        },
        {
            q: 'What does a short, specific between-hand routine do for focus?',
            s: 'Your coach asks you to look at each opponent\'s stack and note one thing before every new hand.',
            o: [
                'It slows the game down enough that the dealer notices and gives you extra time on decisions',
                'It re-anchors attention at a fixed moment, so drift is caught every hand',
                'It impresses observant opponents, who then avoid playing pots against you',
                'It replaces the need for breaks, because a routine makes long sessions effortless',
            ],
            c: 1,
            e: 'Attention drifts constantly; the question is how quickly it is noticed. A fixed anchor at the start of every hand means a drift can never last longer than one hand, which is the difference between a small leak and a large one.',
            d: 2,
        },
        {
            q: 'How should you respond when you realize you have no idea what happened in the last three hands?',
            s: 'You suddenly notice the dealer is pushing a pot and you cannot recall who bet or why.',
            o: [
                'Ignore it, because hands you were not involved in do not affect your results',
                'Treat it as a signal to re-engage: reset posture, name who won, rebuild attention',
                'Leave the table immediately, because a lapse this large means the session is unrecoverable',
                'Ask the dealer to summarize the hands so that the missing information can be recovered',
            ],
            c: 1,
            e: 'A blackout of three hands means the reads you rely on have a gap, and the mind that produced the gap is still running. A physical reset and a deliberate rebuild of attention repair both the gap and the state that caused it.',
            d: 2,
        },
        {
            q: 'What is the relationship between physical posture and concentration?',
            s: 'You notice you are slumped in your chair and half-watching the television above the table.',
            o: [
                'There is no relationship, because concentration is a mental process independent of the body',
                'Posture and attention feed each other, so sitting up deliberately restores focus',
                'Slumping improves concentration, because a relaxed body frees the mind to think',
                'Posture matters only in live games, because online players cannot be seen by opponents',
            ],
            c: 1,
            e: 'The body signals the mind about how much effort the situation deserves. A deliberate upright posture is one of the fastest levers available and works online just as well as live, because the signal is to yourself.',
            d: 1,
        },
        {
            q: 'Why is playing while worried about something outside poker so costly?',
            s: 'You sat down after an argument at home and keep drifting back to it between hands.',
            o: [
                'Because unresolved worries consume working memory needed for reads and plans',
                'Because opponents can tell you are distracted and will bluff you more often',
                'Because sustained worry drains physical energy before it changes strategic judgment',
                'Because worried players are unlucky, according to most experienced professionals',
            ],
            c: 0,
            e: 'Working memory is limited, and a background worry is a process that keeps running on it. Every unit it uses is a unit unavailable for the hand, which is why a session played over an unresolved problem is weaker even when it feels fine.',
            d: 2,
        },
        {
            q: 'What is the most effective response to a persistent distracting thought during a session?',
            s: 'A thought about tomorrow\'s appointment keeps returning every few hands.',
            o: [
                'Fighting the thought each time it appears until it finally gives up',
                'Writing it down once so the mind can release it, then returning to the table',
                'Ending the session, because a recurring thought cannot be managed at the table',
                'Playing faster so that there is no time between hands for the thought to return',
            ],
            c: 1,
            e: 'Recurring thoughts are usually the mind holding an open item so it is not forgotten. Writing it down closes the loop, and the thought loses most of its pull once it has been safely stored somewhere outside your head.',
            d: 2,
        },
        {
            q: 'How does the number of tables an online player runs interact with concentration?',
            s: 'A grinder went from four to twelve tables and his win rate per table dropped by more than half.',
            o: [
                'The number of tables has no effect on per-table concentration, because each table is independent',
                'Beyond a personal threshold each extra table steals attention from the others',
                'More tables usually improve concentration, because the constant action prevents boredom',
                'Twelve tables is the correct number for every player, so the drop must have another cause',
            ],
            c: 1,
            e: 'Attention is a fixed resource split across tables. Up to a point the volume gain outweighs the per-table loss, but beyond that point the decisions degrade faster than the volume grows, and the drop in this case says the threshold was passed.',
            d: 3,
        },
        {
            q: 'What is the value of deciding in advance what you will pay attention to at a new table?',
            s: 'Before sitting down you decide to track each opponent\'s preflop raise size and continuation bet frequency.',
            o: [
                'It lets you ignore hands outside the chosen category until you have enough targeted data',
                'It gives attention a target, which is easier to sustain than a general wish to focus',
                'It has no value, because the important information at a table cannot be predicted in advance',
                'It lets you skip observing the hands you are not involved in, since the targets cover everything',
            ],
            c: 1,
            e: 'Concentration is easiest when it has something concrete to do. "Watch his sizing" is a task; "focus" is a wish. Specific targets keep the mind busy with useful work and make drift immediately noticeable.',
            d: 2,
        },
        {
            q: 'Why do coaches distinguish between concentration and intensity?',
            s: 'A player grips the table and stares hard at every opponent, yet still misses obvious information.',
            o: [
                'Because intensity is a sign of tilt and concentration is a sign of calm',
                'Because straining is not attending, and hard staring narrows attention',
                'Because concentration is only possible when intensity is at its maximum',
                'Because intensity is for tournaments and concentration is for cash games',
            ],
            c: 1,
            e: 'Trying hard to focus often produces tunnel vision on whatever is most salient, which is rarely what matters. Real concentration is relaxed and wide, taking in the whole table without the strain that narrows it.',
            d: 3,
        },
        {
            q: 'What is the best way to handle a loud, distracting environment in a live card room?',
            s: 'A nearby table is celebrating loudly and a television above you is showing a dramatic game.',
            o: [
                'Complain to the floor until the noise is stopped, because you cannot play well otherwise',
                'Accept the environment and lean on your between-hand routine to bring attention back',
                'Match the energy of the loud table so that the noise feels like part of your own game',
                'Use loud music to mask distractions and preserve a consistent internal rhythm',
            ],
            c: 1,
            e: 'You cannot control the room, and demanding silence spends energy on something that will not change. A routine that re-anchors attention every hand works in any environment, because it does not depend on the environment cooperating.',
            d: 2,
        },
        {
            q: 'What does it mean to be "present" during a hand you have folded?',
            s: 'You folded preflop and two other players are now in a large pot.',
            o: [
                'Disengaging between hands so attention is fresh when you become involved',
                'Following the action as if you were in it, predicting each move and checking the prediction',
                'Watching the players\' faces for tells rather than the betting, because the betting is not your concern',
                'Reviewing your own folded hand to decide whether the fold was correct',
            ],
            c: 1,
            e: 'Predicting the action and checking the prediction is free practice in reading players, and it keeps attention engaged with the table. Hands you are not in are where most of your reads are built, if you are there to build them.',
            d: 2,
        },
        {
            q: 'How does sleep debt show up in concentration before it shows up in results?',
            s: 'You played on five hours of sleep and won, but something felt off all session.',
            o: [
                'It does not show up at all when the results are good, because winning proves that concentration was fine',
                'It shows up as slower recovery from each drift, so lapses last longer even if their number is similar',
                'It shows up only as physical tiredness, which does not affect concentration directly',
                'It improves concentration slightly, because a tired mind is less likely to overthink',
            ],
            c: 1,
            e: 'A rested mind notices a drift quickly and returns; a tired mind notices late and returns slowly. The result of one session hides this because the cost of longer lapses is spread across hands you may not even remember.',
            d: 3,
        },
        {
            q: 'What is the purpose of a pre-session focus warm-up?',
            s: 'A coach recommends five minutes of quiet attention practice before every session.',
            o: [
                'To predict how the session will go so that you can adjust your stakes before sitting down',
                'To settle the mind from the day\'s scattered state before the first decision',
                'To memorize the ranges you will use so that no thinking is needed during play',
                'To tire the mind slightly so that it does not overreact to the first bad beat',
            ],
            c: 1,
            e: 'Sitting down straight from traffic or email means the first hands are played by a scattered mind. A short warm-up settles attention before any money is at risk, so the session starts at your baseline rather than climbing toward it.',
            d: 1,
        },
        {
            q: 'A player says he plays best with music, a stream, and a chat window open. How should this claim be tested?',
            s: 'He believes the stimulation keeps him from getting bored and drifting.',
            o: [
                'It cannot be tested, because concentration is subjective and each player knows his own best conditions',
                'By comparing decision quality in reviewed hands with and without the extra inputs over a fair sample',
                'By asking other players whether they also play with music and streams open',
                'By checking whether his win rate is positive, since a positive win rate proves the setup works',
            ],
            c: 1,
            e: 'Feeling engaged is not the same as making better decisions. A fair comparison of reviewed hands under each condition is the only honest test; a positive win rate could be far more positive without the inputs.',
            d: 3,
        },
        {
            q: 'What is the main risk of relying on caffeine to sustain long sessions?',
            s: 'You drink several energy drinks to stay sharp through an eight-hour grind.',
            o: [
                'The benefits scale with dose, so extra caffeine extends concentration deeper into the session',
                'Stimulants mask fatigue without restoring judgment, so decisions degrade unnoticed',
                'Caffeine makes players tilt more easily, which is the only meaningful cost',
                'Caffeine makes normal arousal feel like anxiety, which encourages unnecessary folds',
            ],
            c: 1,
            e: 'Alertness and judgment are different things. Caffeine keeps you awake and feeling sharp, but the deeper capacities that concentration depends on still run down, and the mismatch hides the moment you should have stopped.',
            d: 3,
        },
        {
            q: 'How should you interpret a session where focus was excellent but the results were poor?',
            s: 'You were fully present for four hours, made decisions you are proud of, and lost two buy-ins.',
            o: [
                'As evidence that concentration does not matter and the effort was wasted',
                'As a successful session for the skill you trained, with the result assigned to variance',
                'As a sign that you were concentrating on the wrong things and need a different method',
                'As a reason to concentrate less next time, since focus and results are unrelated',
            ],
            c: 1,
            e: 'The skill being trained was attention, and attention was excellent. Results over four hours are noise; the process was the signal, and a session that delivered the process is a win for the training regardless of the money.',
            d: 3,
        },
        {
            q: 'What distinguishes flow at the table from mere autopilot?',
            s: 'Two players both describe their sessions as effortless, but only one played well.',
            o: [
                'Flow feels effortful and autopilot feels easy, which is how the two can be told apart',
                'Flow is full engagement with effortless execution; autopilot is disengagement that feels easy',
                'Flow happens only when winning and autopilot happens only when losing',
                'There is no difference, because both describe the same relaxed state of play',
            ],
            c: 1,
            e: 'Both states feel easy, which is why they are confused. In flow you could describe every read and reason afterwards; on autopilot you cannot, because attention was never actually on the table.',
            d: 4,
        },
        {
            q: 'Why is a fixed break schedule better than "taking a break when I feel I need one"?',
            s: 'A player says he prefers to break only when his focus feels low.',
            o: [
                'Because fixed breaks are required by the rules of most online sites',
                'Because the fading mind is a poor judge of its own fading, so the feeling arrives late',
                'Because feeling-based breaks are too frequent and waste playing time',
                'Because fixed breaks synchronize with the other players, which keeps the game running smoothly',
            ],
            c: 1,
            e: 'Attention that has degraded also degrades the ability to notice degradation. A schedule set while fresh does not depend on that impaired judgment, which is why it catches the drop before the results do.',
            d: 3,
        },
        {
            q: 'How does concentration training transfer between poker and the rest of life?',
            s: 'A player practises returning his attention to his breath for ten minutes each morning.',
            o: [
                'It does not transfer, because attention at the table is a poker-specific skill',
                'The skill trained is noticing a drift and returning, which is the same in any setting',
                'It transfers only if the practice is done immediately before playing',
                'It makes the player calmer but does nothing for concentration during a hand',
            ],
            c: 1,
            e: 'Every return from a drift is one repetition of the exact movement concentration at the table requires. The breath is just a convenient target; the muscle being built is the return, and it works wherever attention is needed.',
            d: 3,
        },
        {
            q: 'What is the correct response when you notice you are playing quickly and easily but cannot explain your last decision?',
            s: 'You just made a river call, won the pot, and realize you could not say why you called.',
            o: [
                'Celebrate the instinct, because a winning call that needs no explanation is the sign of an expert',
                'Treat it as an autopilot warning and slow down to reconnect reasoning with action',
                'Ignore it, because the pot was won and explanations are only needed for losing hands',
                'Assume the call was wrong and fold in the same spot next time',
            ],
            c: 1,
            e: 'A decision you cannot explain was not made by your process, and the fact that it won is luck rather than evidence. Reconnecting reasoning with action is how you make sure the next unexplained decision does not lose a stack.',
            d: 4,
        },
        {
            q: 'What is the highest level of concentration skill a player can aim for?',
            s: 'A coach describes an end state beyond simply avoiding distraction.',
            o: [
                'Extending each uninterrupted focus block until breaks in attention become rare',
                'Noticing attention drifts quickly and returning without frustration',
                'Playing enough tables that each new decision arrives before attention can drift',
                'Suppressing table emotion so strategic cues remain the strongest attention signal',
            ],
            c: 1,
            e: 'Drift never disappears entirely; what changes is the speed and ease of the return. A player who returns instantly and without self-criticism spends almost no time away from the table, which is as close to unbroken focus as a human mind gets.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-007: RESULT DETACHMENT — Process over outcome
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-007': [
        {
            q: 'Which of these is a process goal rather than an outcome goal?',
            s: 'A coach asks a student to restate "win 2,000 this month" as something fully within his control.',
            o: [
                'Finish the month up at least one buy-in',
                'Complete 20 sessions with warm-up and review',
                'Finish most sessions with a positive result',
                'Beat a specific rival in head-to-head pots',
            ],
            c: 1,
            e: 'Process goals specify controllable behaviors; outcome goals depend on variance and other people. Sessions played, routines executed, and reviews completed are 100 percent yours, and long-run results emerge from exactly these inputs.',
            d: 1,
        },
        {
            q: 'You bluffed a river, got called, and lost. Villain then showed a bizarre bottom-pair call. How should this hand be graded?',
            s: 'Your triple-barrel told a consistent story on a board that smashed your perceived range; a calling-station called anyway.',
            o: [
                'A failed play, since it lost money',
                'Grade the decision against the information you had',
                'Proof that bluffing is unprofitable at this level',
                'Irrelevant; single hands cannot be evaluated at all',
            ],
            c: 1,
            e: 'Outcome bias grades decisions by results, but a decision can only be as good as the information available when it was made. The correct takeaway is a two-part ledger: the process was sound, and the new showdown data updates future bluffing frequency against this player.',
            d: 2,
        },
        {
            q: 'Why is a won pot sometimes worse for your long-term game than a lost one?',
            s: 'A player wins a big pot after a terrible cold-call and an even worse river hero-call.',
            o: [
                'Winning attracts tougher opponents to your table',
                'Rewarded mistakes get reinforced',
                'Won pots increase rake exposure',
                'Winning generally strengthens decision quality, so it is not a meaningful source of bias',
            ],
            c: 1,
            e: 'Behavior followed by reward strengthens regardless of whether the reward was earned or lucky. Reviewing wins with the same rigor as losses is the antidote; the honest question is "was that decision correct," never "did it work."',
            d: 3,
        },
        {
            q: 'What is the healthiest relationship between a session\'s monetary result and your self-evaluation that night?',
            s: 'Two nights: Tuesday you played your A-game and lost 3 buy-ins; Friday you played distracted C-game and won 2.',
            o: [
                'Tuesday was a bad night and Friday was a good night',
                'Tuesday was a good night and Friday was a bad night',
                'Both nights were neutral because they nearly cancel out',
                'Neither can be evaluated without a 100,000-hand sample',
            ],
            c: 1,
            e: 'Money in a single session is mostly variance, while quality of execution is fully yours and fully visible. Grading yourself on process keeps reinforcement pointed at the behaviors that actually generate the long-term graph.',
            d: 2,
        },
        {
            q: 'A player checks his cashier balance after every orbit. What is the mental-game effect of this habit?',
            s: 'He says watching the number keeps him "motivated and accountable."',
            o: [
                'It is a harmless accounting habit',
                'It ties emotion to variance and drives mood-based play',
                'It improves focus by raising the stakes of each hand',
                'It is beneficial only when the number is going up',
            ],
            c: 1,
            e: 'Minute-to-minute balance watching turns random fluctuation into an emotional rollercoaster, and each dip invites recovery-mode thinking. Professionals audit results on a schedule measured in weeks, keeping in-session attention on decisions.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Result-Obsessed', triggerType: 'Balance Watching' },
        },
        {
            q: 'What does "playing for the long run" concretely mean during a single decision?',
            s: 'A student says he understands variance intellectually but does not know how to use the idea mid-hand.',
            o: [
                'Assume you will get unlucky and act defensively',
                'Choose the action you would repeat over a large sample',
                'Refuse all high-variance plays regardless of EV',
                'Think about your yearly results while acting',
            ],
            c: 1,
            e: 'The repeated-trial frame converts an emotional one-shot gamble into a frequency question, which is where EV lives. If the action is what you would automate across ten thousand identical spots, this instance\'s outcome is irrelevant to whether it was right.',
            d: 3,
        },
        {
            q: 'After a losing month with solid play confirmed by review, a player concludes "my strategy has stopped working." Which error is he making?',
            s: 'His database shows standard all-in luck far below expectation, and his coach found no strategic regression.',
            o: [
                'None; a month is decisive evidence about strategy',
                'He mistakes a variance-heavy sample for strategic failure',
                'He is correct because a reviewed losing month shows the strategy has degraded',
                'The error is reviewing at all; results speak for themselves',
            ],
            c: 1,
            e: 'A month of poker is a small sample in which luck routinely overwhelms skill differences, and his EV data explicitly locates the shortfall in variance. Overweighting recent noisy results against direct process evidence is textbook recency plus outcome bias.',
            d: 4,
        },
        {
            q: 'Which review-session structure best trains outcome detachment over time?',
            s: 'A player wants his weekly review to actively strengthen process orientation, not just find leaks.',
            o: [
                'Review only losing sessions, since wins need no explanation',
                'Mark before results, then grade only the decision process',
                'Sort all hands by money lost and study the top ten',
                'Review only hands where the river changed the outcome',
            ],
            c: 1,
            e: 'Tagging hands before the outcome resolves prevents result-based selection, and grading both directions of the process-outcome mismatch trains the separation directly. Sorting by money lost, by contrast, teaches your attention that losses are what matter.',
            d: 4,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the simplest test of whether you are judging a decision by process or by outcome?',
            s: 'You made a river call, lost, and want to know whether your reaction is healthy.',
            o: [
                'Whether you feel bad about the loss, because any bad feeling means outcome thinking',
                'Whether your assessment would be the same if the opponent had shown a worse hand',
                'Whether the pot was large, because process thinking only matters in big pots',
                'Whether you would make the same call against a different opponent',
            ],
            c: 1,
            e: 'A process judgment does not change when the cards are turned over. If the call becomes "good" when villain shows a bluff and "bad" when he shows value, the evaluation was never about the decision at all.',
            d: 1,
        },
        {
            q: 'Why is a well-played losing session more valuable for improvement than a poorly played winning one?',
            s: 'You lost while making excellent decisions on Monday and won while playing badly on Tuesday.',
            o: [
                'Because losing sessions contain more hands to review than winning sessions do',
                'Because the losing session reinforced good habits and the winning one rewarded bad ones',
                'Because money lost is remembered more clearly than money won, which makes the lessons stick',
                'Because winning sessions cannot be reviewed honestly by any player',
            ],
            c: 1,
            e: 'Habits are built by repetition and reward, and the Tuesday session rewarded exactly the behaviour that will lose over time. Monday built the right habits even though the cards did not pay; improvement comes from Monday.',
            d: 2,
        },
        {
            q: 'What is the most useful question to ask after a hand, regardless of the result?',
            s: 'You want a single habit that keeps your reviews focused on what matters.',
            o: [
                'How much did this hand win or lose, and how does that change my session total',
                'Given what I knew at each decision, was a better action available',
                'Would a famous professional have played the hand the same way as I did',
                'How unlucky or lucky was I, and how often would this outcome occur',
            ],
            c: 1,
            e: 'The question aims at the only thing you controlled: the decision made with the information you had. It works identically for won and lost hands, which is what makes it a detachment tool rather than a consolation.',
            d: 1,
        },
        {
            q: 'How should you respond to an opponent who mocks a correct play that happened to lose?',
            s: 'You made a mathematically clear call, lost to a lucky river, and the winner says you are terrible.',
            o: [
                'Explain the odds to him in detail so that the table understands the call was correct',
                'Let the comment pass, because his assessment of the play changes nothing about its quality',
                'Play back at him aggressively in the next few hands to demonstrate that you are not terrible',
                'Reconsider the call, because a player who just won a pot may know something you do not',
            ],
            c: 1,
            e: 'The quality of the call was set at the moment you made it, and neither the river nor the commentary can revise it. Responding either way spends attention on an opinion that has no bearing on your next decision.',
            d: 2,
        },
        {
            q: 'What is the problem with setting a goal to win a specific amount per session?',
            s: 'A player decides he must win at least 100 big blinds every time he plays.',
            o: [
                'The goal is too small, because a serious player should aim for at least 200 big blinds per session',
                'The goal is outside his control, so it distorts decisions whenever a session falls short',
                'The goal is fine, because clear financial targets are what separate professionals from amateurs',
                'The goal should be set per hour rather than per session, which would make it achievable',
            ],
            c: 1,
            e: 'Results in a single session are mostly variance, so a result goal is a goal about luck. When luck runs short, the goal pushes the player to force action, which is exactly how a result goal lowers the long-run result.',
            d: 2,
        },
        {
            q: 'How does result detachment change the way you review a big winning hand?',
            s: 'You won a huge pot with a marginal call that turned out to be right.',
            o: [
                'It makes review unnecessary, because a big win proves the decision was correct',
                'It requires the same scrutiny as a loss, including whether the call got lucky',
                'It means the hand should be studied only to enjoy the win and reinforce confidence',
                'It suggests the call should become your default, because it worked in a big pot',
            ],
            c: 1,
            e: 'A won pot is the most dangerous place for a bad decision to hide, because nothing hurts and nothing prompts a look. Detachment means the size of the pot and the direction of the result do not decide how carefully a hand is examined.',
            d: 3,
        },
        {
            q: 'What is the relationship between short-term results and a player\'s actual skill level?',
            s: 'A friend has won for two months straight and is certain he is now a strong player.',
            o: [
                'Two months of results are a reliable measure of skill for any player who plays regularly',
                'Two months is a small sample in which variance can dominate skill',
                'Results rarely reflect skill at all, so the two months mean nothing whatsoever',
                'Winning for two months proves skill only if the player was also winning before',
            ],
            c: 1,
            e: 'Over two months the swing from luck is typically larger than the difference between a good player and a bad one. Skill shows over very large samples; short results are mostly the cards, in either direction.',
            d: 3,
        },
        {
            q: 'What should a player do with the feeling of pride after a winning session?',
            s: 'You won three buy-ins and feel excellent about your play.',
            o: [
                'Keep the emotional response private and continue, because expression reinforces it',
                'Enjoy it briefly, then check whether the play deserved it before it shapes tomorrow',
                'Amplify it by telling as many people as possible, so that confidence is maximized for tomorrow',
                'Convert it into a decision to move up in stakes, since pride is a sign of readiness',
            ],
            c: 1,
            e: 'Feeling good after a win is human, and suppression is not the goal. The detachment skill is the second step: separating the pleasure of the result from the evaluation of the play, so that tomorrow is planned from evidence rather than from mood.',
            d: 3,
        },
        {
            q: 'Why is "I would have won if I had called" a misleading thought?',
            s: 'You folded the river, the opponent showed a bluff, and you cannot stop thinking about the pot you missed.',
            o: [
                'Because the missing counterfactual makes the decision too speculative to review accurately',
                'Because it judges the fold by one revealed hand rather than by the opponent\'s range',
                'Because unseen counterfactuals cannot be graded, so folded hands should not be reviewed',
                'Because the pot was already lost the moment you folded, so thinking about it changes nothing',
            ],
            c: 1,
            e: 'The revealed bluff is one hand out of many the opponent could have had. A fold that is correct against the whole range remains correct even when the specific hand turns out to be the one that would have paid.',
            d: 2,
        },
        {
            q: 'What does it mean to keep a "decision ledger" rather than a results ledger?',
            s: 'Your coach asks you to record something other than money after each session.',
            o: [
                'Recording the number of hands played, because volume is the only controllable driver of results',
                'Recording the quality of key decisions and their reasoning, whatever the pot did',
                'Recording the results in big blinds instead of currency, which removes the emotional weight',
                'Recording how lucky you were, so that the results can be corrected for variance',
            ],
            c: 1,
            e: 'A decision ledger measures the thing you can improve. Over time it shows whether your process is getting better even in stretches where the money says otherwise, and it gives self-worth something real to rest on.',
            d: 2,
        },
        {
            q: 'How should the concept of expected value change your emotional response to a single hand?',
            s: 'You shoved with a 70 percent equity edge and lost the pot.',
            o: [
                'It should make you feel nothing, because expected value means the result did not really happen',
                'It should let you file the loss as the 30 percent side of a bet you would make again',
                'It should make you feel worse, because a 70 percent favourite losing is a rare and unfair event',
                'It should make you question whether the equity calculation was correct, since favourites should win',
            ],
            c: 1,
            e: 'Expected value does not deny the loss; it places it. A 70 percent shot loses three times in ten, and this was one of them, which is exactly what you accepted when you made a bet you would make again.',
            d: 3,
        },
        {
            q: 'What is the most common way outcome attachment corrupts a study routine?',
            s: 'A player only reviews hands he lost and never opens the ones he won.',
            o: [
                'It causes him to study too much, because losing hands are more numerous than winning hands',
                'It makes him fix correct decisions and leave mistakes in winning hands untouched',
                'It has no effect on study quality, because losing hands contain all the important lessons',
                'It causes him to study only preflop decisions, which are the ones that most often lose',
            ],
            c: 1,
            e: 'Selecting hands by result selects by luck. Correct plays that lost get "repaired" into worse plays, while genuine mistakes that happened to win are never seen, so the study routine slowly moves the strategy in the wrong direction.',
            d: 3,
        },
        {
            q: 'How should you handle a downswing that follows a period of intense study?',
            s: 'You improved your game noticeably over a month and then lost for three weeks straight.',
            o: [
                'Abandon the new material, because losing immediately after learning it proves it does not work',
                'Keep applying the material while reviewing its application; three weeks cannot judge a strategy',
                'Return to your old strategy for a month and compare the results before deciding',
                'Study even harder, because the losing proves the improvement was not large enough',
            ],
            c: 1,
            e: 'Three weeks of results cannot distinguish a worse strategy from bad luck. The honest response is to verify the application in review and hold course, because abandoning good changes at the first downswing is how players stay stuck for years.',
            d: 4,
        },
        {
            q: 'What is the healthiest way to think about money won from a specific opponent?',
            s: 'You have taken 500 big blinds from one player this month and feel he "owes" you when he wins a pot back.',
            o: [
                'As money that belongs to you, so that losing any of it back is a genuine loss',
                'As the ordinary result of decisions over time, with no ownership of any pot',
                'As a debt the opponent must repay, which justifies playing every pot against him',
                'As proof that he is a losing player who should be targeted regardless of position or hand',
            ],
            c: 1,
            e: 'Chips move as decisions and variance move them, and no pot is owed to anyone. Feeling ownership over past winnings turns his ordinary wins into injustices, which is the doorway to revenge tilt.',
            d: 3,
        },
        {
            q: 'Why do many players find it harder to detach from results in tournaments than in cash games?',
            s: 'A cash player who handles swings well becomes emotional about every lost pot in a tournament.',
            o: [
                'Because tournament pots are usually larger than cash pots in real money terms',
                'Because a tournament attaches a finishing position and one decisive moment to the outcome',
                'Because tournament opponents are more likely to celebrate wins, which makes losses more painful',
                'Because tournaments involve more luck, so there is less process to attach to',
            ],
            c: 1,
            e: 'Cash losses blend into a continuous session; a tournament loss has a name, a place, and a moment of elimination. That salience makes the outcome feel like the whole story, and the process work is to keep the decisions in view anyway.',
            d: 3,
        },
        {
            q: 'What should you say to yourself immediately after making a decision and before seeing the result?',
            s: 'You have just pushed all-in and are waiting for the opponent to act.',
            o: [
                'Something hopeful, such as "please hold," so that the mind stays positive during the wait',
                'A brief confirmation that the decision was made for the right reasons',
                'Nothing at all, because self-talk during a hand is a sign of a weak mental game',
                'A calculation of the exact pot size, so that the win or loss can be recorded precisely',
            ],
            c: 1,
            e: 'The moment between action and outcome is where detachment is built. Fixing the evaluation of the decision before the cards are dealt means the result arrives as information about luck, not as a verdict on you.',
            d: 3,
        },
        {
            q: 'How does result detachment affect the way you talk about poker with others?',
            s: 'Friends ask how your session went and you notice what you are about to say.',
            o: [
                'You should refuse to discuss results at all, because any mention of money is outcome thinking',
                'You describe the quality of your play first and the result second',
                'You describe only the result, because friends are not interested in how you played',
                'You exaggerate wins and minimize losses so that your confidence stays high',
            ],
            c: 1,
            e: 'How you narrate poker trains how you think about it. Leading with the play and treating the number as a footnote is a small daily rehearsal of the priority you want to hold at the table.',
            d: 2,
        },
        {
            q: 'What is the danger of attaching self-worth to a graph that is going up?',
            s: 'A player feels like a genius every time he checks his rising results graph.',
            o: [
                'There is no danger while the graph is rising; the problem only begins when it falls',
                'The same attachment will crush him in the downswing, and it distorts decisions both ways',
                'The danger is only that he will move up in stakes too quickly',
                'The danger is that other players will see the graph and target him',
            ],
            c: 1,
            e: 'Self-worth tied to results is borrowed against variance, and variance always calls the loan. The lift on the way up is the same mechanism as the crash on the way down, and both distort play by making the result about who you are.',
            d: 4,
        },
        {
            q: 'How should you evaluate a bluff that got called by a hand you did not expect?',
            s: 'You bluffed a river expecting folds from most of the opponent\'s range and he called with a surprising holding.',
            o: [
                'The bluff was bad, because a bluff that gets called has failed by definition',
                'The bluff is judged against the range you assigned, not against the one hand shown',
                'The bluff was good, because surprising calls are usually mistakes by the opponent',
                'The bluff cannot be evaluated, because you can rarely know what the opponent would have done with other hands',
            ],
            c: 1,
            e: 'One revealed hand tells you the bluff failed this time, not whether it was profitable. The review question is whether the range you assigned was reasonable; if it was, the call was the unlucky branch, and if it was not, the range is the lesson.',
            d: 4,
        },
        {
            q: 'What is the mature relationship between results and motivation?',
            s: 'A student asks how to stay motivated if he is not supposed to care about results.',
            o: [
                'Results should not matter at all, and a mature player is motivated only by the beauty of the game',
                'Results are why the work is done, but the work is the daily focus and results are checked on a schedule',
                'Results are the only motivation that works, so checking them constantly is what keeps players sharp',
                'Motivation should come from beating specific opponents, which is more reliable than money',
            ],
            c: 1,
            e: 'Detachment is not indifference. Money is why the work is worth doing, but attention during play belongs to decisions, and results are reviewed at intervals long enough for them to mean something.',
            d: 4,
        },
        {
            q: 'How does variance awareness help you respond to a coach who criticizes a decision that won?',
            s: 'You won a big pot and your coach says the play was a clear mistake.',
            o: [
                'You should defend the play, because the result is the strongest evidence available about any decision',
                'You should evaluate the criticism on its reasoning, since the win says nothing about the play',
                'You should ignore the coach, because a coach who criticizes winning hands does not understand poker',
                'You should accept the criticism only if the coach can show that the play loses money in every case',
            ],
            c: 1,
            e: 'The result is the least informative part of the hand for judging the decision. A coach who criticizes a winning play is doing exactly what result detachment asks: looking at the decision on its merits while the money looks the other way.',
            d: 3,
        },
        {
            q: 'What long-term habit most reliably builds genuine result detachment?',
            s: 'You want detachment to be real under pressure, not just something you understand.',
            o: [
                'Move down until individual session results feel too small to require review',
                'Reviewing hands regularly with the result hidden until the decisions have been graded',
                'Refusing to look at any results for an entire year',
                'Keep studying variance theory until the concept feels intuitive enough to control result reactions',
            ],
            c: 1,
            e: 'Grading decisions before the result is revealed forces the evaluation to rest on the decision alone, and doing it repeatedly rewires the reflex. Understanding variance is the theory; blind review is the practice that makes it hold at the table.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-008: CONFIDENCE BUILDER — Trust your reads
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-008': [
        {
            q: 'You develop a strong, specific read that villain\'s river bet is a busted draw, but calling feels scary. What is the disciplined action?',
            s: 'All session this player has bet big with air and checked his made hands; he now bombs the river when the flush misses and you hold second pair.',
            o: [
                'Fold anyway; feelings of fear usually mean the read is wrong',
                'Call when a repeated, specific read supports it',
                'Raise as a bluff to avoid having to trust the read',
                'Ask him if he has the flush before deciding',
            ],
            c: 1,
            e: 'Reads earn their value only when converted into action, and this one rests on repeated observed behavior, not a hunch. Fear of being shown a winner is loss aversion talking; the evidence-based call is the profitable play whether or not it wins this time.',
            d: 2,
        },
        {
            q: 'What is the difference between earned confidence and false confidence in poker?',
            s: 'Two players both feel sure of themselves: one after months of study and honest review, one after a hot week of running above EV.',
            o: [
                'There is no difference; confidence is confidence',
                'Earned confidence rests on skill; false confidence rests on recent results',
                'False confidence is better because it is more optimistic',
                'Earned confidence is difficult to separate from short-term luck in poker',
            ],
            c: 1,
            e: 'Confidence anchored in verifiable skill development is stable because its foundation does not fluctuate with the cards. Results-based confidence is borrowed from variance and gets repossessed by variance, usually at the worst possible emotional moment.',
            d: 2,
        },
        {
            q: 'After two hero calls fail in one night, you notice yourself abandoning reads entirely. What is the correct correction?',
            s: 'Both calls were built on thin one-hand samples; tonight you refuse to trust even well-founded patterns.',
            o: [
                'Continue avoiding reads; two failures prove your reading skill is broken',
                'Keep acting on strong reads; demand better evidence for thin ones',
                'Double down on every hunch to rebuild confidence through volume',
                'Only trust reads on players you have watched for years',
            ],
            c: 1,
            e: 'The lesson in the failed calls is about evidence standards, not about whether reads work. Swinging from overtrust to zero trust replaces one calibration error with another; the skill is grading your own confidence by the quality of its inputs.',
            d: 4,
            m: { tiltLevel: 'Medium', emotionalState: 'Doubtful', triggerType: 'Failed Hero Calls' },
        },
        {
            q: 'How does keeping a "correct decisions ledger" build durable confidence?',
            s: 'A coach has his student log three well-executed decisions after every session, regardless of results.',
            o: [
                'It inflates ego, which is the real goal',
                'It builds competence evidence independent of variance',
                'It is busywork that only helps beginners',
                'It works by making the student feel guilty about mistakes',
            ],
            c: 1,
            e: 'Memory under stress is biased toward failures, so downswings can make skilled players genuinely forget they play well. A written record of quality decisions is objective counter-evidence, available exactly when the emotional brain claims you have never won a hand in your life.',
            d: 3,
        },
        {
            q: 'You are about to attempt a big river bluff your analysis says is clearly profitable, and your hands are shaking. What does the shaking mean?',
            s: 'The spot checks every box you studied: capped range, blocked value, perfect story.',
            o: [
                'Your body knows the bluff will fail; abort',
                'Arousal, not information',
                'Wait for calm before making a high-variance bluff',
                'Shaking means you should turn the bluff into a small value bet instead',
            ],
            c: 1,
            e: 'Physical arousal signals that the moment matters, not that the decision is wrong; interpreting nerves as prophecy is a common confidence leak. The analysis was done by your best thinking; execution is about trusting that work over transient physiology.',
            d: 3,
            m: { tiltLevel: 'Low', emotionalState: 'Nervous', triggerType: 'Big Bluff Spot' },
        },
        {
            q: 'A player only feels confident when he is winning, and plays timidly whenever stuck. What is the structural fix?',
            s: 'His aggression metrics collapse in every losing session, independent of opponents.',
            o: [
                'Anchor in-session identity to preparation and process',
                'Avoid ever being stuck by quitting at the first lost pot',
                'Increase stakes when losing to force courage',
                'Accept that confidence must follow results and play accordingly',
            ],
            c: 0,
            e: 'Confidence tied to the current score is guaranteed to vanish precisely when courage is most needed. Re-anchoring to preparation, a stable fact that does not change when a flush hits, keeps the aggressive, correct version of you available while stuck.',
            d: 3,
        },
        {
            q: 'What is the proper role of doubt in a strong player\'s decision process?',
            s: 'A student asks whether elite players ever feel unsure.',
            o: [
                'Elite players treat doubt as a leak to remove through more volume',
                'Use doubt to flag close spots and study gaps',
                'Doubt should usually be obeyed; it is intuition in disguise',
                'Doubt means you should usually take the passive line',
            ],
            c: 1,
            e: 'Feeling uncertain in genuinely close spots is accurate perception, not weakness, and pretending certainty is its own error. The skill is a two-step: act on the best available analysis now, then convert the recorded doubt into targeted study later.',
            d: 4,
        },
        {
            q: 'How should you handle a table where a respected pro is berating your (correct) plays as "fishy"?',
            s: 'You made a well-reasoned exploitative call and a known pro loudly mocks it, shaking your certainty.',
            o: [
                'Adjust your play to whatever he seems to approve of',
                'Log it for review and keep executing your strategy',
                'Explain your full reasoning to him so he stops',
                'Leave the table; you cannot play under criticism',
            ],
            c: 1,
            e: 'An opponent, however skilled, benefits from steering your strategy, and social pressure is not analysis. Confidence with humility means neither crumbling nor arguing: schedule the objective review, and let the strategy you can defend on paper keep running meanwhile.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Self-Conscious', triggerType: 'Criticism' },
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the most reliable source of durable poker confidence?',
            s: 'A student asks how to feel confident at the table without depending on recent results.',
            o: [
                'A long winning streak, because nothing builds belief like seeing the graph go up for several weeks',
                'A track record of decisions you can defend, built through honest review',
                'The approval of stronger players who have watched you play and told you that you are good',
                'A large bankroll, because money in reserve makes every decision feel less risky',
            ],
            c: 1,
            e: 'Confidence built on results collapses when results turn, and confidence built on approval belongs to someone else. A record of decisions you can explain and defend is yours, and it survives a downswing intact.',
            d: 1,
        },
        {
            q: 'You have a strong read but the pot is large. Which thought keeps the read usable?',
            s: 'Everything about the opponent\'s line says he is weak, and calling correctly means risking most of your stack.',
            o: [
                'If the read is wrong I will look foolish in front of the whole table and lose a huge pot',
                'The read was built before the pot got big; the size only changes how it feels',
                'A read is rarely strong enough to justify risking most of a stack in a single hand',
                'I should wait for a smaller pot to test whether my reads on this opponent are accurate',
            ],
            c: 1,
            e: 'The evidence for the read does not shrink because the pot grows. Separating the strength of the information from the emotional weight of the money is what lets a good read be acted on when it matters most.',
            d: 2,
        },
        {
            q: 'How should you interpret a correct read that lost the pot?',
            s: 'You called a river bet reading a bluff, the opponent showed a bluff, and he still had the better hand.',
            o: [
                'As a failed read, because the call lost money and results are the final judge of every read',
                'As a correct read whose payoff was decided by the cards, not by the reasoning',
                'As proof that hero calls are too risky and should be removed from your game',
                'As a sign the opponent was reading you and bluffed with a hand that could still win',
            ],
            c: 1,
            e: 'The read was that he was bluffing, and he was. Whether his bluff happened to beat your hand is a separate matter of card strength; confidence grows when correct reasoning is credited even when the pot goes the other way.',
            d: 2,
        },
        {
            q: 'What is the difference between confidence and certainty in a poker decision?',
            s: 'A coach says he is confident in a call but would not be surprised to be wrong.',
            o: [
                'There is no difference; a confident player believes he is right and expects to win the pot',
                'Confidence is willingness to act on the best available estimate; certainty is expecting to be right',
                'Certainty is the higher standard and confidence is what players settle for when they lack information',
                'Confidence applies to reads and certainty applies to mathematics, which is why the two rarely overlap',
            ],
            c: 1,
            e: 'Poker never offers certainty, so a player who needs it cannot act. Confidence is the capacity to commit to the best estimate while accepting it may be wrong, which is a decision skill rather than a prediction skill.',
            d: 3,
        },
        {
            q: 'A regular tells you that your style "will never work at higher stakes." What is the confident response?',
            s: 'You have been winning steadily and an experienced player offers this unsolicited opinion between hands.',
            o: [
                'Change your style immediately, because an experienced player would not make such a comment without good reason',
                'Note the comment, evaluate it later against evidence, and keep playing your game now',
                'Argue with him at the table until he admits your style is fine, so the other players do not believe him',
                'Move up in stakes that night to prove him wrong while the comment is fresh',
            ],
            c: 1,
            e: 'An opinion is data of unknown quality, and the table is the wrong place to evaluate it. Confident players neither dismiss feedback nor let it rewrite their strategy in the moment; they file it for a calm review.',
            d: 2,
        },
        {
            q: 'How does over-confidence typically show up in a hand history?',
            s: 'A player believes he reads opponents very well and has been running hot for a month.',
            o: [
                'As an unusual number of folds, because over-confident players trust their reads to avoid pots',
                'As thin calls and big bluffs justified by reads that the review cannot support',
                'As rigidly balanced play because confidence reduces the need for opponent-specific deviations',
                'As smaller bet sizes because overconfidence expects calls from weaker ranges',
            ],
            c: 1,
            e: 'Over-confidence inflates the weight of weak evidence. In review it shows as decisions defended by "I just knew," with no observable basis, which is exactly what honest review is designed to catch.',
            d: 3,
        },
        {
            q: 'What is the best way to rebuild confidence after a run of failed reads?',
            s: 'Three hero calls in one week were all wrong, and you have stopped trusting your reads entirely.',
            o: [
                'Stop making reads for a month and play a purely mathematical style until the confidence returns on its own',
                'Review each read for the specific evidence behind it and keep the ones that were sound',
                'Make more hero calls immediately so that a successful one can restore the feeling',
                'Ask friends whether they think you are a good reader of opponents',
            ],
            c: 1,
            e: 'Three wrong reads may include two that were well founded and simply lost. Sorting the sound from the unsound rebuilds confidence on the right basis, while abandoning reads or forcing new ones both treat the feeling instead of the skill.',
            d: 3,
        },
        {
            q: 'Why is it valuable to say your read aloud, or write it, before acting?',
            s: 'A coach asks you to state exactly what you think the opponent has and why before every big decision.',
            o: [
                'Because opponents who overhear your read will be intimidated and play more honestly',
                'Because articulating the read exposes whether it rests on evidence or on a feeling',
                'Because writing slows you down enough that the opponent cannot take advantage of fast timing tells',
                'Because a written read can be shown to the floor if the hand becomes disputed later',
            ],
            c: 1,
            e: 'A read that cannot be put into words is usually a mood. Forcing it into a sentence tests it, and a read that survives the test deserves the confidence you place in it.',
            d: 2,
        },
        {
            q: 'What role does body language play in your own confidence at the table?',
            s: 'You notice you hunch and avoid eye contact whenever you make a big bet.',
            o: [
                'None; confidence is internal and posture is irrelevant to how you actually decide',
                'Posture feeds back into your state, so a deliberate stance supports the decision',
                'Hunching is correct, because it hides your reaction from opponents who watch for tells',
                'Posture matters only for bluffs, because value bets do not require confidence',
            ],
            c: 1,
            e: 'The body informs the mind about how the situation is going. A deliberately steady posture during big actions is not acting; it is a signal to yourself that the decision was made and stands.',
            d: 2,
        },
        {
            q: 'How should a player handle the moment of doubt that arrives after the chips are already in?',
            s: 'You made a well-reasoned bluff, and as the opponent tanks you are flooded with second thoughts.',
            o: [
                'Replay the decision immediately to find the flaw, because doubt this strong is usually correct',
                'Recognize the doubt as a normal response to risk and leave the decision where it stands',
                'Signal weakness deliberately, because the opponent will fold more often if you look worried',
                'Announce that you are bluffing as a reverse tell, since the opponent will not believe you',
            ],
            c: 1,
            e: 'Doubt after commitment is the mind reacting to exposure, not new information about the hand. The decision cannot be changed, and treating the doubt as evidence teaches you to distrust good decisions.',
            d: 3,
        },
        {
            q: 'What is the danger of building confidence on beating weak opponents only?',
            s: 'A player has a great win rate in soft home games and feels ready for anything.',
            o: [
                'There is no danger, because a win rate is a win rate regardless of who provides it',
                'The confidence may not survive stronger opposition because it has not been pressure-tested',
                'Weak opponents cannot be beaten consistently, so the win rate must be luck',
                'The player will lose his weak opponents to other players if he moves up',
            ],
            c: 1,
            e: 'Confidence earned in soft games is real but narrow. It says you can execute against players who do not push back, and the first table that pushes back reveals whether the skill or only the setting was responsible.',
            d: 3,
        },
        {
            q: 'How should you respond internally when a strong player calls your bluff and shows it to the table?',
            s: 'A respected regular picks off your river bluff and turns his hand over slowly for everyone to see.',
            o: [
                'Stop bluffing him for the rest of the session, because he has shown that he can read you',
                'Note what he saw, and remember that a picked-off bluff is a normal cost of a balanced strategy',
                'Bluff him again immediately to show the table that the call did not affect you',
                'Leave the table, because a player who shows a call is trying to embarrass you in front of the room',
            ],
            c: 1,
            e: 'Bluffs get called; that is part of their price. The confident response is curiosity about what he saw, not a change of strategy driven by embarrassment or a counter-bluff driven by pride.',
            d: 3,
        },
        {
            q: 'What is the relationship between preparation and confidence in a specific spot?',
            s: 'You feel far more confident three-betting from the blinds after a week of studying that exact situation.',
            o: [
                'Preparation creates false confidence, because studied spots rarely look the same at the table',
                'Preparation creates earned confidence: most of the decision was made before the hand',
                'Confidence in a spot should come only from experience at the table, rarely from study away from it',
                'Preparation removes the need for confidence, because a prepared player no longer feels anything',
            ],
            c: 1,
            e: 'Studying a spot moves most of the decision out of the pressured moment and into a calm one. What remains at the table is recognition and execution, and confidence in those is well founded.',
            d: 2,
        },
        {
            q: 'A player never bluffs because he "does not have the confidence to pull it off." What is the actual issue?',
            s: 'He knows several spots where a bluff is clearly profitable but always checks instead.',
            o: [
                'Bluffing requires a natural talent that some players simply do not have',
                'He is treating a feeling as a prerequisite for an action that only requires a plan',
                'His reads are not good enough to bluff, so checking is the correct decision for him',
                'He is right to wait, because confidence must exist before any bluff can be attempted',
            ],
            c: 1,
            e: 'The bluff needs a reason and a size, not a mood. Waiting to feel confident before acting reverses the order: confidence in bluffing is built by making planned bluffs, not required before the first one.',
            d: 3,
        },
        {
            q: 'How should confidence change when you sit down against players who are clearly better than you?',
            s: 'You are the weakest player at a tough table and know it.',
            o: [
                'It should disappear, because confidence against better players is a form of self-deception',
                'It should attach to your process and your ability to learn, not to the session result',
                'It should increase, because better players respect confidence and will avoid confronting you',
                'It should be faked convincingly, because the table will exploit any visible uncertainty',
            ],
            c: 1,
            e: 'Confidence does not have to mean expecting to win. Against better players it means trusting that you will make defensible decisions and take something useful away, which is a claim you can honestly support.',
            d: 3,
        },
        {
            q: 'What is a sound way to use a "correct decisions ledger" during a session?',
            s: 'You keep a private tally of decisions you are proud of, regardless of how the pots ended.',
            o: [
                'Consult it after every lost pot so that the loss is immediately offset by a reminder of good play',
                'Add to it during breaks and read it before sessions, so it shapes your baseline',
                'Show it to opponents who question your play so that they understand your standards',
                'Delete entries whenever the corresponding hand lost money, because losing hands do not belong in it',
            ],
            c: 1,
            e: 'The ledger is a long-run record of process, and it works best as a foundation rather than as a painkiller. Reading it before play sets the baseline; reaching for it after every loss turns it into another outcome reaction.',
            d: 3,
        },
        {
            q: 'What does false confidence usually sound like in a player\'s self-talk?',
            s: 'A coach listens to two students narrate their decisions and can tell which confidence is earned.',
            o: [
                '"I think he is weak here because his sizing matches his previous bluffs" said before the call',
                '"I tend to win these pots" or "he does not have it" asserted without hand-specific evidence',
                '"I am not sure, but the range analysis says call" said with visible discomfort',
                '"I will accept whatever happens" said after the chips have gone into the middle',
            ],
            c: 1,
            e: 'Earned confidence points at evidence in the hand; false confidence points at the self. "I always" and "he never" are statements about identity and habit, not about the cards, and they are how over-confidence announces itself.',
            d: 3,
        },
        {
            q: 'How does a player recover confidence after being outplayed for an entire session?',
            s: 'A stronger opponent adjusted to everything you did and took three buy-ins from you.',
            o: [
                'By avoiding that opponent until a winning session against softer players restores the feeling',
                'By studying the specific adjustments he made, which turns the loss into a lesson',
                'By playing a much softer game the next day so that the memory is replaced by a win',
                'By concluding that he was lucky, because nobody can outplay a solid player that badly',
            ],
            c: 1,
            e: 'Being outplayed is information about a gap, and confidence returns when the gap becomes specific and workable. Avoidance and softer games treat the feeling; studying the adjustments treats the cause.',
            d: 4,
        },
        {
            q: 'What is the mature response to realizing that a read you were confident in was based on a stereotype?',
            s: 'You assumed an older player was passive and were punished when he check-raised you as a bluff.',
            o: [
                'Conclude that reads based on appearance are usually wrong and rarely use them again',
                'Downgrade appearance to a weak prior and let observed behaviour override it quickly',
                'Assume the opposite stereotype, treating all older players as aggressive from now on',
                'Ignore the hand, because one check-raise does not disprove a stereotype that is usually right',
            ],
            c: 1,
            e: 'Appearance is a prior, and a prior should lose almost immediately to actual behaviour. The confident reader holds priors loosely and updates fast, which is different from both refusing priors and clinging to them.',
            d: 4,
        },
        {
            q: 'How should confidence in a read interact with pot odds?',
            s: 'You are fairly confident an opponent is bluffing, and the pot is offering you excellent odds to call.',
            o: [
                'The read replaces the odds; if the read says bluff, the price is irrelevant to the decision',
                'The read adjusts your estimate of his bluffing frequency; the odds set the threshold it must clear',
                'Let the pot odds override the read whenever the immediate price is profitable',
                'Confidence and odds cannot be combined, so the decision should be based on whichever feels stronger',
            ],
            c: 1,
            e: 'A read is a frequency estimate and the odds are a threshold. Confidence belongs in the estimate, not in place of the arithmetic, and a moderately confident read at a great price can be an easy call while the same read at a bad price is a fold.',
            d: 4,
        },
        {
            q: 'What is the most useful attitude toward a decision you are not confident about?',
            s: 'You face a genuinely close spot with no strong read and the analysis points slightly one way.',
            o: [
                'Delay acting until confidence arrives, because uncertain decisions are usually mistakes',
                'Act on the slight edge and accept that close decisions are decided by small margins',
                'Fold, because folding is usually the safe choice when confidence is missing',
                'Flip a mental coin, because a truly close decision cannot be improved by reasoning',
            ],
            c: 1,
            e: 'Close spots are close; the confident move is to take the slight edge without demanding the certainty that a close spot cannot provide. Waiting for confidence in a coin flip is waiting for something that never comes.',
            d: 3,
        },
        {
            q: 'What is the end state of confidence work for a serious player?',
            s: 'A student asks what confidence looks like once it is fully developed.',
            o: [
                'Rarely feeling doubt at the table even in high-pressure spots',
                'Feeling warranted doubt and acting on the best estimate anyway',
                'Being certain of every read before acting on it',
                'Winning often enough that confidence rarely needs to be maintained',
            ],
            c: 1,
            e: 'Doubt is information about uncertainty, and uncertainty is permanent in poker. Mature confidence is the ability to act well in its presence, which is different from and more durable than its absence.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-009: FEAR ERASER — Bold decision making
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-009': [
        {
            q: 'What is the most common way fear disguises itself in a hand history?',
            s: 'A coach reviews a student\'s database and finds no wild plays, yet calls the game "fear-soaked."',
            o: [
                'Obvious panic folds with strong hands face-up',
                'A thousand small surrenders',
                'Excessive bluffing in bad spots',
                'Playing too many tables at once',
            ],
            c: 1,
            e: 'Fear rarely produces dramatic errors; it shaves EV quietly by always selecting the lowest-variance branch of close decisions. Because each spot looks "reasonable," only aggregate statistics like aggression frequency and showdown lines reveal the pattern.',
            d: 3,
        },
        {
            q: 'You identify a perfect bluff spot but think "if this fails, I will feel stupid." Which fear is operating and what is the counter?',
            s: 'Villain\'s line caps his range on a scare-card river and your hand blocks his few calls.',
            o: [
                'Fear of losing money; counter by betting smaller',
                'Fear of embarrassment; judge the bluff by decision quality, not outcome',
                'Fear of failure; reduce bluff frequency until confidence returns',
                'Fear of success; counter with visualization of winning',
            ],
            c: 1,
            e: 'The imagined audience reaction, not the chips, is doing the frightening, which is ego protection masquerading as prudence. Since opponents see your cards only when the play fails, ego systematically vetoes exactly the aggressive plays your strategy needs.',
            d: 3,
            m: { tiltLevel: 'Low', emotionalState: 'Hesitant', triggerType: 'Bluff Opportunity' },
        },
        {
            q: 'Why does a strategy of "never bluffing to avoid risk" actually increase risk to your win rate?',
            s: 'A cautious player is proud he "never gets caught bluffing."',
            o: [
                'It does not; bluff-free poker is the safest winning style',
                'Opponents can fold to his bets and attack his checks with impunity',
                'Bluffing is only needed in tournaments',
                'Bluffing becomes unnecessary against opponents who already call too wide',
            ],
            c: 1,
            e: 'A range that bets only with strong hands lets observant opponents play perfectly against it, folding all worse and continuing all better. The certain, continuous leak of being exploitable dwarfs the occasional visible loss of a failed bluff; avoiding one kind of pain purchases a larger hidden one.',
            d: 2,
        },
        {
            q: 'What is the best training method for a player who knows the right aggressive plays but freezes when executing them?',
            s: 'In review he instantly identifies the check-raise bluffs he should have made live.',
            o: [
                'More theory study until freezing stops on its own',
                'Use graduated exposure through progressively larger approved bluffs',
                'Force the biggest possible bluff at his highest stake immediately',
                'Accept a passive style as his natural personality',
            ],
            c: 1,
            e: 'The gap between knowing and doing is an emotional barrier, and emotional barriers respond to repeated safe exposure, not to more knowledge. Starting where mistakes are cheap lets the nervous system learn the play is survivable, after which boldness scales with familiarity.',
            d: 4,
        },
        {
            q: 'How should you evaluate a big hero fold you made purely because "losing that pot would have felt terrible"?',
            s: 'Facing a river shove with a strong bluff-catcher and a pot-odds price your analysis said was clearly a call, you folded to avoid the pain.',
            o: [
                'A good fold; comfort has value beyond EV',
                'A fear-driven error',
                'Automatically correct because folding cannot lose money',
                'Unratable without seeing villain\'s cards',
            ],
            c: 1,
            e: 'Folding never shows an immediate loss, which makes it the perfect hiding place for fear; the cost appears only as forfeited pots across time. When "how losing would feel" replaces "what beats me and at what frequency," the fold button has become an emotional shelter rather than a strategic tool.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Avoidant', triggerType: 'Big River Decision' },
        },
        {
            q: 'What role does a pre-committed plan ("if the flush misses, I jam") play in overcoming in-the-moment fear?',
            s: 'A player plans a river jam on brick cards while betting the turn, then chickens out when the brick arrives.',
            o: [
                'Plans are pointless because rivers usually change things',
                'Deciding during low emotion binds your future self',
                'Plans should be abandoned whenever fear appears, since fear is information',
                'The plan failed because it was not announced to the table',
            ],
            c: 1,
            e: 'The turn version of you had full reasoning capacity and no adrenaline; the river version has the opposite. Unless the river brought real new information, deviating from the plan means the decision was re-made by fear, and each capitulation trains the flinch deeper.',
            d: 3,
        },
        {
            q: 'A player fears the "big confrontation" with the table\'s aggressive chip leader and keeps dodging pots against him. What is the strategic and mental cost?',
            s: 'He folds playable hands whenever the big stack has position, admitting he "does not want that battle."',
            o: [
                'None; avoiding the strongest player is pure prudence',
                'He cedes range EV and rehearses the belief that he cannot compete',
                'The cost is only social, not monetary',
                'It is correct as long as he wins pots elsewhere',
            ],
            c: 1,
            e: 'Systematic avoidance is visible and exploitable, and aggressive players escalate against opponents who reliably yield. Internally, every dodge is a repetition of "I cannot handle this," building the fear it was meant to manage; measured engagement in solid spots reverses both spirals.',
            d: 4,
            m: { tiltLevel: 'Medium', emotionalState: 'Intimidated', triggerType: 'Aggressive Opponent' },
        },
        {
            q: 'Which reframe most accurately describes the risk of a well-chosen bluff?',
            s: 'A student calls bluffing "gambling" and value betting "real poker."',
            o: [
                'Bluffing is gambling; the label is accurate',
                'A well-chosen bluff is a calculated investment',
                'Bluffs are riskier than value bets in every situation',
                'Bluffing is only justified when you are losing',
            ],
            c: 1,
            e: 'A pot-sized bluff profits if opponents fold more than half the time, a threshold routinely exceeded in capped-range spots; that is arithmetic, not gambling. Framing bluffs as investments with known break-even points strips away the moral drama that fear attaches to them.',
            d: 2,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the most useful working definition of fear at the poker table?',
            s: 'A student wants to recognize fear when it arrives rather than only in review.',
            o: [
                'Any feeling of discomfort during a hand, including the ordinary tension of a big pot',
                'A pull toward the lower-variance action beyond what the expectation justifies',
                'The physical sensation of a racing heart, which is the clearest marker of fear',
                'A refusal to play any hand that could lose a full stack in a single pot',
            ],
            c: 1,
            e: 'Fear is recognizable by its direction: it always argues for the action that risks less, regardless of what the equity says. Defining it this way lets you spot it in a decision rather than in a feeling.',
            d: 1,
        },
        {
            q: 'Why do many players fold too often in spots where calling is correct?',
            s: 'A review shows a player folding to river bets far more than his opponents\' bluffing frequencies justify.',
            o: [
                'Because folding is mathematically superior in most river spots, and the review is using the wrong baseline',
                'Because losing a called pot is felt more sharply than folding the best hand, so the fold feels safer',
                'Because low bluff frequencies make a conservative folding strategy safer than the pot odds suggest',
                'Because calling requires reading the opponent, which most players cannot do accurately',
            ],
            c: 1,
            e: 'A lost call is a visible, painful event; a wrongly folded winner is invisible and painless. Fear exploits that asymmetry, which is why over-folding is the most common expression of fear in hand histories.',
            d: 2,
        },
        {
            q: 'How should you prepare for a bluff you know you will be afraid to execute?',
            s: 'You have identified a river shove that is clearly profitable but makes your stomach drop every time you imagine it.',
            o: [
                'Avoid the spot, because a bluff that produces fear is a sign that the analysis is wrong',
                'Decide the exact conditions and sizing in advance so the moment is only execution',
                'Wait until the fear passes on its own before attempting the bluff for the first time',
                'Make the bluff for a smaller size so that losing it will not hurt as much',
            ],
            c: 1,
            e: 'Fear peaks at the moment of choice, so remove the choice from that moment. A bluff planned in detail beforehand becomes a matter of recognizing the conditions and following through, which fear finds much harder to interrupt.',
            d: 2,
        },
        {
            q: 'What is the difference between risk aversion and fear?',
            s: 'A coach says he wants his students to be neither fearful nor reckless.',
            o: [
                'They are the same thing described with different words, and both should be eliminated',
                'Risk aversion is a preference about variance; fear distorts the estimate of a play\'s worth',
                'Risk aversion is a beginner\'s trait and fear is what experienced players feel in big pots',
                'Fear is rational and risk aversion is irrational, which is why coaches try to remove risk aversion',
            ],
            c: 1,
            e: 'A player can prefer lower variance for bankroll reasons and still see every play clearly. Fear is different: it makes the aggressive play look worse than it is, so the problem is in the perception rather than in the preference.',
            d: 3,
        },
        {
            q: 'You feel afraid to raise a strong hand for value because "he might have the nuts." What is happening?',
            s: 'You hold a very strong hand on the river against one opponent and feel an urge to just call.',
            o: [
                'You have correctly identified that the opponent has the nuts, and calling is the right play',
                'Fear has made the worst case feel like the likely case despite his range',
                'Strong hands should usually be played passively on the river to induce bluffs from weak opponents',
                'You are correctly protecting your stack, because raising can only lose against a player who calls',
            ],
            c: 1,
            e: 'The nuts is one hand in a range full of hands that pay a raise. Fear works by making the worst outcome vivid and the common outcomes invisible, and naming that distortion lets the range analysis back in.',
            d: 2,
        },
        {
            q: 'How does fear disguise itself as patience?',
            s: 'A player describes himself as disciplined, but review shows he avoids every marginal aggressive spot.',
            o: [
                'It does not; patience and fear are opposites and cannot be confused by a careful player',
                'By relabelling avoided aggression as waiting for a better spot that keeps receding',
                'By slowing every decision so opponents mistake anxiety for deliberate patience',
                'By causing the player to play far more hands, which he then describes as being patient',
            ],
            c: 1,
            e: 'Patience declines bad spots; fear declines uncomfortable ones and borrows the vocabulary of patience to justify it. The test is whether the "better spot" actually arrives and gets taken, or whether it keeps receding.',
            d: 3,
        },
        {
            q: 'What does the combined opportunity-and-result review support?',
            s: 'Across 200 range-reviewed river opportunities with comparable sizings, you bluff only 20 percent of approved candidates, mostly the strongest blockers, and those bets are rarely called.',
            o: [
                'Every called bluff is a mistake, so remove bluffs from those reviewed spots',
                'You are underbluffing those reviewed spots; add missed range-approved bluffs',
                'Assume the pool under-calls and expand river bluffing before checking the specific ranges',
                'The call rate alone proves fear is gone, so no opportunity review is needed',
            ],
            c: 1,
            e: 'The reviewed opportunities supply the missing denominator: the player skips four out of five approved candidates and chooses only the safest blockers. The low call rate supports the same diagnosis, so the correction is to add the missed, range-supported bluffs rather than generalize from results alone.',
            d: 3,
        },
        {
            q: 'What should you do when you notice fear only after the hand is over?',
            s: 'In review you realize you checked back a river where a bet was clearly correct, and you remember feeling nervous.',
            o: [
                'Nothing, because a mistake noticed after the fact cannot be corrected and dwelling on it causes tilt',
                'Record the trigger and the feeling so that the same spot can be recognized live next time',
                'Punish yourself by betting the next similar spot regardless of whether it is correct',
                'Conclude that the check was right after all, because the nervousness was probably a read',
            ],
            c: 1,
            e: 'Late recognition is still recognition, and each documented episode moves the detection earlier. Fear that has been named in review is far easier to catch in the moment the next time the same spot arrives.',
            d: 2,
        },
        {
            q: 'Why is a defined bankroll one of the most effective tools against fear?',
            s: 'A player becomes visibly braver after moving his game down to a stake his roll comfortably supports.',
            o: [
                'Because playing lower stakes makes opponents easier to bluff, which produces more successful aggression',
                'Because a properly sized roll makes any single pot survivable, which removes the real basis for fear',
                'Because a smaller game requires less skill, so the player feels superior and acts accordingly',
                'Because bankroll rules are a superstition that works only by making the player believe he is protected',
            ],
            c: 1,
            e: 'Some fear is a sensible response to genuine danger, and playing over your roll is genuine danger. When no single pot can hurt you, the remaining fear has no foundation, which makes it far easier to override.',
            d: 2,
        },
        {
            q: 'How should you interpret fear that appears only against one specific opponent?',
            s: 'You play boldly against everyone except the aggressive regular in seat three.',
            o: [
                'As accurate caution, because a player who inspires fear is probably too good to play pots against',
                'As a signal that his aggression has taught you to avoid him, which is its purpose',
                'As a personal weakness that has nothing to do with him and should be ignored',
                'As proof that you should leave any table where he is seated',
            ],
            c: 1,
            e: 'An aggressive player profits when opponents shrink from him, and the shrinking feels like prudence from the inside. Recognizing the fear as his exploitation of you is the first step to responding with a plan rather than with avoidance.',
            d: 3,
        },
        {
            q: 'What is the role of small, deliberate exposures in reducing fear over time?',
            s: 'A coach assigns you to make one planned river bluff per session for a month.',
            o: [
                'They are pointless, because fear can only be removed by understanding the mathematics fully',
                'They build tolerance through repeated survivable experience',
                'They increase fear, because each bluff that fails makes the next one harder to attempt',
                'They work only if every bluff succeeds, which is why the coach chooses easy spots',
            ],
            c: 1,
            e: 'Fear shrinks through experience, not through argument. One planned bluff a session is enough exposure to teach the nervous system that the outcome is survivable either way, and that lesson is what eventually makes the action ordinary.',
            d: 3,
        },
        {
            q: 'How does fear affect bet sizing?',
            s: 'A player\'s value bets are consistently smaller than the pot and the hand strength would justify.',
            o: [
                'It has no effect, because sizing is determined by the board texture rather than by emotion',
                'It shrinks bets toward sizes that feel safe, trading value for a smaller loss when called',
                'It enlarges bets, because frightened players try to end the hand quickly with a big bet',
                'It makes sizing random, which is actually beneficial because it is harder to read',
            ],
            c: 1,
            e: 'A smaller bet loses less when it runs into a better hand, and fear prices that comfort into every sizing decision. The cost is invisible in any single hand and enormous over a career of under-bet value hands.',
            d: 3,
        },
        {
            q: 'What is the correct interpretation of the phrase "scared money does not make money"?',
            s: 'A student asks whether the saying means he should play more recklessly.',
            o: [
                'It means cautious players surrender too much EV, so a generally aggressive style is enough to correct it',
                'It means that money a player cannot afford to lose produces fear-driven decisions',
                'It means poker funds should be treated as already spent, so detailed bankroll tracking matters less',
                'It means that opponents can smell fear, so a scared player should bluff more to hide it',
            ],
            c: 1,
            e: 'The saying is about the source of fear, not a call to recklessness. Money you cannot afford to lose produces decisions aimed at protecting it, and the remedy is to play with money whose loss you have already accepted.',
            d: 2,
        },
        {
            q: 'Why do players sometimes feel more fear in a small pot against a strong player than in a big pot against a weak one?',
            s: 'You notice you are tense in a 20 big blind pot against a professional and relaxed in a 200 big blind pot against a beginner.',
            o: [
                'Because the size of the pot has no bearing on fear at all, and only the opponent matters',
                'Because fear responds to the threat of being outplayed as much as to money',
                'Because small pots are more important than big pots in a strong player\'s strategy',
                'Because professionals cheat more often, and the fear is a correct response to that risk',
            ],
            c: 1,
            e: 'Fear is not only about chips; it is also about the threat of looking foolish or being outmatched. Recognizing that social fear lets you separate it from the actual equity of the spot, which does not care who is across the table.',
            d: 4,
        },
        {
            q: 'What is the danger of "fearless" play as an identity?',
            s: 'A player prides himself on never backing down and calls it his greatest strength.',
            o: [
                'There is no danger, because fearlessness is the goal of all mental game work',
                'It can become a refusal to fold, which is recklessness wearing courage\'s clothes',
                'It makes the player predictable, because fearless players usually bet the same size',
                'It is dangerous only in tournaments, where survival matters more than aggression',
            ],
            c: 1,
            e: 'The goal is accurate decisions, not the absence of fear as a personality trait. A player who cannot fold because folding feels like backing down has replaced one distortion with another.',
            d: 3,
        },
        {
            q: 'How should the fear of embarrassment be handled in a live game?',
            s: 'You avoid a profitable bluff mainly because you can picture the table laughing if it gets called.',
            o: [
                'Give in to it, because table image matters and a failed bluff genuinely damages your reputation',
                'Recognize that the table\'s opinion has no equity and a called bluff is a normal cost',
                'Bluff only online, where the table cannot see your face when the bluff fails',
                'Explain your bluff to the table if it fails, so that they understand it was a good play',
            ],
            c: 1,
            e: 'The imagined laughter is a social cost that does not appear in the pot. Bluffs that get called are part of any strategy that bluffs enough, and a player who avoids them to protect his image is paying real money for an imaginary asset.',
            d: 3,
        },
        {
            q: 'What is the relationship between fear and tunnel vision in a hand?',
            s: 'Under pressure you notice you can only think about the one hand that beats you.',
            o: [
                'There is no relationship; tunnel vision is caused by fatigue and fear is caused by money',
                'Fear narrows attention onto the threat, so the rest of the range disappears',
                'Tunnel vision is helpful under fear, because it focuses the mind on what matters most',
                'Fear widens attention, which is why frightened players consider too many possibilities',
            ],
            c: 1,
            e: 'A threatened mind fixes on the threat. In poker that means the one hand that beats you fills the whole screen while the many hands you beat vanish, which is why fear so reliably produces folds and checks.',
            d: 3,
        },
        {
            q: 'How can a written "if-then" plan reduce fear in a specific recurring spot?',
            s: 'You write: "If the flush draw misses and he checks, I bet three quarters of the pot."',
            o: [
                'It cannot, because plans made away from the table rarely apply to the actual situation',
                'It moves the decision to a calm moment; the pressured moment only matches the condition',
                'It removes the need to think at all, which is dangerous because opponents will notice the pattern',
                'It works only for value bets, because bluffs require a feel for the moment that cannot be planned',
            ],
            c: 1,
            e: 'Fear attacks the moment of choice. An if-then plan makes the choice in advance and turns the pressured moment into a matching exercise, which leaves fear with much less to grip.',
            d: 2,
        },
        {
            q: 'What should a player conclude when a bold play he was afraid of works perfectly?',
            s: 'You made the river shove you had been dreading and the opponent folded instantly.',
            o: [
                'That successful exposure proves this class of fear has largely been resolved',
                'That the plan held under pressure, which matters more than the result',
                'That this exact shove should now be made in every similar spot regardless of the opponent',
                'That the opponent was weak, which is the only lesson a folded bluff can teach',
            ],
            c: 1,
            e: 'One fold does not validate the play any more than one call would refute it. What deserves credit is the execution under fear, because that is the skill being built and the outcome would have been the same skill either way.',
            d: 3,
        },
        {
            q: 'Why does fear often increase after a player moves up in stakes even when his bankroll is adequate?',
            s: 'A well-rolled player becomes noticeably more passive at the new stake for the first few weeks.',
            o: [
                'Because the new opponents are usually much better, and passivity is the correct adjustment',
                'Because the amounts are unfamiliar, so the same decisions carry new weight until they normalize',
                'Because bankroll rules are wrong and the player is actually under-rolled for the new stake',
                'Because moving up is a mistake for most players, and the fear is a correct warning to move back down',
            ],
            c: 1,
            e: 'Familiarity is a large part of comfort, and a new stake is unfamiliar even when it is affordable. The passivity fades as the amounts become ordinary, and knowing that in advance prevents a temporary feeling from becoming a permanent style.',
            d: 3,
        },
        {
            q: 'What is the mature relationship between fear and courage in poker?',
            s: 'A student asks whether the goal is to stop feeling fear entirely.',
            o: [
                'Treat fear as evidence that preparation is incomplete once variance has been accepted',
                'Courage means acting correctly while fear is present; eliminating fear is not the goal',
                'Expect enough technical preparation to make fear negligible in familiar situations',
                'No; fear should be amplified, because frightened players are more careful and careful players win',
            ],
            c: 1,
            e: 'Fear is a normal response to risk and will keep appearing as long as the stakes matter. The skill is not its removal but its containment: making the right play with the fear present, which becomes easier every time it is done.',
            d: 4,
        },
        {
            q: 'How should you review a session specifically for fear?',
            s: 'You want to find the fear-driven decisions in a session that had no obvious disasters.',
            o: [
                'Look for the biggest pots lost, because fear usually shows up where the most money changed hands',
                'Look for the passive lines taken in spots where you would recommend aggression to a student',
                'Look for hands where you felt nervous, because feelings are the best available record of fear',
                'Look for bluffs that were called, because each one shows a moment where fear should have stopped you',
            ],
            c: 1,
            e: 'Fear hides in quiet decisions: the check instead of the bet, the call instead of the raise, the fold instead of the call. Asking what you would tell a student in each spot strips away the comfort of the passive line and exposes where fear chose.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-010: EGO KILLER — Humble learning
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-010': [
        {
            q: 'A weaker player at your table makes a suggestion about a hand you played. What is the ego-free response?',
            s: 'A recreational player you consider far below you says your turn sizing looked too small, and your instinct is to dismiss him instantly.',
            o: [
                'Dismiss it; considering advice from weaker players undermines your authority',
                'Evaluate the idea on its merits later',
                'Immediately agree to be polite, then ignore it',
                'Explain in detail why he is unqualified to comment',
            ],
            c: 1,
            e: 'Ideas are true or false independent of their source, and ego\'s job is to protect status by filtering input, which quietly starves your learning. A brief, honest evaluation costs minutes; a habit of source-based dismissal costs every insight that arrives in low-status packaging.',
            d: 2,
        },
        {
            q: 'What is the surest sign that ego rather than analysis is driving a player\'s study routine?',
            s: 'A regular spends hours reviewing hands he won with brilliant plays and rarely opens the sessions where he lost big.',
            o: [
                'He uses a solver in his reviews',
                'He selects reviews that confirm his greatness',
                'He studies alone instead of in a group',
                'He reviews more than one hour per week',
            ],
            c: 1,
            e: 'Study driven by learning goes where the errors are; study driven by ego goes where the applause is. The losing sessions he avoids contain precisely the information that would improve him, which is why they feel so aversive to open.',
            d: 2,
        },
        {
            q: 'How does the fixed versus growth mindset distinction apply to being shown a major leak in your game?',
            s: 'A coach demonstrates that a player\'s cherished river overbet strategy has been burning money for a year.',
            o: [
                'Fixed mindset accepts the evidence; growth mindset defends the strategy',
                'Fixed mindset defends identity; growth mindset uses the leak to improve',
                'Mindset research does not apply to gambling games',
                'Both mindsets respond identically to concrete evidence',
            ],
            c: 1,
            e: 'A fixed mindset treats ability as identity, so evidence of a leak becomes an attack to repel with rationalization. A growth mindset treats ability as buildable, making the same evidence a map to the next gain; over years this single difference compounds into enormous skill gaps.',
            d: 3,
        },
        {
            q: 'You realize mid-discussion that the hand analysis you have been arguing for is wrong. What does strong mental game look like?',
            s: 'In a study group you defended a call for ten minutes before a range breakdown showed it clearly burns money.',
            o: [
                'Keep defending the original view because conceding too quickly weakens future feedback',
                'Say plainly that you were wrong and update the model',
                'Go silent and change the subject',
                'Concede publicly but privately keep playing it your way',
            ],
            c: 1,
            e: 'The purpose of analysis is accuracy, not victory, and visible updating is what makes a study group worth having. Players who cannot lose arguments gracefully soon stop being offered honest feedback at all, which is a quiet catastrophe for their development.',
            d: 2,
        },
        {
            q: 'Why is "I already know that" one of the most expensive sentences in poker improvement?',
            s: 'A student skips a fundamentals module because the topics look familiar.',
            o: [
                'It is not expensive; avoiding redundant material is efficient',
                'Familiarity is not mastery',
                'The sentence is only a problem for beginners',
                'It is expensive only if said aloud to a coach',
            ],
            c: 1,
            e: 'The fluency illusion makes recognized material feel mastered, while execution under fatigue and pressure is a different, trainable capacity. Elite performers in every field re-drill fundamentals precisely because knowing-about and being-able-to diverge without maintenance.',
            d: 3,
        },
        {
            q: 'A player refuses to move down in stakes during an extended downswing because "that is where fish play, and I am beyond that." What is the diagnosis?',
            s: 'His bankroll has fallen below any sensible requirement for his current stake.',
            o: [
                'Sound reasoning; moving down damages skills',
                'Ego-driven identity protection overriding bankroll math',
                'Correct, because downswings end faster at higher stakes',
                'A scheduling problem, not a psychological one',
            ],
            c: 1,
            e: 'When stake level becomes identity, moving down feels like demotion of the self rather than routine risk management. The bankroll does not care about image; players who cannot separate worth from stakes routinely convert survivable downswings into busted rolls.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Prideful', triggerType: 'Downswing' },
        },
        {
            q: 'What is the learning cost of always blaming losses on variance?',
            s: 'A player\'s post-session summary is "ran bad again" for the tenth straight losing week.',
            o: [
                'None; attributing losses to variance protects confidence, which is paramount',
                'It shields mistakes from review, so real leaks remain uncorrected',
                'The cost is only reputational among peers',
                'Variance-blame is usually accurate after any losing week',
            ],
            c: 1,
            e: 'Variance is real, but using it as the universal explanation means no loss ever triggers investigation. The honest protocol reviews every significant losing stretch for decision errors first and grants the variance verdict only after the process audit comes back clean.',
            d: 3,
        },
        {
            q: 'How should a strong player relate to coaching and feedback after reaching a winning level?',
            s: 'A solid mid-stakes winner wonders whether outside input still matters.',
            o: [
                'After sustained results, replace outside feedback with private hand review',
                'Keep seeking outside feedback because winning does not reveal blind spots',
                'Feedback is useful only during downswings',
                'Only coaches at least two stakes higher can say anything useful',
            ],
            c: 1,
            e: 'Improvement science is consistent across domains: the best performers consume the most feedback, not the least, because self-assessment degrades exactly where habits feel most natural. Winning is compatible with large hidden leaks, and only outside observation finds them before opponents do.',
            d: 4,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the clearest sign that ego is present in a hand review?',
            s: 'You are going through a session with a study partner and notice how you respond to his questions.',
            o: [
                'You take longer than usual on each hand, because ego makes players more thorough in review',
                'You defend a decision before understanding the objection to it',
                'You agree with every criticism immediately, because ego makes players eager to please',
                'You skip the hands you won, because ego only cares about the hands that lost',
            ],
            c: 1,
            e: 'Ego protects the self before it examines the play. Defending first and understanding second is its signature, and catching that reflex is the beginning of a review that can actually change anything.',
            d: 1,
        },
        {
            q: 'How should a winning player respond to discovering that a weaker player has found a leak in his game?',
            s: 'A player you consider a fish points out that you always check back the turn with medium hands.',
            o: [
                'Dismiss the observation, because a losing player cannot have found something a winning player missed',
                'Check the observation against your hand histories, regardless of who made it',
                'Change the pattern immediately without checking, because an opponent now knows about it',
                'Explain to him why the pattern is correct, so that he does not try to exploit it',
            ],
            c: 1,
            e: 'The truth of an observation does not depend on the results of the person making it. A weaker player can still see a pattern clearly, and the only question that matters is whether the pattern is really there.',
            d: 2,
        },
        {
            q: 'Why is "I would have won that pot if I played it differently" a warning sign in self-review?',
            s: 'You notice you say this about losing hands but almost never about winning ones.',
            o: [
                'Because counterfactual lines belong in solver study, not in a mental-game review',
                'Because it applies review only where the result hurt, which protects the ego',
                'Because it shows too much humility, and humble players lack the confidence to win',
                'Because it means you are studying too many hands, which is a common cause of burnout',
            ],
            c: 1,
            e: 'An honest reviewer asks the same question of every hand. Asking it only after losses turns study into a search for a version of events where you were not at fault, which is comfort dressed up as analysis.',
            d: 2,
        },
        {
            q: 'What is the ego-free response to being called a bad player by an opponent after a hand?',
            s: 'An opponent lost a pot to you and loudly tells the table that you played it terribly.',
            o: [
                'Correct him in detail, because letting the comment stand damages your reputation at the table',
                'Say nothing and let him believe it, since his opinion of you costs you nothing',
                'Show him your hand history later to prove that the play was correct',
                'Play more carefully against him for the rest of the session, in case he is right',
            ],
            c: 1,
            e: 'An opponent who thinks you are bad will pay you off more often, and correcting him gives that away for nothing but pride. The comment has no equity; the image it creates does.',
            d: 1,
        },
        {
            q: 'How does ego typically interfere with moving down in stakes when the bankroll requires it?',
            s: 'A player\'s roll has shrunk to a level where his usual game is too big, but he keeps playing it.',
            o: [
                'Ego makes the player move down too early, out of fear of what a further loss would mean',
                'Ego attaches identity to the stake, so moving down feels like a statement about who he is',
                'Ego has no role; players stay in big games only because of the money available there',
                'Ego makes players move down and then play badly at the lower stake to prove they belong higher',
            ],
            c: 1,
            e: 'When the stake becomes part of a player\'s identity, the bankroll rule stops being a rule about money and becomes a threat to self-image. Separating who you are from where you play is what makes the move down a simple decision.',
            d: 2,
        },
        {
            q: 'What is the difference between studying to improve and studying to feel smart?',
            s: 'A player spends hours on solver outputs for exotic spots he almost never faces.',
            o: [
                'There is no difference, because all study improves a player eventually',
                'Improvement study targets your largest leaks; ego study targets what feels impressive',
                'Ego study is more effective, because players work harder on topics they find impressive',
                'Improvement study is only for beginners, since experienced players have no large leaks left',
            ],
            c: 1,
            e: 'The highest-value study is usually the least glamorous: the common spots where your mistakes cluster. Ego prefers the rare and difficult because mastering them feels like status, even when they never appear at the table.',
            d: 3,
        },
        {
            q: 'How should you respond internally when a coach tells you that a play you were proud of is a mistake?',
            s: 'You brought a hand to a lesson expecting praise and received a correction instead.',
            o: [
                'Argue the point, because a play you were proud of deserves a full defence before it is abandoned',
                'Notice the sting, set it aside, and try to understand the correction on its merits',
                'Accept the correction without understanding it, because the coach knows better',
                'Stop bringing hands you are proud of, so that the lessons focus only on obvious mistakes',
            ],
            c: 1,
            e: 'The sting is ego reacting to the loss of a story about yourself. It is real and does not need to be suppressed, but the correction has to be evaluated on its reasoning, which the sting will try to prevent.',
            d: 2,
        },
        {
            q: 'What is the ego cost of always attributing wins to skill and losses to luck?',
            s: 'A player\'s session notes credit every winning session to his play and every losing one to the cards.',
            o: [
                'There is no cost, because this pattern protects confidence and confident players win more',
                'The player loses access to feedback in both directions, so the game stops improving',
                'The cost is purely social, because other players find the attitude annoying',
                'The pattern is correct, because skill produces wins and luck produces losses',
            ],
            c: 1,
            e: 'Learning requires seeing when you played well and lost and when you played badly and won. A narrative that assigns every good result to you and every bad one to the deck erases exactly the cases that teach the most.',
            d: 3,
        },
        {
            q: 'Why is it valuable to say "I do not know" during a hand discussion?',
            s: 'A study group is debating a river spot and you genuinely have no idea what is correct.',
            o: [
                'It is not valuable; a serious player should usually have an opinion ready to defend',
                'It keeps the discussion honest and lets you learn instead of defending a guess',
                'It is valuable only if you are the weakest player in the group',
                'It lets you avoid the work of thinking about a difficult spot',
            ],
            c: 1,
            e: 'A guess defended as a conclusion blocks the very information you need. Admitting uncertainty invites the reasoning of others and leaves you free to update, which is how difficult spots actually get understood.',
            d: 2,
        },
        {
            q: 'How does ego affect a player\'s willingness to fold in a big pot?',
            s: 'A player calls a river bet he knows he is beaten by because "I am not getting bluffed off this hand."',
            o: [
                'Ego makes folding easier, because a proud player does not want to be seen paying off a bluff',
                'Ego reframes the fold as a defeat, so the player pays to avoid the feeling of being beaten',
                'Ego has no effect on folding decisions, which are purely mathematical',
                'Ego makes players fold too often, because a proud player cannot bear to lose a called pot',
            ],
            c: 1,
            e: 'The fold was correct, but ego turned it into a contest about who backs down. Paying to protect that image is one of the most expensive habits in poker, and it is invisible to the player because it feels like strength.',
            d: 3,
        },
        {
            q: 'What is the mature way to hold a strong opinion about a hand?',
            s: 'You are confident about a line and a respected player disagrees.',
            o: [
                'Hold it firmly and refuse to reconsider, because changing your mind under pressure is weakness',
                'Hold it firmly and remain willing to change it if better reasoning appears',
                'Abandon it immediately, because a respected player is more likely to be right than you are',
                'State it tentatively and withdraw it as soon as anyone challenges the line',
            ],
            c: 1,
            e: 'Strong opinions and open minds are not in conflict. A view held firmly on its reasoning can be surrendered to better reasoning without any loss, because the goal was never to be right; it was to find what is right.',
            d: 3,
        },
        {
            q: 'How should a player treat compliments about his game?',
            s: 'Several opponents have told you this week that you are the best player at the table.',
            o: [
                'Believe them fully, because opponents have the clearest view of how you play',
                'Enjoy the comment briefly and keep evaluating your play by your own review',
                'Reject the compliment out loud, because accepting praise is a form of ego',
                'Use the compliments as evidence that it is time to move up in stakes',
            ],
            c: 1,
            e: 'Praise is pleasant and carries almost no information. Opponents see a fraction of your decisions and none of your reasoning, so the standard that matters remains the one you apply to yourself in review.',
            d: 2,
        },
        {
            q: 'Why do players with strong egos often plateau at a certain level?',
            s: 'A once-improving player has posted the same win rate for three years and cannot understand why.',
            o: [
                'Because strong egos attract better opponents who deliberately target them',
                'Because improvement requires admitting error, which the ego forbids',
                'Because they study too much and lose the natural feel that made them good',
                'Because plateaus are random and have nothing to do with a player\'s attitude',
            ],
            c: 1,
            e: 'Every improvement begins with a mistake seen clearly. A player who cannot afford to be wrong has closed the only door through which improvement enters, and the plateau is simply what that looks like over time.',
            d: 3,
        },
        {
            q: 'What is the right way to compare yourself with other players?',
            s: 'You find yourself measuring your progress against a friend who started at the same time and is now playing higher.',
            o: [
                'Avoid all comparison, because comparing yourself with anyone is a sign of ego',
                'Use others for ideas and standards; measure progress against your own past',
                'Compete directly with him, because rivalry is the strongest motivation available',
                'Compare results only, because results are the only objective measure of poker skill',
            ],
            c: 1,
            e: 'Other players show what is possible and how it is done, which is useful. Ranking yourself against them turns their success into your failure, and the only comparison that measures improvement is with your own earlier self.',
            d: 3,
        },
        {
            q: 'How should you handle discovering that a fundamental part of your strategy has been wrong for years?',
            s: 'A new study tool shows that a preflop habit you were sure of has been costing you money since you started.',
            o: [
                'Reject the tool, because a strategy that has been profitable for years cannot have been wrong',
                'Verify the finding, then be glad the leak was found rather than mourning the years',
                'Conclude that everything you know is wrong and rebuild your game from nothing',
                'Keep the habit, because changing a long-standing strategy causes more mistakes than it prevents',
            ],
            c: 1,
            e: 'The years cannot be recovered, but the future can be improved from today. Ego wants to defend the past or collapse entirely; the useful response is to verify, correct, and move on without a verdict on yourself.',
            d: 3,
        },
        {
            q: 'What does it mean to separate the play from the player in a discussion?',
            s: 'A study group has a rule that criticism must be about decisions, never about people.',
            o: [
                'It means being polite enough that nobody\'s feelings are hurt, even if the analysis suffers',
                'It means judging the decision on its merits with no verdict on the person',
                'It means criticizing only anonymous hands so that no one knows whose play is being discussed',
                'Soften every criticism until the player feels no personal challenge',
            ],
            c: 1,
            e: 'A decision can be bad without the player being bad, and keeping the two apart is what makes honest criticism survivable. The rule protects the analysis, not the feelings: harsh judgments of plays are welcome when they are not judgments of people.',
            d: 3,
        },
        {
            q: 'How does ego show up in the way players talk about their opponents?',
            s: 'A player describes every opponent who beats him as lucky and every opponent he beats as terrible.',
            o: [
                'It does not; describing opponents is a neutral activity unrelated to ego',
                'It shows up as a story in which he is consistently the best player',
                'It shows up as excessive respect for opponents, because ego makes players humble',
                'It shows up as silence, because proud players rarely discuss their opponents',
            ],
            c: 1,
            e: 'The pattern preserves a single conclusion, that he is the best player at the table, across every possible outcome. Because the conclusion never changes, it cannot be learning anything, which is the cost of letting ego narrate the game.',
            d: 4,
        },
        {
            q: 'What is the value of teaching a weaker player?',
            s: 'A beginner asks you to explain a hand, and you notice reluctance to spend the time.',
            o: [
                'None, because teaching weaker players creates stronger opponents who will beat you later',
                'Explaining a concept clearly tests whether you understand it',
                'It is valuable only for the social credit it earns in the poker community',
                'It should be avoided, because time spent teaching is time not spent studying',
            ],
            c: 1,
            e: 'Understanding that cannot be explained is usually shallower than it feels. Teaching forces the concept into words, and the places where the words fail are the places where your own understanding needs work.',
            d: 3,
        },
        {
            q: 'How should a player react when a study partner improves faster than he does?',
            s: 'Your regular study partner has moved up two stakes in the time you have moved up none.',
            o: [
                'End the partnership, because studying with a stronger player has become humiliating',
                'Ask what he is doing differently and treat his progress as information',
                'Study alone, because his faster progress proves that the partnership was holding you back',
                'Move up in stakes to match him, because staying behind is unacceptable',
            ],
            c: 1,
            e: 'A partner who improves faster is the most valuable resource in the room, if ego allows you to use him. His progress says something about methods, not about your worth, and the useful question is what those methods are.',
            d: 3,
        },
        {
            q: 'Why is it dangerous to believe you have "figured out" a particular opponent?',
            s: 'You have a detailed model of a regular and feel certain about how he plays every street.',
            o: [
                'It is not dangerous; a complete model of an opponent is the goal of all opponent study',
                'Certainty stops the model updating, so his adjustments go unnoticed',
                'It is dangerous only if you tell him, because he will change his game',
                'It causes you to avoid him, because there is nothing left to learn from playing him',
            ],
            c: 1,
            e: 'Opponents change, and a model held as finished cannot follow them. The ego pleasure of having figured someone out is exactly what makes his next adjustment invisible, and invisible adjustments are the expensive kind.',
            d: 4,
        },
        {
            q: 'What is the relationship between humility and ambition in poker?',
            s: 'A student worries that humble learning means giving up the drive to be the best.',
            o: [
                'They are opposites, and a player must choose between being humble and being ambitious',
                'Humility about your current game is what makes ambition achievable',
                'Ambition should replace humility once a player has won consistently for a year',
                'Humility is for study and ambition is for play, and the two should rarely mix',
            ],
            c: 1,
            e: 'Ambition sets the destination; humility is the honest map of where you currently stand. Without the map, the drive has nowhere to push, which is why the most ambitious players are usually the quickest to admit what they do not yet know.',
            d: 4,
        },
        {
            q: 'What is the end state of ego work for a serious player?',
            s: 'A coach describes what it looks like when a player has done this work well.',
            o: [
                'The player avoids public opinions and result tracking so ego has less material to defend',
                'The player cares deeply about winning and can hear "you were wrong" freely',
                'The player keeps opinions private unless the evidence is conclusive enough to defend them',
                'The player defers to stronger players on every question and forms no views of his own',
            ],
            c: 1,
            e: 'Ego work does not remove the desire to win; it removes the need to have been right. A player who can be corrected without injury keeps every source of improvement open while keeping the competitive fire that makes the work worthwhile.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-011: SESSION STAMINA — Long session focus
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-011': [
        {
            "q": "Which Cue Triggers Your Planned Break?",
            "s": "Your Plan Calls For A Break If You Lose Track Of The Action Twice. You Miss A Raise And Later Miss A Call.",
            "o": [
                "One Missed Action",
                "Two Lost Pots",
                "One Changed Seat",
                "Two Missed Actions"
            ],
            "c": 3,
            "e": "Both The Raise And The Call Were Missed. Take The Planned Break.",
            "d": 1
        },
        {
            "q": "Which Log Entry Is An Observation?",
            "s": "After A Long Session You Want To Describe What Happened Without Guessing At A Cause.",
            "o": [
                "Tiredness Caused Both Misreads",
                "The Room Noise Caused The Errors",
                "I Misread Two Boards In An Orbit",
                "The Last Loss Made Me Misread"
            ],
            "c": 2,
            "e": "The Two Misreads Are Observable. Their Cause Requires More Evidence.",
            "d": 3
        },
        {
            "q": "How Can You Prepare For A Firm End Time?",
            "s": "Your Evening Has A Fixed Cutoff And You Tend To Lose Track Of Time. You Want A Reminder And A Clear Action.",
            "o": [
                "Set An Alarm And Check Your Profit",
                "Write A Target And Wait For A Win",
                "Set An Alarm And Stop At The Cutoff",
                "Check The Time After A Big Pot"
            ],
            "c": 2,
            "e": "An Alarm Supplies The Reminder. Link It To Ending Play At The Planned Time.",
            "d": 2
        },
        {
            "q": "Which Test Checks Your Recall Of The Action?",
            "s": "You Confuse The Order Of Bets Late In Sessions. A Saved Hand Has An Action Log You Can Use During Review.",
            "o": [
                "Name The Winner And Check The Payout",
                "Reconstruct The Bets And Check The Log",
                "Recall The Suits And Check The Board",
                "Count The Seats And Check The Lineup"
            ],
            "c": 1,
            "e": "Compare Your Recalled Sequence To The Recorded Sequence. This Tests The Specific Skill You Missed.",
            "d": 3
        },
        {
            "q": "What Does A Break Change In This Plan?",
            "s": "Your Two Hour Limit Includes Breaks. You Start At Six And Take Fifteen Minutes Away From The Table.",
            "o": [
                "The End Time Moves To Eight Fifteen",
                "A Fresh Two Hours Starts On Return",
                "The End Time Moves To Seven Forty Five",
                "The End Time Stays At Eight"
            ],
            "c": 3,
            "e": "Two Hours From Six Ends At Eight. Your Rule Already Counts The Break.",
            "d": 3
        },
        {
            "q": "Which Comparison Accounts For Unequal Volume?",
            "s": "Your First Block Had Two Missed Actions In 100 Hands. The Last Had Two In 20 Hands. You Want Misses Per Hand.",
            "o": [
                "Two In 100 Is A Higher Rate",
                "Equal Counts Mean Equal Rates",
                "Hand Counts Cannot Compare Rates",
                "Two In 20 Is A Higher Rate"
            ],
            "c": 3,
            "e": "Two In 20 Is One In Ten. Two In 100 Is One In Fifty. The Later Rate Was Higher In These Blocks.",
            "d": 2
        },
        {
            "q": "What If Your Reminder Is Muted?",
            "s": "Your Plan Uses A Sound To Mark A Break. Your Device Is Muted And You Want To Verify A Replacement Before Starting.",
            "o": [
                "Leave The Muted Alarm Unchanged",
                "Check The Clock After Losing A Pot",
                "Test A Visible Alert Before Play",
                "Rely On A Guess About Elapsed Time"
            ],
            "c": 2,
            "e": "A Test Shows Whether You Can See The Reminder With Sound Off. Check It Before You Rely On It.",
            "d": 4
        },
        {
            "q": "Which Time Belongs In Your Active Play Log?",
            "s": "You Record Minutes At The Table Separately From Breaks. An Hour Elapses Including A Ten Minute Break.",
            "o": [
                "50 Minutes Of Play",
                "60 Minutes Of Play",
                "70 Minutes Of Play",
                "10 Minutes Of Play"
            ],
            "c": 0,
            "e": "Subtract The Ten Minute Break From The Sixty Minutes Elapsed. Record The Break Separately.",
            "d": 2
        },
        {
            "q": "What Should Happen When You Start Nodding Off?",
            "s": "Your Rule Ends The Session At The First Sign Of Nodding Off. It Happens Between Hands.",
            "o": [
                "Wait For A Second Sign",
                "End The Session Now",
                "Finish The Next Orbit",
                "Wait For The Next Break"
            ],
            "c": 1,
            "e": "Your Stop Signal Has Arrived. Leave The Game And Rest.",
            "d": 1
        },
        {
            "q": "Which Pattern Supports An Earlier Break Trial?",
            "s": "You Compare Four Session Logs To Choose A Time For A Break Before Repeated Attention Errors.",
            "o": [
                "Winning Pots Vary In Size Across Sessions",
                "The Dealer Changes Once In Each Block",
                "Your Starting Seat Varies From Day To Day",
                "Misreads Cluster Before Each Scheduled Break"
            ],
            "c": 3,
            "e": "The Cluster Gives You A Time To Test A Change. Track Misreads After Moving The Break Earlier.",
            "d": 2
        },
        {
            "q": "What Can You Conclude From One Late Error?",
            "s": "You Missed A Bet Near The End Of One Session. You Have No Other Records Yet.",
            "o": [
                "You Lose Focus At The Same Time Each Day",
                "Your Break Schedule Caused The Mistake",
                "You Missed A Bet Late In This Session",
                "You Make More Errors Late Than Early"
            ],
            "c": 2,
            "e": "One Incident Identifies A Moment To Review. A Recurring Pattern Requires More Observations.",
            "d": 1
        },
        {
            "q": "Which Plan Protects A Break From Distractions?",
            "s": "You Want Ten Minutes Away From Play, Hand Reviews And Spectating.",
            "o": [
                "Step Away And Leave The Game Closed",
                "Watch A Friend Play For Ten Minutes",
                "Study The Last Pot During The Break",
                "Follow Table Updates On Your Phone"
            ],
            "c": 0,
            "e": "Your Break Includes Time Away From Watching And Reviewing. Closing The Game Preserves That Boundary.",
            "d": 2
        },
        {
            "q": "How Can You Verify A Missed Reminder?",
            "s": "A Break Came And Went. You Cannot Tell Whether The Alarm Failed Or You Dismissed It. The App Logs Both Events.",
            "o": [
                "Check Your Final Session Result",
                "Check The Alert And Dismissal History",
                "Compare Your Seat To The Prior Day",
                "Review Your Largest Pot Of The Hour"
            ],
            "c": 1,
            "e": "The Event History Can Distinguish A Missing Alert From A Recorded Dismissal. Check Before Changing Your Setup.",
            "d": 2
        },
        {
            "q": "What Does A Time Limit Allow?",
            "s": "Your Session May Last Up To An Hour. After Twenty Minutes You Feel Too Tired To Continue.",
            "o": [
                "You Owe Another Forty Minutes",
                "You Can End The Session Early",
                "You Need A Full Hour Of Hands",
                "You Must Return After A Break"
            ],
            "c": 1,
            "e": "An Hour Is The Maximum. Stop Earlier If You Feel Too Tired.",
            "d": 3
        },
        {
            "q": "Which Detail Helps Locate A Drop In Attention?",
            "s": "You Already Record Every Missed Action. You Want To Know How Far Into Each Session The Miss Occurred.",
            "o": [
                "Value Of The Final Pot",
                "Number Of Chips At Cash Out",
                "Distance From The Dealer",
                "Minutes Since The Session Began"
            ],
            "c": 3,
            "e": "A Timestamp Relative To The Start Lets You Compare When Errors Occurred Across Sessions.",
            "d": 2
        },
        {
            "q": "What Should You Do After A Failed Rest Check?",
            "s": "Your Plan Ends Play For The Day If You Still Cannot Track The Action After A Break. You Return To Watch And Miss Two Bets.",
            "o": [
                "Start A Shorter Orbit",
                "Switch To A Faster Table",
                "End Play For The Day",
                "Wait For A Lost Pot"
            ],
            "c": 2,
            "e": "The Break Did Not Restore The Skill Your Plan Requires. End Play Without Waiting For A Loss.",
            "d": 2
        },
        {
            "q": "Which Evidence Separates Time From Table Count?",
            "s": "You Notice More Errors Late, When You Also Add Tables. Your Saved Logs Include Early And Late Blocks With Matching Table Counts And Hand Counts.",
            "o": [
                "Compare The First Single Table To The Last Four Tables",
                "Compare Early And Late Blocks With Equal Tables And Hands",
                "Compare Winning Days To Losing Days Across All Tables",
                "Compare Early Payouts To Later Payouts On One Table"
            ],
            "c": 1,
            "e": "Matching Volume And Table Count Helps Isolate Timing In Your Records. Other Differences May Still Matter.",
            "d": 3
        },
        {
            "q": "Which Response Honors A Break Alarm?",
            "s": "Your Reminder Means Sit Out Before The Next Deal. It Rings Between Hands Just As A Friend Joins.",
            "o": [
                "Wait For Your Friend To Leave",
                "Take The Break After One Orbit",
                "Sit Out Before The Next Deal",
                "Wait Until You Lose A Hand"
            ],
            "c": 2,
            "e": "The Reminder Is Tied To The Next Deal. A Change In Company Does Not Move It.",
            "d": 2
        },
        {
            "q": "What Is Missing From A Break Experiment?",
            "s": "You Logged Misses Before Changing Your Break Schedule. Since The Change You Have Recorded Only Profit. You Want To Compare Miss Rates Per Hand.",
            "o": [
                "Track Misses And Hands Under Both Schedules",
                "Compare Net Results Under Both Schedules",
                "Record The Largest Win After Each Break",
                "Note The Last Hand Won Before Stopping"
            ],
            "c": 0,
            "e": "Miss Rates Require Misses And Hand Counts For Each Period. Profit Measures A Different Outcome.",
            "d": 3
        },
        {
            "q": "How Should You Treat A Late Invitation?",
            "s": "Your Plan Allows A Session Only If It Can End By Nine. A Fixed Event Requires Attendance Until Ten.",
            "o": [
                "Move Your Cutoff After Registering",
                "Decline The Event That Runs Until Ten",
                "Treat The Final Hour As A Break",
                "Reset The Clock When The Event Starts"
            ],
            "c": 1,
            "e": "The Required Finish Falls After Your Deadline. Declining Avoids A Conflict You Can See In Advance.",
            "d": 3
        },
        {
            "q": "Which Signal Is Independent Of The Score?",
            "s": "You Want A Break Trigger Based On Accuracy Even If You Are Winning.",
            "o": [
                "Misreading The Bet Size Twice",
                "Dropping Below Your Starting Stack",
                "Winning Three Pots In A Row",
                "Giving Back Half A Prior Gain"
            ],
            "c": 0,
            "e": "A Bet Size Misread Is An Accuracy Error. It Can Happen With Any Session Result.",
            "d": 3
        },
        {
            "q": "Which Gap In The Log Needs Clarification?",
            "s": "A Session Starts At Noon And Ends At Two. Your Log Shows Ninety Minutes Of Play And Ten Minutes Of Breaks.",
            "o": [
                "Twenty Minutes Are Unaccounted For",
                "Ten Minutes Are Unaccounted For",
                "Thirty Minutes Are Unaccounted For",
                "The Recorded Times Cover Two Hours"
            ],
            "c": 0,
            "e": "The Two Recorded Intervals Total One Hundred Minutes. Check The Other Twenty Before Drawing Conclusions.",
            "d": 3
        },
        {
            "q": "Which Rule Avoids An Open End?",
            "s": "Your Current Plan Says To Stop After A Good Result. You Want A Finish That Does Not Depend On The Cards.",
            "o": [
                "Stop After Winning A Showdown",
                "Stop At The Preset Clock Time",
                "Stop When The Session Turns Positive",
                "Stop After A Run Of Strong Hands"
            ],
            "c": 1,
            "e": "A Fixed Deadline Can Arrive Regardless Of Results. The Other Rules Depend On Events That May Not Occur.",
            "d": 3
        },
        {
            "q": "How Should You Record This Bet Size Check?",
            "s": "Your Log Defines A Miss As Acting Without Confirming The Bet Size. You Confirmed It Before Calling And Later Lost.",
            "o": [
                "A Completed Check With A Lost Pot",
                "A Miss Because The Pot Was Lost",
                "A Miss Because The Action Was A Call",
                "An Unknown Check Until The Next Win"
            ],
            "c": 0,
            "e": "You Verified The Size Before Acting. The Lost Pot Does Not Change Whether You Performed That Step.",
            "d": 3
        },
        {
            "q": "Which Finding Challenges A Claim About Late Misreads?",
            "s": "You Think All Your Misreads Occur Late In Long Sessions. You Check The Timestamps.",
            "o": [
                "A Misread Late In The Last Hour",
                "Two Misreads Near The End Of Play",
                "A Misread After Several Hours",
                "A Misread In The First Five Minutes"
            ],
            "c": 3,
            "e": "An Early Error Challenges The Claim That Every Error Comes Late. It Does Not Identify The Cause.",
            "d": 2
        },
        {
            "q": "Which Break Plan Is Specific Enough To Check?",
            "s": "You Want To Record Whether You Took A Break At A Defined Time.",
            "o": [
                "Pause When The First Hour Ends",
                "Pause When Things Slow Down",
                "Pause After A Satisfying Run",
                "Pause At A Convenient Moment"
            ],
            "c": 0,
            "e": "The End Of The First Hour Gives You A Time To Compare With The Log. Vague Cues Can Be Hard To Verify.",
            "d": 2
        },
        {
            "q": "How Do You Handle A Request To Stay?",
            "s": "You Have Reached Your Planned Finish. A Friend Asks You To Remain For A Few More Hands.",
            "o": [
                "Offer One More Orbit Instead",
                "Wait For A Better Closing Hand",
                "Say You Are Finished And Leave",
                "Stay Until Your Friend Stops"
            ],
            "c": 2,
            "e": "Your Finish Time Has Arrived. A Simple Reply Can Help You Keep That Commitment.",
            "d": 4
        },
        {
            "q": "What Does A Strong Finish Establish?",
            "s": "You Won Your Last Hand After Mixing Up Two Prior Bet Sizes. You Are Checking Your Attention Log.",
            "o": [
                "The Win Clears One Sizing Error",
                "The Two Sizing Errors Still Count",
                "The Win Cancels Both Prior Errors",
                "A Winning Finish Confirms Full Focus"
            ],
            "c": 1,
            "e": "The Last Result Cannot Change The Two Earlier Misreads. Keep Both In The Record.",
            "d": 4
        },
        {
            "q": "Which Review Keeps The Comparison Fair?",
            "s": "You Want To Compare Attention Across Two Sessions Using The Same Definition Of A Miss.",
            "o": [
                "Count Only Costly Errors On Winning Days",
                "Exclude Early Errors From The Longer Session",
                "Count Different Types Of Errors Each Day",
                "Apply One Written Definition To Both Logs"
            ],
            "c": 3,
            "e": "Use The Same Standard In Each Log. Changing The Definition Can Change The Count Independently Of Attention.",
            "d": 4
        },
        {
            "q": "Which Change Addresses A Missed End Time?",
            "s": "You Use One Device For Your Clock. You Often Cover The Display With A Notebook And Miss The Deadline.",
            "o": [
                "Move The Clock Into View And Test An Alert",
                "Record The Result In A Larger Notebook",
                "Review The Final Pot At The Same Desk",
                "Check Your Start Time After You Leave"
            ],
            "c": 0,
            "e": "Make The Time Visible And Verify The Alert Before You Rely On It. You Can Stop Early As Well.",
            "d": 3
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-012: SNAP DECISION — Instinct training
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-012': [
        {
            q: 'When is trusting a fast intuitive judgment most defensible in poker?',
            s: 'A veteran gets an immediate "this is a bluff" signal and wonders whether to trust it.',
            o: [
                'Whenever the feeling is strong, since intensity indicates accuracy',
                'When it follows thousands of reviewed, corrected reps',
                'Only when the pot is small enough that an intuitive error has little cost',
                'Only when losing, because desperation sharpens instinct',
            ],
            c: 1,
            e: 'Research on expert intuition (Klein, Kahneman) converges on this: fast judgments are trustworthy where the environment offers regular patterns and the expert has extensive practice with quality feedback. Strength of feeling is not evidence; depth of relevant, reviewed experience is.',
            d: 3,
        },
        {
            q: 'What is the difference between a trained instinct and an impulse at the table?',
            s: 'Two fast decisions: one snap-call from a pro who has studied this exact spot for years, one snap-call from a frustrated player who "just wanted to see it."',
            o: [
                'Nothing; both are fast decisions and speed is what defines them',
                'Instinct is trained pattern recognition; impulse is emotion bypassing analysis',
                'Impulses are usually wrong and instincts are usually right',
                'Instincts occur only in live poker, impulses only online',
            ],
            c: 1,
            e: 'Both arrive instantly and feel certain, but one is compressed expertise and the other is arousal bypassing analysis. The practical test is state and history: a calm mind with deep reps in this pattern can trust the flash, while a frustrated or bored mind should assume impulse and slow down.',
            d: 2,
        },
        {
            q: 'How do you build reliable snap decisions for common preflop spots?',
            s: 'A student wants button-versus-blind decisions to become automatic and correct.',
            o: [
                'Play high volume and let automation happen by itself',
                'Drill common spots with feedback until responses become automatic',
                'Memorize one default action for all situations',
                'Copy whatever the fastest player at your table does',
            ],
            c: 1,
            e: 'Automation without accuracy just makes mistakes faster; unsupervised volume automates whatever you happen to be doing. Deliberate drilling with immediate feedback installs the correct pattern first, and then repetition wires it for speed.',
            d: 2,
        },
        {
            q: 'Your gut screams "fold" in a spot your studied strategy says is a clear call. You have no specific read. What is the disciplined action?',
            s: 'Standard bluff-catching spot against an unknown; the math is unambiguous but dread is loud.',
            o: [
                'Fold; gut feelings outrank calculations',
                'Call; unsupported dread is not new information',
                'Ask for time and flip a mental coin',
                'Call but only half the required amount',
            ],
            c: 1,
            e: 'Unattributed dread in a standard spot is usually the emotional cost of variance talking, not perception. Intuition earns override rights only when tied to something noticed, such as a bet-sizing pattern or timing anomaly; free-floating fear does not carry information about villain\'s cards.',
            d: 4,
            m: { tiltLevel: 'Low', emotionalState: 'Uneasy', triggerType: 'Close Decision' },
        },
        {
            q: 'A player notices something "off" about villain\'s river bet but cannot articulate what. How should this half-formed signal be used?',
            s: 'The bet is sized normally, but the whole sequence produced a strong wrongness feeling in an experienced player.',
            o: [
                'Treat the discomfort as a reason to take the lower-variance line without testing the range',
                'Weight it as one input, then test it against range evidence',
                'Treat it as certainty and make a huge hero play',
                'Announce the feeling to the table to gauge reactions',
            ],
            c: 1,
            e: 'Expert pattern recognition often fires before conscious explanation catches up, so the feeling deserves an investigation, not blind obedience. Using it as a tiebreaker in close spots captures its value while capping the damage when it turns out to be noise.',
            d: 4,
        },
        {
            q: 'Why does tilt specifically corrupt fast decisions more than slow ones?',
            s: 'A player\'s snap-calls become wild when frustrated while his long-tank decisions stay reasonable.',
            o: [
                'It does not; tilt affects all speeds equally',
                'Fast decisions run on the automatic system where emotion lives',
                'Slow decisions replace emotion with conscious thought, so the same intuition becomes reliable',
                'Fast decisions are corrupted only in tournaments',
            ],
            c: 1,
            e: 'Snap judgments and emotions share the same fast, automatic machinery, so a tilted state contaminates them at the source. Deliberate reasoning offers a partial firewall, which is why forcing a slower pace when emotionally activated is a core tilt-containment tactic.',
            d: 3,
            m: { tiltLevel: 'High', emotionalState: 'Agitated', triggerType: 'Frustration' },
        },
        {
            q: 'What is the correct post-session treatment of your intuitive calls, both the winners and the losers?',
            s: 'A player wants his gut to actually improve over time rather than stay static.',
            o: [
                'Remember the winners and forget the losers to protect confidence',
                'Log them all and audit accuracy',
                'Skip review of intuitive decisions because analysis weakens the pattern recognition that produced them',
                'Review only the losers, since winners need no explanation',
            ],
            c: 1,
            e: 'Intuition improves through the same loop as any skill: prediction, outcome, correction. Without honest tracking, memory keeps the hits and discards the misses, manufacturing false confidence in a gut that is actually running near chance.',
            d: 3,
        },
        {
            q: 'In a time-pressured spot (short clock, big pot), what preparation determines whether your fast decision is any good?',
            s: 'Online, the time bank is nearly gone and you face an unexpected check-raise all-in.',
            o: [
                'Nothing; time-pressured decisions are pure luck',
                'Pre-built ranges, rehearsed rules, and study of similar spots',
                'Typing speed and mouse accuracy',
                'Having the largest possible stack so the decision matters less',
            ],
            c: 1,
            e: 'Under time pressure there is no capacity for fresh analysis; you can only retrieve what already exists. Players who systematize their strategy in study effectively pre-compute the hard spots, which is why their snap decisions resemble their deliberate ones.',
            d: 3,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What makes a fast decision trustworthy?',
            s: 'A student asks how to tell a good instinct from a guess that happened to feel confident.',
            o: [
                'The strength of the feeling, because a strong gut reaction is the mind\'s way of signalling accuracy',
                'A history of deliberate practice in that exact type of spot',
                'The speed itself, because the fastest decisions come from the deepest part of the mind',
                'The size of the pot, because the mind concentrates hardest when the most is at stake',
            ],
            c: 1,
            e: 'Intuition is compressed experience, and it is only as good as the experience it compresses. A snap decision in a spot you have studied and reviewed many times is trustworthy; the same speed in an unfamiliar spot is a guess with good posture.',
            d: 1,
        },
        {
            q: 'Which spots should be handled instinctively and which deliberately?',
            s: 'You want a rule for when to act fast and when to slow down.',
            o: [
                'Act fast on every decision, because slow play signals weakness and invites aggression',
                'Act fast in familiar, well-practised spots and slow down in novel or unusual ones',
                'Act slowly on every decision, because fast play usually contains more mistakes',
                'Act fast when winning and slowly when losing, since confidence determines accuracy',
            ],
            c: 1,
            e: 'Familiarity is the dividing line. Spots your training has covered can be resolved by recognition; spots with an unusual element deserve the full process, because instinct has nothing reliable to draw on there.',
            d: 1,
        },
        {
            q: 'What is the danger of a snap decision that arrives with a story attached?',
            s: 'You instantly "know" the opponent is bluffing and a detailed explanation appears in your mind a moment later.',
            o: [
                'There is no danger; a story means the instinct was well reasoned',
                'The story may be a justification built after the feeling, so test it',
                'The story proves the decision is wrong, because true instincts are wordless',
                'The story is useful only for explaining the hand to others after the session',
            ],
            c: 1,
            e: 'The mind is skilled at explaining feelings it has already had. A story that arrives after the conclusion is not evidence for it, and checking whether the story would stand on its own is how you separate insight from rationalization.',
            d: 3,
        },
        {
            q: 'How does practice turn slow decisions into reliable fast ones?',
            s: 'A spot that once required a minute of thought now resolves for you in a second.',
            o: [
                'Practice removes the need to think, so fast decisions are simply the absence of analysis',
                'Repetition builds patterns recognized whole, so the analysis runs without conscious steps',
                'Practice makes the player more confident, and confidence is what allows speed',
                'The spot has become easier over time, because opponents have become more predictable',
            ],
            c: 1,
            e: 'What feels like an absence of thought is thought that has been compiled. The features of the spot are recognized as a unit, and the response that repeated analysis produced is retrieved along with them.',
            d: 2,
        },
        {
            q: 'What should you do when your instinct and your studied strategy disagree, and you have a specific read?',
            s: 'Your default says fold, but you have watched this opponent bluff this exact spot three times tonight.',
            o: [
                'Follow the default, because studied strategy usually outranks a read from a single session',
                'Follow the read, because a specific observed pattern is exactly what should override a default',
                'Split the difference by calling half the time, so that neither the read nor the default is fully trusted',
                'Fold this time and call next time, so that the read can be tested at a lower cost',
            ],
            c: 1,
            e: 'Defaults exist for the absence of information, and three observed bluffs in the same spot are information. The instinct here is not a mood; it is a pattern you watched form, and that is the kind of instinct that deserves to win.',
            d: 3,
        },
        {
            q: 'How should you evaluate a snap decision that turned out badly?',
            s: 'You instantly called a river shove, were wrong, and lost a stack.',
            o: [
                'As proof that instinct is unreliable and every future decision should be made slowly',
                'By asking whether the spot was one your instinct was trained for, regardless of the result',
                'As bad luck, because a decision made quickly cannot be a mistake if it felt right',
                'By counting how much was lost, because the cost of a decision is the measure of its quality',
            ],
            c: 1,
            e: 'One outcome cannot judge a decision, fast or slow. The review question is whether the instinct had a legitimate basis in practised experience; if it did, the loss is variance, and if it did not, the lesson is about when to trust speed.',
            d: 2,
        },
        {
            q: 'Why does time pressure make untrained players worse but leave well-trained players largely intact?',
            s: 'A shot clock is introduced at your table and some players collapse while others barely notice.',
            o: [
                'Because trained players are naturally faster thinkers, which is why they became trained',
                'Because trained players made most decisions in study, so the clock removes time they did not need',
                'Because untrained players care more about the outcome, which makes the pressure worse',
                'Because a shot clock favours aggressive players, and trained players are more aggressive',
            ],
            c: 1,
            e: 'The clock takes away thinking time, and a player whose decisions depend on thinking time in the moment loses the most. A player who prepared away from the table only needs time to recognize the spot, which a short clock still allows.',
            d: 3,
        },
        {
            q: 'What is the role of drills in building trustworthy snap decisions?',
            s: 'A coach has you answer hundreds of preflop spots as quickly as possible with immediate feedback.',
            o: [
                'They are entertainment with little transfer, because real hands rarely match drilled spots exactly',
                'They build the pattern library that instinct draws on, so that recognition replaces calculation',
                'They train speed but not accuracy, which is why drilled players make fast mistakes',
                'They are useful only for beginners, because experienced players already have instincts',
            ],
            c: 1,
            e: 'Instinct is a library, and drills fill it deliberately rather than leaving it to whatever hands happen to arrive at the table. Immediate feedback is what makes the library accurate instead of merely large.',
            d: 2,
        },
        {
            q: 'How should a fast decision feel physically when it is trustworthy?',
            s: 'You want to distinguish a trained instinct from an emotional impulse by how it feels in the body.',
            o: [
                'Urgent and hot, because the strongest instincts come with the strongest physical response',
                'Calm and settled, with no particular urge to act quickly even though the answer is clear',
                'Anxious and tight, because the body knows the stakes are high',
                'A surge of confidence, because a real instinct arrives with unmistakable conviction',
            ],
            c: 1,
            e: 'Recognition is quiet; impulse is loud. A trained snap decision arrives as clarity without pressure, while an impulse pushes for action and brings heat with it, which is one of the most useful distinctions a player can learn to feel.',
            d: 3,
        },
        {
            q: 'What is the correct response when a trusted instinct fires in a spot you have never practised?',
            s: 'A strong feeling of "shove" arrives in a tournament situation unlike anything in your study.',
            o: [
                'Shove, because a strong instinct is valuable precisely when the spot is unfamiliar',
                'Slow down and run the full process; the instinct has no trained basis here',
                'Fold, because an unfamiliar spot with a strong feeling attached is usually a trap',
                'Shove half the time and fold half the time, so that the instinct is tested fairly',
            ],
            c: 1,
            e: 'Instinct borrows its authority from practice, and a spot outside your practice is a spot where the feeling is untethered. The strength of the feeling does not change that; the full process is what an unfamiliar spot requires.',
            d: 3,
        },
        {
            q: 'How does fatigue change the reliability of snap decisions?',
            s: 'Late in a session you notice your fast decisions feel just as confident as they did early on.',
            o: [
                'It does not change it, because instincts are stored patterns that fatigue cannot erase',
                'Fatigue degrades recognition while leaving the confidence intact',
                'Fatigue improves snap decisions, because the tired mind stops overthinking',
                'Fatigue makes snap decisions slower, which is how you know they are becoming unreliable',
            ],
            c: 1,
            e: 'Tired recognition misreads spots, matching the current hand to the wrong pattern, and the confidence that accompanies recognition does not drop with its accuracy. Fast decisions late in a session deserve a deliberate second look.',
            d: 3,
        },
        {
            q: 'What is the value of writing down your instinctive read before the hand resolves?',
            s: 'A coach asks you to note "bluff" or "value" the moment the read appears, before you act.',
            o: [
                'None, because writing takes time that could be spent thinking about the hand',
                'It creates a record that can be checked against reality',
                'It makes the instinct stronger by committing to it publicly',
                'It is useful only online, where the note can be attached to the opponent',
            ],
            c: 1,
            e: 'Memory rewrites instincts after the fact, remembering the hits and forgetting the misses. A note made before the outcome is the only honest scorecard, and over time it tells you which of your instincts have earned trust.',
            d: 3,
        },
        {
            q: 'What is the difference between a fast fold and a lazy fold?',
            s: 'You fold instantly to a river bet and want to know whether that was instinct or avoidance.',
            o: [
                'There is no difference; a fold made quickly is a fold made quickly',
                'A fast fold recognizes a clear fold; a lazy fold skips the recognition because folding is comfortable',
                'A fast fold is usually correct, because the mind only acts quickly when it is sure',
                'A lazy fold is usually correct, because avoiding difficult decisions is a form of discipline',
            ],
            c: 1,
            e: 'Both look identical from the outside. The difference is whether the spot was actually recognized or whether the fold was reached for because it ended the discomfort, and only honest review of the spot afterwards can tell them apart.',
            d: 3,
        },
        {
            q: 'How should a player use instinct in a completely new game format?',
            s: 'A cash specialist enters his first mixed-game tournament.',
            o: [
                'Fully, because poker instincts transfer across all formats without adjustment',
                'Cautiously, because instincts trained in one format can fire wrongly in another',
                'Not at all, because instincts are useless outside the exact format that trained them',
                'More than usual, because the new format is confusing and instinct cuts through confusion',
            ],
            c: 1,
            e: 'A pattern library trained on one game will recognize patterns in another game that are not really there. The feeling of recognition still arrives, which is why a new format calls for deliberate play until a new library is built.',
            d: 3,
        },
        {
            q: 'Why is the moment right after a big pot a poor time for snap decisions?',
            s: 'You just won a huge hand and the next decision arrives while you are still buzzing.',
            o: [
                'Because opponents play differently after a big pot, which makes patterns unrecognizable',
                'Because arousal distorts recognition, so the next spot may match the wrong pattern',
                'Because the dealer deals faster after a big pot, leaving less time for instinct to work',
                'It is actually the best time, because winning sharpens instinct',
            ],
            c: 1,
            e: 'Recognition depends on a calm reading of the features of a spot, and arousal from either a win or a loss narrows and colours that reading. Deliberate slowing for a hand or two after a big pot protects the instinct from itself.',
            d: 3,
        },
        {
            q: 'What is the correct relationship between snap decisions and a decision checklist?',
            s: 'A student worries that using a checklist will destroy the instinct he has been building.',
            o: [
                'The checklist should replace instinct once the player can execute it consistently',
                'The checklist trains the instinct; its steps eventually become recognition in familiar spots',
                'The two are unrelated, because instinct is natural and checklists are artificial',
                'Instinct should usually be consulted first and the checklist used only to confirm it',
            ],
            c: 1,
            e: 'A checklist is the slow, explicit version of the process that instinct will eventually run implicitly. Running it deliberately many times is how the steps compile into recognition, and in unfamiliar spots the explicit version remains available.',
            d: 4,
        },
        {
            q: 'How can a player tell whether his intuition has improved over a year?',
            s: 'You feel your reads are sharper than a year ago but want evidence.',
            o: [
                'By the feeling itself, because improved intuition feels more confident',
                'By comparing the recorded accuracy of pre-outcome reads across the two years',
                'By the results, because a better win rate proves that intuition has improved',
                'By asking opponents whether you seem harder to bluff than you used to be',
            ],
            c: 1,
            e: 'Confidence rises with experience whether or not accuracy does. Only a record of reads made before outcomes, compared across time, can show whether the instinct itself has improved or just become more assertive.',
            d: 4,
        },
        {
            q: 'What should you do when two instincts fire at once and point in opposite directions?',
            s: 'Part of you says the opponent is bluffing and part of you says his sizing means value.',
            o: [
                'Go with whichever feeling is stronger, because the stronger instinct is the better trained one',
                'Treat the conflict as a signal to slow down; the spot is not clearly recognized',
                'Fold, because uncertainty between two instincts usually favours the passive option',
                'Call, because a bluff instinct outranks a value instinct in most river spots',
            ],
            c: 1,
            e: 'Clear recognition produces one answer. Two competing answers mean the spot has features from two different patterns, and that is precisely the situation where the explicit process earns its keep.',
            d: 4,
        },
        {
            q: 'Why do strong players often distrust their instincts against opponents they have not seen before?',
            s: 'A professional deliberately plays slowly for the first orbit against strangers.',
            o: [
                'Because strangers are more likely to be strong players who can exploit fast decisions',
                'Because instincts about a specific opponent need observations of that opponent',
                'Because playing slowly against strangers builds a tight image that pays off later',
                'Because professionals are naturally cautious people who prefer slow decisions',
            ],
            c: 1,
            e: 'General instincts about spots transfer to any table, but instincts about a person are built from watching that person. Against a stranger the second kind is empty, and a strong player knows the difference between the two.',
            d: 3,
        },
        {
            q: 'What is the honest way to talk about a hand won on instinct?',
            s: 'You made a fast, correct call and a friend asks how you knew.',
            o: [
                'Claim a specific read even if you did not have one, because instinct sounds less impressive than analysis',
                'Say that the spot matched a pattern you have seen many times, and describe the pattern if you can',
                'Say you just knew, because instinct cannot and should not be explained',
                'Attribute it to luck, because taking credit for instinct is arrogant',
            ],
            c: 1,
            e: 'Instinct is not magic and does not need to be dressed as either mysticism or false analysis. Describing the pattern honestly, as far as you can see it, is both accurate and useful, because it turns the instinct back into something teachable.',
            d: 3,
        },
        {
            q: 'How does building snap-decision skill change a player\'s experience of a long session?',
            s: 'A player who used to be exhausted after four hours now plays eight comfortably.',
            o: [
                'It does not; session stamina is unrelated to how decisions are made',
                'Recognition costs far less energy than deliberate calculation',
                'The player has simply become fitter, and the change has nothing to do with decision-making',
                'Fast decisions leave more time for rest between hands, which is where the energy is saved',
            ],
            c: 1,
            e: 'Deliberate reasoning is expensive and recognition is cheap. As more of the game moves into recognition, each hand costs less, and the savings accumulate into hours of additional good play.',
            d: 4,
        },
        {
            q: 'What is the mature view of the relationship between instinct and analysis?',
            s: 'A student asks whether the goal is to play entirely by feel eventually.',
            o: [
                'Yes; analysis is a crutch for players whose instincts are not yet developed',
                'Instinct handles familiar patterns; analysis handles novel spots, and both need upkeep',
                'Yes, but only in cash games; tournaments usually require full analysis',
                'No; phase intuition out as analysis speed improves because explicit reasoning is easier to audit',
            ],
            c: 1,
            e: 'Every player faces both familiar and unfamiliar spots for as long as he plays. Instinct makes the familiar fast and cheap; analysis makes the unfamiliar survivable, and each keeps feeding the other.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-013: TELL BLINDNESS — Ignoring false reads
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-013': [
        {
            q: 'What is the fundamental requirement before any physical tell can be used against a specific player?',
            s: 'A live player wants to act on the classic "shaky hands means strong" heuristic against a stranger.',
            o: [
                'The tell must appear in a big pot',
                'A baseline: knowing how this individual normally behaves',
                'Confirmation from another player at the table',
                'The tell must match what a famous tells book says',
            ],
            c: 1,
            e: 'Generic tell lore fails because behaviors mean different things across individuals; a stranger\'s shaking could be caffeine, nerves about stakes, or a medical condition. Reads become reliable only as deviations from an established personal baseline observed across many hands.',
            d: 2,
        },
        {
            q: 'You made a huge fold based on a "read" and were wrong. Reviewing honestly, the read was one hand of weak evidence. What bias inflated it?',
            s: 'Villain had once shown a bluff with a similar bet speed, and from that single event you built a confident story.',
            o: [
                'Loss aversion',
                'Tiny-sample overgeneralization',
                'The sunk cost fallacy',
                'Anchoring on the pot size',
            ],
            c: 1,
            e: 'Single vivid events feel like patterns because memory weights them heavily, and confirmation bias then recruits ambiguous evidence to support the new rule. Real reads require repetition; the discipline is asking "how many times have I actually seen this, and did it reach showdown?"',
            d: 3,
        },
        {
            q: 'Why is actively hunting for tells in every hand often counterproductive for intermediate players?',
            s: 'A student stares intensely at opponents all session and his own play deteriorates.',
            o: [
                'Staring is against the rules in most rooms',
                'Tell-hunting manufactures false signals and drains attention',
                'Tells do not exist at any level of play',
                'It is counterproductive only against professionals',
            ],
            c: 1,
            e: 'Human perception finds patterns in randomness on demand, so an aggressive tell hunt reliably "discovers" meaningless signals. For most players, solid range-based strategy funds the win rate, and behavioral reads should be occasional cheap bonuses, not the main course.',
            d: 3,
        },
        {
            q: 'A talkative opponent suddenly goes silent and rigid, then bets big. Which interpretation discipline is correct?',
            s: 'You have three hours of baseline on this chatty recreational player.',
            o: [
                'Weight sudden silence toward a bluff because tension often suppresses speech',
                'A real deviation from an established baseline is worth weighting',
                'Ignore it; behavior rarely carries information',
                'Weight sudden silence toward strength because value bettors avoid giving information',
            ],
            c: 1,
            e: 'This is the good case for tells: a clear deviation from hours of personal baseline. Even then, behavioral evidence is probabilistic and belongs inside the strategic calculation as a range-shifter, not as an oracle that overrides pot odds and line logic.',
            d: 4,
        },
        {
            q: 'What is a "false tell," and what is the correct defense against it?',
            s: 'A tricky regular has noticed you watching him and begins acting weak with monsters.',
            o: [
                'False tells are a myth; behavior cannot be faked',
                'A staged signal; discount it and trust hard-to-fake betting patterns',
                'Mirror the performance on a later hand so the opponent cannot tell whether the signal worked',
                'Reverse a read whenever staging is suspected, because the intended message indicates the opposite hand class',
            ],
            c: 1,
            e: 'Observant opponents will feed staged signals to anyone who visibly reacts to behavior, and staged signals are typically loud and theatrical. The reliable channel remains what is hard to fake: bet sizing patterns, timing under pressure, and lines that must survive showdown.',
            d: 3,
        },
        {
            q: 'After correctly ignoring a weak read and losing the pot anyway, a player concludes "I should have trusted my instinct." What error is this?',
            s: 'His process said the evidence was insufficient; the fold turned out wrong this one time.',
            o: [
                'No error; results validate instincts',
                'Outcome bias rewriting history',
                'The gambler\'s fallacy',
                'Correct updating from new information',
            ],
            c: 1,
            e: 'Judging the discipline by this single outcome would train him to act on flimsy reads, a policy that loses over any real sample. The review question is never "would it have won" but "was the evidence sufficient at decision time," and here it was not.',
            d: 4,
        },
        {
            q: 'Which information source should carry the MOST weight in a typical read on a live opponent?',
            s: 'You must rank evidence quality: a facial expression this hand, his bet-sizing pattern across 40 showdowns, and a tells chapter you once studied.',
            o: [
                'The facial expression, because it is happening right now',
                'The sizing pattern across 40 showdowns',
                'The tells chapter, because it is professionally written',
                'All three equally, averaged together',
            ],
            c: 1,
            e: 'Betting patterns verified by showdowns are large-sample, involuntary, and directly about how this player constructs ranges. Momentary expressions are single noisy data points and book heuristics are population averages; both are weak next to forty verified observations.',
            d: 2,
        },
        {
            q: 'You have no reads at a table of strangers. What should your strategy lean on, and what should you resist?',
            s: 'First orbit at a new casino, and you feel pressure to "figure everyone out" immediately.',
            o: [
                'Lean on invented reads from appearance and age; resist boring default play',
                'Use baseline strategy and population data; resist stereotypes and one-hand reads',
                'Refuse to play any significant pot until reads exist',
                'Copy the table\'s loosest player until information arrives',
            ],
            c: 1,
            e: 'Stereotype-based instant reads are mostly prejudice dressed as insight, and acting on them creates unforced errors. Sound default strategy needs no reads to be profitable; genuine individual information accumulates naturally through observed hands and showdowns.',
            d: 2,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the minimum evidence needed before treating a behaviour as a tell?',
            s: 'You saw an opponent scratch his nose once before a bluff.',
            o: [
                'One clear instance is enough, because tells are rare and each one is valuable',
                'Repeated instances linked to the same hand strength, and absent otherwise',
                'The behaviour must be confirmed by another player at the table before it can be used',
                'Two instances are enough if both involved large pots',
            ],
            c: 1,
            e: 'A single instance is a coincidence until proven otherwise. A behaviour becomes a tell when it repeats with the same meaning and does not appear when the meaning is absent, and building that record takes patience.',
            d: 1,
        },
        {
            q: 'Why do many players see tells that are not there?',
            s: 'A student is certain he can read every opponent but his results say otherwise.',
            o: [
                'Because most opponents deliberately give false tells to confuse observant players',
                'Because the mind finds patterns in noise and remembers hits while forgetting misses',
                'Because tell meanings shift too much between hands to support reliable tracking',
                'Because reading tells is a talent, and players without it cannot tell the difference',
            ],
            c: 1,
            e: 'Pattern detection is automatic and does not wait for enough evidence. Combined with a memory that keeps the confirmations and discards the failures, this produces a strong feeling of insight from what is actually noise.',
            d: 2,
        },
        {
            q: 'Which information source should be weighted most heavily in a read on a live opponent?',
            s: 'You are trying to decide whether to trust a physical tell or the opponent\'s betting pattern.',
            o: [
                'The physical tell, because bodies are harder to control than bets',
                'The betting pattern, because it is repeated, observable, and connected to the hand',
                'Whichever is more recent, because the most recent information is usually the most relevant',
                'The physical tell, because betting patterns can be deliberately balanced by good players',
            ],
            c: 1,
            e: 'Betting is a large, repeated sample that every player produces on every hand. Physical tells are rare, ambiguous, and easy to misread, so a bet pattern with a clear history should outweigh a twitch almost every time.',
            d: 1,
        },
        {
            q: 'What is the correct response when a strong read and a strong betting pattern conflict?',
            s: 'An opponent\'s line screams value, but his hands are trembling and he looks away.',
            o: [
                'Trust the trembling, because physical reactions cannot be faked',
                'Trust the line unless the physical read has a track record with this opponent',
                'Split the difference and call half the time',
                'Trust whichever read arrived first, because first impressions are the most accurate',
            ],
            c: 1,
            e: 'Trembling means arousal, and arousal accompanies big bluffs and big value hands alike. Without a documented history of what this player\'s trembling means, the betting line is the far more reliable witness.',
            d: 3,
        },
        {
            q: 'How should you treat generic tell advice from books and videos?',
            s: 'A popular source says that players who stare at you are usually weak.',
            o: [
                'Apply it to every opponent, because published tells are based on large samples',
                'Treat it as a hypothesis to test on each specific opponent, not as a universal rule',
                'Invert published tells against regulars because they are likely to stage the expected signal',
                'Apply it only against players who look like they have not read the same book',
            ],
            c: 1,
            e: 'Population tendencies may exist, but any individual can be the exception, and acting on a generic rule against a specific person is a guess. The advice tells you what to watch for; the opponent tells you whether it applies.',
            d: 2,
        },
        {
            q: 'What is the hidden cost of hunting for tells during every hand?',
            s: 'A player watches faces so intently that he often misses the bet sizes.',
            o: [
                'There is no cost, because more observation usually produces more information',
                'Attention spent on faces is not spent on the betting that decides hands',
                'The cost is social, because opponents dislike being stared at',
                'The cost is fatigue, because watching faces is more tiring than watching chips over a long session',
            ],
            c: 1,
            e: 'Attention is limited, and the most valuable information at the table is in the action, not the expressions. A player fixated on tells often builds a worse read than one who simply tracked what everyone did with their chips.',
            d: 2,
        },
        {
            q: 'What is a reverse tell, and how should it change your approach?',
            s: 'An experienced opponent acts weak with strong hands and strong with weak ones.',
            o: [
                'A reverse tell is a myth, and all physical behaviour should be read at face value',
                'Deliberate acting, so physical reads need a per-opponent history',
                'Invert the observed signal whenever the opponent appears experienced enough to stage it',
                'A reverse tell applies only to professionals, so it can safely be ignored at low and medium stakes',
            ],
            c: 1,
            e: 'Some players perform, and a performance read at face value is a trap. The lesson is not to read everyone backwards, which is just another rule, but to require evidence of what a behaviour means for this player before betting on it.',
            d: 3,
        },
        {
            q: 'How should the size of the pot influence how much you rely on a tell?',
            s: 'You have a moderately reliable tell on an opponent and face a decision for your whole stack.',
            o: [
                'Rely on it more, because big pots are where tells matter most',
                'Require stronger evidence as the cost of being wrong increases',
                'Rely on it the same amount regardless of pot size, because the tell\'s reliability does not change',
                'Discard physical reads in large pots because pressure makes each reaction deliberate',
            ],
            c: 1,
            e: 'The reliability of the tell is fixed, but the price of an error is not. A tell that justifies a small bet may not justify a stack, and matching the strength of the evidence to the size of the risk is what keeps tells from becoming expensive.',
            d: 3,
        },
        {
            q: 'What is the danger of confirmation bias in tracking an opponent\'s tells?',
            s: 'You believe an opponent\'s sigh means strength and have started noticing every sigh.',
            o: [
                'There is no danger, because noticing more instances makes the read more reliable',
                'You will count the sighs that fit and explain away the rest',
                'The danger is that the opponent will notice you watching and stop sighing',
                'The danger is that you will start sighing yourself and give off the same tell to observant opponents',
            ],
            c: 1,
            e: 'A theory held in advance filters the evidence, keeping confirmations and discarding contradictions. The record that results looks like proof and is actually the theory reflected back, which is why tells should be tracked before a meaning is assigned.',
            d: 3,
        },
        {
            q: 'How should you handle an opponent who talks constantly during hands?',
            s: 'A player narrates his thoughts, asks you questions, and comments on every card.',
            o: [
                'Analyse every word, because a talkative player leaks more information than a quiet one',
                'Treat the talk as noise and lean on his betting unless the talk has a documented pattern',
                'Use his speech volume as the primary signal until a betting pattern appears',
                'Talk back to him, because conversation reveals more than silence',
            ],
            c: 1,
            e: 'Speech is easy to control and easy to use as a weapon, so most table talk is either meaningless or deliberate. The betting is still the reliable signal, and talk deserves weight only once it has shown a consistent meaning.',
            d: 2,
        },
        {
            q: 'What should you conclude when a tell that worked five times fails once?',
            s: 'An opponent\'s quick call has meant a draw five times, and this time he shows a set.',
            o: [
                'The tell is broken and should be discarded immediately',
                'One miss in six fits a real but imperfect tell; lower the estimate slightly',
                'The opponent has noticed you watching and is now deliberately reversing the tell to trap you',
                'Discard the tell because one failure shows that the earlier sample was overfit',
            ],
            c: 1,
            e: 'No tell is perfect, and a five-to-one record is still strong evidence. The correct update is a small downgrade in confidence, not abandonment or a conspiracy theory; the record continues and the estimate keeps moving with it.',
            d: 3,
        },
        {
            q: 'Why is a player\'s baseline behaviour essential before any tell can be read?',
            s: 'You notice an opponent is fidgeting and want to know whether it means anything.',
            o: [
                'It is not essential, because fidgeting means nervousness in everyone',
                'Without his normal behaviour you cannot tell whether the fidgeting is a change',
                'Baselines matter only for professionals, who control their behaviour deliberately',
                'A baseline can be established from a single hand if you watch carefully enough',
            ],
            c: 1,
            e: 'A tell is a deviation, and a deviation needs something to deviate from. A player who always fidgets is telling you nothing by fidgeting now; the same behaviour in a normally still player might be worth attention.',
            d: 2,
        },
        {
            q: 'How should online players think about tells?',
            s: 'A live specialist moves online and misses being able to see opponents.',
            o: [
                'Online reads are too noisy to justify deviations, so stay near baseline strategy',
                'Timing and sizing patterns are the online equivalent, and often more reliable',
                'Online tells are the same as live tells and can be read through the avatar',
                'Online players should use chat to provoke reactions, since that is the only source of reads',
            ],
            c: 1,
            e: 'Online strips away faces and leaves behaviour that is easier to measure: how long a player takes, what sizes he chooses, and how those vary. Those patterns are recorded automatically and are less ambiguous than a facial expression.',
            d: 2,
        },
        {
            q: 'What is the value of writing down a suspected tell rather than just remembering it?',
            s: 'You think you have spotted something about an opponent\'s chip handling.',
            o: [
                'None, because a real tell is memorable enough without notes',
                'A dated record can be checked honestly; memory edits itself',
                'Writing alerts the opponent that he is being watched',
                'Notes are only useful online, where they can be attached to the player and reviewed later',
            ],
            c: 1,
            e: 'Memory keeps the hits and loses the misses, which is exactly how false tells survive. A dated written record can be reviewed as evidence, and a suspected tell either earns its place in that record or fails to.',
            d: 2,
        },
        {
            q: 'What is the correct interpretation when you make a great call based on a tell and lose anyway?',
            s: 'You correctly read that the opponent was weak, called, and he still had a better weak hand than yours.',
            o: [
                'The tell was wrong, because a correct read would have won the pot',
                'The read about his strength was correct; beating his hand is a separate question',
                'Tells are worthless, because even correct ones lose money',
                'The opponent was giving a reverse tell, which is why the read appeared correct but lost',
            ],
            c: 1,
            e: 'A read says something about his range, not about the exact rank of his hand. The read that he was weak was right; the call still needed your hand to beat his weak hands, and that is an equity question the tell was never asked to answer.',
            d: 3,
        },
        {
            q: 'How should you respond to your own strong "gut feeling" about an opponent you have played only a few hands against?',
            s: 'After three hands you are convinced a stranger is a maniac.',
            o: [
                'Trust it fully, because first impressions in poker are usually accurate',
                'Hold it as a hypothesis; three hands is a tiny sample',
                'Wait for one showdown, then lock the first impression in if the revealed hand fits it',
                'Act on it immediately, because maniacs must be confronted early before they build a big stack',
            ],
            c: 1,
            e: 'Three hands can produce any impression. A hypothesis held loosely lets you keep observing and adjust; a conclusion reached that early tends to filter everything that follows through the first impression.',
            d: 3,
        },
        {
            q: 'What is the most common way a false read costs money?',
            s: 'A review finds several large losses in hands where you "had a read."',
            o: [
                'By making you fold winning hands, because false reads are usually reads of strength',
                'By justifying a call or a bluff that the line and the odds did not support',
                'By causing you to play too slowly, which allows opponents to read you',
                'By making opponents aware that you are watching them',
            ],
            c: 1,
            e: 'A read feels like private information, and private information seems to override the public information in the pot odds and the line. When the read is false, it has simply talked you out of a correct decision the ordinary evidence was pointing to.',
            d: 3,
        },
        {
            q: 'Why is it useful to sometimes deliberately play a session without looking for tells at all?',
            s: 'A coach assigns a session in which you may only use betting information.',
            o: [
                'It is not useful, because ignoring available information is usually a mistake',
                'It shows how much of your game rests on reliable information',
                'It is useful only for online players, who cannot see tells anyway',
                'It trains you to bluff better, because opponents cannot read a player who is not reading them',
            ],
            c: 1,
            e: 'Many players are surprised that their results do not drop, or improve, without tells. The exercise measures how much the tells were really contributing, and it rebuilds the habit of trusting the betting first.',
            d: 3,
        },
        {
            q: 'How should a reliable tell be used once you have one?',
            s: 'You have a documented tell on a regular that has held for many sessions.',
            o: [
                'Use it in every hand against him, because a proven tell should be exploited to the maximum',
                'Use it selectively where it changes a decision, and keep tracking it in case he adjusts',
                'Tell him about it, because a fair player should not exploit an unconscious behaviour',
                'Sell the information to other regulars, since it is more valuable shared',
            ],
            c: 1,
            e: 'A tell is a fragile asset: over-use makes it visible and players adjust. Deploying it where it swings a close decision, and continuing to verify it, keeps it alive and keeps you from betting on a tell that quietly stopped working.',
            d: 3,
        },
        {
            q: 'What is the relationship between tell reading and range analysis?',
            s: 'A student asks whether a good tell means he can skip thinking about the opponent\'s range.',
            o: [
                'Yes; a reliable tell tells you the hand, which makes range analysis unnecessary',
                'A tell shifts hand weights within the range that still drives the decision',
                'Yes, but only against weak players whose ranges are too wide to analyse',
                'No; tells and ranges are unrelated and should be considered separately',
            ],
            c: 1,
            e: 'Even a strong tell narrows a range rather than naming a hand. The decision is still made against the remaining possibilities and the odds, and a player who skips that step because he "has a read" is betting on far less than he thinks.',
            d: 4,
        },
        {
            q: 'Why do experienced players describe most of their reads as "boring"?',
            s: 'A professional says his best reads are things like "he bets small with medium hands."',
            o: [
                'Because experienced players lose the ability to see dramatic tells',
                'Because reliable reads are betting tendencies observed over time',
                'Because they are hiding their real reads, which are dramatic and valuable',
                'Because boring reads are the only kind that tournament rules and etiquette allow players to discuss',
            ],
            c: 1,
            e: 'The reads that make money are patterns in how people bet, size, and time their actions, accumulated over many hands. They are unglamorous because they are systematic, and systematic is what makes them worth acting on.',
            d: 3,
        },
        {
            q: 'What is the mature end state of tell awareness?',
            s: 'A coach describes how a strong player relates to physical information.',
            o: [
                'Ignoring all physical behaviour, because it is rarely reliable',
                'Noticing behaviour, weighting it lightly, and letting betting decide',
                'Building precise player labels from a small number of visible behaviours',
                'Using tells only when losing, since that is when extra information is needed most to recover',
            ],
            c: 1,
            e: 'Physical behaviour is neither useless nor decisive. The mature player sees it, records it, weights it lightly until it earns more, and never lets it overrule the betting and the odds, which remain the foundation of every read.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-014: BANKROLL MIND — Money management
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-014': [
        {
            "q": "Which Thought Signals Pressure From A Bill?",
            "s": "You Review A Fold While An Unpaid Bill Is On Your Mind.",
            "o": [
                "I Folded After Checking The Price",
                "I Folded After Reviewing The Board",
                "I Folded Because I Needed The Rent",
                "I Folded Based On The Action"
            ],
            "c": 2,
            "e": "The Rent Explains Your Stated Motive. Keep Essential Funds Out Of Play And Stop If They Are At Risk.",
            "d": 1
        },
        {
            "q": "Which Total Belongs In Your Buy-In Log?",
            "s": "Your Log Counts Every Buy-In Before Cashing Out. You Bought In For 40 And Added 20, Then Left With 50.",
            "o": [
                "10 In Total Buy-Ins",
                "40 In Total Buy-Ins",
                "50 In Total Buy-Ins",
                "60 In Total Buy-Ins"
            ],
            "c": 3,
            "e": "The Initial 40 And The Extra 20 Both Count. The Cash Out Affects Your Result Separately.",
            "d": 2
        },
        {
            "q": "Which Funds Are Outside Your Plan?",
            "s": "You Set Aside A Separate Entertainment Budget. You Excluded Bills And Household Expenses.",
            "o": [
                "The Leisure Envelope",
                "The Recreation Fund",
                "The Entertainment Fund",
                "The Grocery Envelope"
            ],
            "c": 3,
            "e": "Groceries Are A Household Expense. A Budget Is A Ceiling And You Can Skip Play.",
            "d": 2
        },
        {
            "q": "How Should You Handle A Reached Limit?",
            "s": "Your Written Rule Ends Play At Your Loss Limit. You Have Reached It And A Friend Offers To Lend You Chips.",
            "o": [
                "End The Session And Decline The Loan",
                "Lower The Stakes And Keep Playing",
                "Accept A Loan And Log It Separately",
                "Switch Tables And Restart The Count"
            ],
            "c": 0,
            "e": "Reaching The Limit Ends This Session. Borrowing Or Switching Tables Leaves The Loss In Place.",
            "d": 3
        },
        {
            "q": "What Does The Withdrawal Change?",
            "s": "Your Plan Counts Gross Deposits Today. You Deposited 30 And Withdrew 20 Before Making Any Other Transactions.",
            "o": [
                "Gross Deposits Stay At 30",
                "Gross Deposits Fall To 10",
                "Gross Deposits Rise To 50",
                "Gross Deposits Reset To Zero"
            ],
            "c": 0,
            "e": "The Deposit Was 30. Subtracting The Withdrawal Gives Net Deposits, A Different Measure.",
            "d": 4
        },
        {
            "q": "Which Record Shows Chasing?",
            "s": "You Are Looking For A Decision Driven By Recovering A Loss.",
            "o": [
                "I Reloaded To Get Back To Even",
                "I Left On Time While Behind",
                "I Logged A Loss Before Leaving",
                "I Reviewed A Lost Pot At Home"
            ],
            "c": 0,
            "e": "The Reload Was Motivated By Recovering The Loss. Step Away When That Urge Takes Over.",
            "d": 3
        },
        {
            "q": "How Should You Count A Tournament Fee?",
            "s": "Your Entry Cap Includes Fees. An Event Costs 45 Plus A Fee Of 5 And Your Remaining Cap Is 48.",
            "o": [
                "Count 45 And Ignore The Fee",
                "Count 48 And Defer The Rest",
                "Count 50 And Skip This Event",
                "Count 5 And Exclude The Entry"
            ],
            "c": 2,
            "e": "The Full Cost Is 50. It Exceeds Your Remaining Cap By 2.",
            "d": 3
        },
        {
            "q": "Which Limit Applies Across Venues?",
            "s": "Your Plan Caps Combined Losses For The Day At 60. Your First Venue Loss Is 60 And A Second Venue Has Just Opened.",
            "o": [
                "The New Venue Starts A Fresh Limit",
                "The Daily Limit Has Been Reached",
                "The Second Venue Gets Half The Limit",
                "The First Loss Applies Tomorrow"
            ],
            "c": 1,
            "e": "A Combined Limit Follows You Across Venues. End Play For The Day.",
            "d": 2
        },
        {
            "q": "Which Statement Separates Funds Correctly?",
            "s": "A Transfer Combined Your Bill Money And Your Leisure Fund In One Account. Your Budget Has Not Changed.",
            "o": [
                "The Bill Money Remains Reserved",
                "The Balance Is All Leisure Money",
                "The Transfer Enlarged My Limit",
                "The Bill Money Is A Backup Buy-In"
            ],
            "c": 0,
            "e": "A Transfer Changes The Location Of The Funds. Your Bill Allocation Remains In Place.",
            "d": 1
        },
        {
            "q": "What Does A Deposit Cap Measure?",
            "s": "Your Written Limit Counts Money Added To The Account During The Week.",
            "o": [
                "Losses At The Last Table",
                "Time Spent At The Tables",
                "Amounts Deposited This Week",
                "The Highest Balance Today"
            ],
            "c": 2,
            "e": "The Cap Tracks Deposits. Losses And Playing Time Need Their Own Records.",
            "d": 2
        },
        {
            "q": "Which Reply Protects A Zero Budget?",
            "s": "A Friend Invites You To A Paid Game. Your Budget For Play This Month Is Zero.",
            "o": [
                "I Can Borrow The Entry",
                "I Can Use Next Month Early",
                "I Will Skip The Paid Game",
                "I Can Pay After The Game"
            ],
            "c": 2,
            "e": "A Delayed Payment Still Creates An Expense. Declining Keeps Your Limit Intact.",
            "d": 2
        },
        {
            "q": "When Does Your Daily Stop Apply?",
            "s": "You Wrote That The First Limit Reached Ends Play. Time Remains But You Hit Your Loss Limit.",
            "o": [
                "At The Loss Limit Now",
                "At The End Of The Hour",
                "After One More Orbit",
                "When Both Limits Are Hit"
            ],
            "c": 0,
            "e": "Either Limit Ends Play Under Your Rule. Spare Time Cannot Extend The Loss Limit.",
            "d": 2
        },
        {
            "q": "What Is Missing From Your Record?",
            "s": "Your Log Tracks Total Paid Entries. The Receipt Lists An Initial Entry And A Paid Reentry. Your Log Shows The Initial Entry Alone.",
            "o": [
                "The Largest Pot",
                "The Paid Reentry",
                "The Final Place",
                "The Prize Pool"
            ],
            "c": 1,
            "e": "A Reentry Is Another Paid Entry. Include Both Costs In The Record.",
            "d": 2
        },
        {
            "q": "How Do You Check A Claimed Exception?",
            "s": "A Friend Says Promotional Days Do Not Count Toward Your Time Limit. Your Written Plan Covers Every Day.",
            "o": [
                "Exclude Hours During The Promotion",
                "Count A Promotional Hour As Half",
                "Apply The Limit On Promotion Days",
                "Start The Clock After The Offer Ends"
            ],
            "c": 2,
            "e": "Your Plan Includes Every Day. A Promotion Does Not Change Its Scope.",
            "d": 3
        },
        {
            "q": "Which Comparison Tests A Stake Change?",
            "s": "Your Plan Sets A Maximum Big Blind Of 2. A Proposed Table Has Blinds Of 2 And 4.",
            "o": [
                "Compare The Small Blind Of 2 To 2",
                "Compare The Sum Of 6 To 2",
                "Compare The Difference Of 2 To 2",
                "Compare The Big Blind Of 4 To 2"
            ],
            "c": 3,
            "e": "The Big Blind Is 4. That Exceeds Your Stated Limit, So Skip The Table.",
            "d": 3
        },
        {
            "q": "Which Number Is The Session Loss?",
            "s": "You Bought In For 80, Added 20 And Cashed Out For 75. There Were No Other Transfers Or Fees.",
            "o": [
                "A Loss Of 5",
                "A Loss Of 25",
                "A Loss Of 20",
                "A Loss Of 75"
            ],
            "c": 1,
            "e": "Total Buy-Ins Were 100. Subtracting The 75 Returned Leaves A Loss Of 25.",
            "d": 2
        },
        {
            "q": "What Would Show That Pressure Changed Your Plan?",
            "s": "You Had Written Down A Stop Time. You Want To Know Whether A Loss Affected Your Departure.",
            "o": [
                "I Wrote Down My Loss At The Stop Time",
                "I Left Early For A Prior Appointment",
                "I Left As Planned After Losing A Pot",
                "I Stayed Past My Stop To Recover A Loss"
            ],
            "c": 3,
            "e": "The First Clue Is Staying Late. The Stated Aim Of Recovering The Loss Links The Delay To Pressure.",
            "d": 3
        },
        {
            "q": "Which Answer Respects A Shared Boundary?",
            "s": "You Agreed That A Shared Household Account Is Off Limits For Poker. Your Personal Budget Is Gone.",
            "o": [
                "Borrow From It Until The Next Payday",
                "Charge A Smaller Entry To That Account",
                "Leave The Shared Funds Alone And Stop",
                "Use Its Funds With A Repayment Note"
            ],
            "c": 2,
            "e": "A Repayment Plan Still Uses The Shared Funds. Stop When Your Own Budget Is Gone.",
            "d": 3
        },
        {
            "q": "Which Number Is A Ceiling?",
            "s": "Your Plan Allows Up To 30 For Entertainment This Week. You Have Spent 10 And Decide To Stop.",
            "o": [
                "30 Is The Maximum",
                "30 Is The Target",
                "20 Is Still Required",
                "10 Is The Minimum"
            ],
            "c": 0,
            "e": "Up To Sets An Upper Bound. You Can Finish Below It Or Spend Nothing.",
            "d": 3
        },
        {
            "q": "Which Detail Matters For A Monthly Cap?",
            "s": "You Open A New Tracking App Halfway Through The Month. It Starts At Zero And Your Monthly Record Already Shows 25 In Deposits.",
            "o": [
                "Count From The App Installation Date",
                "Replace The Prior Total With Zero",
                "Start With The Current Account Balance",
                "Carry Forward The 25 Already Deposited"
            ],
            "c": 3,
            "e": "The Month Started Before The New App. Include The Prior Deposits Once.",
            "d": 2
        },
        {
            "q": "Which Result Fits Your Net Loss Rule?",
            "s": "Your Daily Rule Uses The Combined Net Result. You Lost 30 In One Session And Won 10 In Another, With No Other Activity.",
            "o": [
                "A Daily Net Loss Of 40",
                "A Daily Net Loss Of 30",
                "A Daily Net Loss Of 10",
                "A Daily Net Loss Of 20"
            ],
            "c": 3,
            "e": "The Gain Offsets 10 Of The Loss In This Net Calculation. Gross Losses Would Be A Different Measure.",
            "d": 3
        },
        {
            "q": "How Should You Handle An Unclear Balance?",
            "s": "Your Plan Requires A Verified Spending Total Before Play. Two Receipts Disagree And You Cannot Resolve Them Yet.",
            "o": [
                "Rely On The Lower Of The Two Totals",
                "Pause Until You Can Verify The Total",
                "Average The Two Conflicting Receipts",
                "Use The Latest Figure Without Checking"
            ],
            "c": 1,
            "e": "Conflicting Receipts Leave The Total Unverified. Stay Out While You Reconcile Them.",
            "d": 3
        },
        {
            "q": "What Changes After An Urgent Expense?",
            "s": "An Urgent Bill Requires All The Money Previously Set Aside For Play. Your Plan Protects Bills First.",
            "o": [
                "Keep The Same Budget And Play Tighter",
                "Reserve It For The Bill And Skip Play",
                "Treat The Expense As A Future Deduction",
                "Use Half The Money At Lower Stakes"
            ],
            "c": 1,
            "e": "The Bill Uses The Full Allocation. Lower Stakes Still Put Reserved Money At Risk.",
            "d": 4
        },
        {
            "q": "Which Offer Conflicts With A Borrowing Ban?",
            "s": "You Decided Against Using Credit Or Loans To Play. A Friend Suggests Four Ways To Spend The Evening.",
            "o": [
                "A Walk With A Friend",
                "A Free Hand Review",
                "An Entry Loan Due Tomorrow",
                "An Evening Away From Poker"
            ],
            "c": 2,
            "e": "A Short Repayment Period Still Makes The Entry A Loan. Decline The Offer.",
            "d": 3
        },
        {
            "q": "Which Count Fits A Single Entry Rule?",
            "s": "Your Plan Allows One Paid Entry Per Event. You Already Used It And The Event Offers Reentry At A Discount.",
            "o": [
                "The Discount Restarts The Count",
                "A Discounted Reentry Is Entry Two",
                "A Discounted Entry Counts As Half",
                "Reentry Belongs To A Separate Event"
            ],
            "c": 1,
            "e": "A Lower Price Does Not Change The Number Of Entries. Skip The Reentry.",
            "d": 2
        },
        {
            "q": "Which Question Checks For A Shift In Motive?",
            "s": "A Loss Has You Thinking About The Next Session As A Way To Undo Today.",
            "o": [
                "Am I Trying To Win Back The Loss?",
                "Did I Record The Starting Time?",
                "Did I Keep The Receipt From Today?",
                "Was My Last Seat Near The Dealer?"
            ],
            "c": 0,
            "e": "Wanting To Undo A Loss Is A Reason To Step Away. Asking About Your Motive Addresses That Urge Directly.",
            "d": 3
        },
        {
            "q": "What Is The Effect Of A Table Change?",
            "s": "Your Rule Ends The Day After Two Buy-Ins. You Used One At Each Of Two Tables.",
            "o": [
                "Both Buy-Ins Count And Play Ends",
                "Each Table Still Has One Buy-In",
                "The First Table Drops From The Count",
                "The Day Restarts At A Third Table"
            ],
            "c": 0,
            "e": "The Limit Applies To The Day. One Buy-In At Each Table Makes Two.",
            "d": 3
        },
        {
            "q": "Which Note Records A Limit Breach?",
            "s": "Your Personal Deadline Was Eight In The Evening. You Want A Record Of What Happened.",
            "o": [
                "I Left Ten Minutes Before Eight",
                "I Played Until Half Past Eight",
                "I Stopped Exactly At Eight",
                "I Sat Out For The Final Hour And Left At Eight"
            ],
            "c": 1,
            "e": "Finishing At Half Past Eight Exceeded Your Deadline By Thirty Minutes. Record The Overrun Even If You Won.",
            "d": 3
        },
        {
            "q": "Which Evidence Tests A Claim Of Control?",
            "s": "You Say You Stop For The Day As Soon As You Hit Your Loss Limit. Your Log Includes Times, Results And Each Point When You Hit The Limit.",
            "o": [
                "Check How Many Days Ended In Profit",
                "Compare The Sizes Of Winning Pots",
                "Count The Days With A Positive Start",
                "Check For Play After Each Limit Was Hit"
            ],
            "c": 3,
            "e": "Later Play After Hitting The Limit Directly Tests Whether You Stopped. Profit Alone Cannot Establish Compliance.",
            "d": 4
        },
        {
            "q": "How Can You Keep A Limit From Drifting?",
            "s": "You Notice That After Losses You Rewrite The Same Session Limit Upward. You Want A Rule Against That Change.",
            "o": [
                "Revise The Cap After Each Lost Buy-In",
                "Keep The Original Cap And Stop At It",
                "Extend The Cap During A Close Game",
                "Recalculate The Cap From Cash On Hand"
            ],
            "c": 1,
            "e": "Keep The Limit You Set Before Play. If Stopping Feels Difficult, Step Away And Seek Support.",
            "d": 4
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-015: WINNERS TILT — Staying sharp ahead
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-015': [
        {
            "q": "Which Change Is Linked To Winning?",
            "s": "Your Journal Includes Four Changes. You Want To Find One Made Because You Felt Ahead.",
            "o": [
                "I Updated The Pot After A Fresh Raise",
                "I Skipped The Price Check Because I Was Up",
                "I Took My Break When The Alarm Rang",
                "I Fixed My Notes After Seeing A Showdown"
            ],
            "c": 1,
            "e": "The Omitted Check Is Explicitly Linked To The Win. Restore The Check Before Making Another Decision.",
            "d": 1
        },
        {
            "q": "What Does A Winning Streak Establish?",
            "s": "You Won Three Hands In A Row. You Have No Details About How The Decisions Were Made.",
            "o": [
                "You Chose The Best Line Each Time",
                "Your Next Hand Is Likely To Win",
                "You Won Those Three Hands",
                "Your Opponents Have Changed Style"
            ],
            "c": 2,
            "e": "The Results Tell You Who Won. You Need More Evidence To Judge The Decisions Or Describe Opponents.",
            "d": 2
        },
        {
            "q": "How Should You Treat A Prediction Based On A Streak?",
            "s": "After Winning Twice You Think The Next Deal Must Give You Strong Cards. Each Deal Uses A Fresh Independent Shuffle.",
            "o": [
                "Drop The Prediction And Check The Actual Cards",
                "Expect Strong Cards Until You Lose A Pot",
                "Expect Weak Cards To Balance The Last Deals",
                "Assume Your Next Cards Will Match The Last Pair"
            ],
            "c": 0,
            "e": "Independent Shuffles Give The Prior Wins No Predictive Role In Your Next Cards. Check What You Actually Receive.",
            "d": 3
        },
        {
            "q": "Which Thought Treats Winnings As Free To Lose?",
            "s": "You Cash Out Ahead And Review How You Valued The Chips You Won.",
            "o": [
                "Giving Back A Win Would Cost Me Nothing",
                "My Cash Out Includes The Chips I Won",
                "My Gain Belongs In My Session Record",
                "My Deadline Still Applies While Ahead"
            ],
            "c": 0,
            "e": "Losing Winnings Still Reduces What You Keep. Include Them When You Assess A Loss.",
            "d": 4
        },
        {
            "q": "What Would Test A Change In Your Opening Routine?",
            "s": "You Suspect That After Large Wins You Skip Checking Who Is Left To Act. You Keep A Checklist For Each Opening Decision.",
            "o": [
                "Compare Pot Sizes Across Winning Sessions",
                "Count How Often You Showed A Strong Hand",
                "Compare Missed Check Rates Before And After Wins",
                "Compare The Final Scores Of Your Sessions"
            ],
            "c": 2,
            "e": "Use The Recorded Checks For Comparable Decisions. Final Scores Cannot Tell You Whether You Looked At The Remaining Players.",
            "d": 2
        },
        {
            "q": "How Should You Respond To A Larger Game Invite?",
            "s": "Your Limit Rules Out Higher Stakes Today. After A Big Win A Friend Invites You To A Game Above That Limit.",
            "o": [
                "Join For One Orbit Using The Winnings",
                "Raise The Limit To Match The New Game",
                "Treat The Invite As A Separate Session",
                "Decline The Invite And Keep Your Limit"
            ],
            "c": 3,
            "e": "The Invitation Exceeds Your Limit. A Win Leaves The Boundary You Set In Place.",
            "d": 4
        },
        {
            "q": "Which Note Describes A Decision Without Judging It By The Result?",
            "s": "You Called Before Checking The Bet Size And Won A Showdown. You Want To Identify A Step To Review.",
            "o": [
                "I Won So My Call Was Correct",
                "I Won So My Timing Was Ideal",
                "The Win Proves My Read Was Accurate",
                "I Called Before Checking The Bet Size"
            ],
            "c": 3,
            "e": "The Missed Size Check Is A Specific Step You Can Review. The Win Alone Cannot Grade The Call.",
            "d": 3
        },
        {
            "q": "What Should Happen When A Deadline Arrives During A Winning Run?",
            "s": "The Table Is Between Hands. Your Preset Finish Time Has Arrived And You Are Ahead.",
            "o": [
                "End Play At The Planned Time",
                "Extend Play Until The Next Loss",
                "Wait For Another Winning Hand",
                "Restart The Clock While Ahead"
            ],
            "c": 0,
            "e": "The Deadline Applies Even When You Are Winning. You Can Leave A Positive Result As It Stands.",
            "d": 2
        },
        {
            "q": "Which Signal Shows A Missed Routine?",
            "s": "You Planned To Count The Pot Before Acting. After A Win You Review The Next Hand.",
            "o": [
                "I Counted The Pot And Then Folded",
                "I Counted Twice Before Calling",
                "I Checked The Total Before Raising",
                "I Acted Before Counting The Pot"
            ],
            "c": 3,
            "e": "The Routine Requires Counting Before Acting. A Later Count Cannot Supply That Earlier Check.",
            "d": 1
        },
        {
            "q": "What Is The Risk In Calling A Win Proof Of Skill?",
            "s": "You Judge A Complicated Hand As Well Played Solely Because You Won The Pot.",
            "o": [
                "The Result May Hide A Decision Error",
                "The Result Proves The Opponent Misplayed",
                "The Result Establishes Your Exact Equity",
                "The Result Reveals The Full Opposing Range"
            ],
            "c": 0,
            "e": "You Can Win Even After A Mistake. Review What You Knew When You Acted To Evaluate The Decision.",
            "d": 2
        },
        {
            "q": "Which Response Keeps Your Table Limit?",
            "s": "Your Plan Allows One Table At A Time. You Are Still Seated At One Table When An Extra Seat Opens After A Win.",
            "o": [
                "Take Both While Ahead",
                "Add A Table For One Round",
                "Decline The Second Seat",
                "Count Only The New Table"
            ],
            "c": 2,
            "e": "A Second Active Seat Would Exceed The Limit. A Better Score Does Not Change The Count.",
            "d": 2
        },
        {
            "q": "Which Record Shows A Lapse In Attention?",
            "s": "After A Large Win You Want An Observation About Tracking The Next Hand.",
            "o": [
                "The Next Pot Was Smaller Than The Last",
                "I Missed The Next Raise While Celebrating",
                "The Next Winner Started With A Pair",
                "The Next Deal Began With A New Dealer"
            ],
            "c": 1,
            "e": "The Missed Raise Identifies A Gap In Tracking The Action. Review The Timing Without Assuming What Caused It.",
            "d": 2
        },
        {
            "q": "How Can You Check A Claim That Everyone Is Avoiding You?",
            "s": "You Won A Big Pot And Now Think Nobody Will Call Your Bets. You Have A Log Of Subsequent Actions.",
            "o": [
                "Look For A Call Facing Your Bet Since The Win",
                "Count How Many Chips You Won In That Pot",
                "Review How Many Players Watched The Win",
                "Check How Often You Called Before The Win"
            ],
            "c": 0,
            "e": "A Single Later Call Against Your Bet Challenges The Claim That Nobody Calls. A Small Sample Still Leaves Uncertainty.",
            "d": 3
        },
        {
            "q": "Which Comparison Detects Selective Review?",
            "s": "You Flag Hands For Review After Seeing The Result. You Wonder If You Overlook Winners. Your Log Includes All Won And Lost Hands.",
            "o": [
                "Count The Chips Won In The Flagged Hands",
                "Compare Session Length On Two Winning Days",
                "Compare The Share Flagged Within Each Result Group",
                "Check The Size Of Your Biggest Unflagged Pot"
            ],
            "c": 2,
            "e": "Divide Flagged Winners By All Winners And Flagged Losers By All Losers. A Difference Is A Reason To Inspect Your Selection.",
            "d": 3
        },
        {
            "q": "What Changed In Your Recorded Result?",
            "s": "You Were Ahead By 50. A Later Loss Of 20 Was Your Only Further Result.",
            "o": [
                "Your Gain Stayed At 50",
                "Your Gain Fell To 30",
                "Your Gain Rose To 70",
                "Your Result Became A Loss Of 20"
            ],
            "c": 1,
            "e": "The Loss Reduced Your Gain By 20 Even Though You Finished Ahead. Record Both Changes.",
            "d": 3
        },
        {
            "q": "Which Reason Justifies Updating A Pot Count?",
            "s": "After Winning A Prior Hand You Notice A New Bet In The Current One.",
            "o": [
                "Your Last Hand Ended In A Win",
                "New Chips Entered The Current Pot",
                "Your Running Result Is Positive",
                "You Feel More Confident Than Before"
            ],
            "c": 1,
            "e": "The Current Bet Changes The Pot. Your Prior Result And Confidence Do Not Add Chips To It.",
            "d": 2
        },
        {
            "q": "Which Claim Needs Evidence Beyond A Compliment?",
            "s": "A Friend Congratulates You On A Big Win And Calls Your Play Flawless. You Have Yet To Review The Hand.",
            "o": [
                "Every Decision In The Hand Was Correct",
                "A Friend Praised Your Play After The Win",
                "The Hand Ended In A Win",
                "The Review Is Still Pending"
            ],
            "c": 0,
            "e": "A Compliment Expresses An Opinion. Evaluate Each Decision Using The Information Available At The Time.",
            "d": 3
        },
        {
            "q": "How Can You Reduce Hindsight In A Review?",
            "s": "You Can Hide The Outcome In A Replay. You Want To Assess What You Knew Before Your Winning Call.",
            "o": [
                "Start At The Payout And Explain The Profit",
                "Pause Before The Call And Write Your Reasons",
                "Reveal The Other Cards Before Reviewing",
                "Judge The Call By The Final Board Alone"
            ],
            "c": 1,
            "e": "Pause At The Decision Before Revealing Later Information. Compare Your Reasons With The Evidence Then Available.",
            "d": 3
        },
        {
            "q": "Which Thought Turns A Win Into A Target To Chase?",
            "s": "Your Earlier Gain Shrinks. You Notice Yourself Wanting To Keep Playing Beyond Your Deadline.",
            "o": [
                "I Can Finish Below My Earlier Peak",
                "I Must Restore My Peak Before I Leave",
                "I Can Record The Change And Leave",
                "I Can Keep My Original Deadline"
            ],
            "c": 1,
            "e": "Trying To Restore A Peak Can Pull You Past Your Limit. Stop As Planned Even If The Peak Is Gone.",
            "d": 3
        },
        {
            "q": "Which Evidence Shows A Change In Decision Speed?",
            "s": "You Think You Respond Faster After Winning. Your Log Includes Decision Times And Outcomes For Comparable Spots.",
            "o": [
                "Compare Net Gains After Wins And Losses",
                "Count The Winning Hands In Each Session",
                "Compare Response Times After Wins And Losses",
                "Check The Number Of Players At Cash Out"
            ],
            "c": 2,
            "e": "Response Times Measure Speed. Compare Similar Decisions And Avoid Treating A Difference As Proof Of Cause.",
            "d": 1
        },
        {
            "q": "What Does A Run Of Folds Tell You?",
            "s": "After Your Win Three Opponents Folded To Your Next Bet. You Did Not See Their Cards Or Hear Their Reasons.",
            "o": [
                "They Folded To That Bet",
                "They Were Afraid Of Your Stack",
                "They Each Had A Weak Holding",
                "They Planned To Trap You Later"
            ],
            "c": 0,
            "e": "You Observed Three Folds. Their Holdings And Motives Remain Unknown.",
            "d": 3
        },
        {
            "q": "Which Plan Keeps Your Review Sample Independent Of Outcome?",
            "s": "You Want To Select Practice Hands Before You Learn Who Won Them. Replays Can Hide Results.",
            "o": [
                "Pick The Hands With The Largest Gains",
                "Pick Hand Numbers Before Revealing Results",
                "Pick The Hands That Ended In Losses",
                "Pick Wins That Made You Feel Proud"
            ],
            "c": 1,
            "e": "Choosing Hand Numbers In Advance Avoids Selecting By Result. Include The Chosen Hands Whatever Happened.",
            "d": 4
        },
        {
            "q": "What Does The Missing Note Mean?",
            "s": "You Won A Pot. The Box For Checking Your Opponent Count Is Blank And You Cannot Recall Whether You Checked.",
            "o": [
                "The Win Confirms The Check",
                "The Blank Proves A Skipped Check",
                "The Check Is Unconfirmed",
                "The Opponent Count Was Zero"
            ],
            "c": 2,
            "e": "A Blank Record Leaves The Action Uncertain. Mark It Unknown Unless Other Evidence Resolves It.",
            "d": 3
        },
        {
            "q": "Which Reply Resists Pressure To Show Off?",
            "s": "After A Win Someone Dares You To Ignore Your Limit To Prove You Are Confident.",
            "o": [
                "I Will Make One Exception",
                "I Will Match Your Stakes",
                "I Am Keeping My Limit",
                "I Can Use The Win To Go Higher"
            ],
            "c": 2,
            "e": "You Can Decline A Dare Without Defending Your Skill. A Challenge Leaves Your Limit In Place.",
            "d": 3
        },
        {
            "q": "Which Step Removes A Distraction After A Celebration?",
            "s": "Between Hands You Are Still Watching A Replay Of Your Last Win. Your Goal Is To Remove That Distraction.",
            "o": [
                "Keep It Open Beside The Game",
                "Replay The Finish With Sound",
                "Share The Clip During The Deal",
                "Close The Replay And Pause"
            ],
            "c": 3,
            "e": "Closing The Replay Removes The Competing Screen. Stay Out If You Are Still Distracted.",
            "d": 3
        },
        {
            "q": "How Should A Big Win Affect A Planned Day Off?",
            "s": "You Set Tomorrow Aside As A Day Away From Poker. Tonight You Win And Feel Eager To Return Early.",
            "o": [
                "Schedule A Short Session At Noon",
                "Keep Tomorrow Free From Poker",
                "Use The Morning For A Rematch",
                "Make An Exception For Lower Stakes"
            ],
            "c": 1,
            "e": "Your Planned Day Away Still Applies. A Win Does Not Require Another Session.",
            "d": 4
        },
        {
            "q": "Which Fact Remains True After Winning A Pot?",
            "s": "You Skipped A Planned Pause Before Acting And Then Won.",
            "o": [
                "You Skipped The Planned Pause",
                "The Win Counts As A Pause",
                "The Win Erases The Missed Step",
                "The Pause Was Taken Before Acting"
            ],
            "c": 0,
            "e": "A Later Result Cannot Change The Sequence Of Events. Record The Missed Step.",
            "d": 3
        },
        {
            "q": "Which Reason Shows Overconfidence After A Win?",
            "s": "You Review Why You Stopped Checking Your Assumptions.",
            "o": [
                "I Wrote Down A Read To Test Later",
                "I Checked A Read Against The Log",
                "I Asked What Would Change My Mind",
                "I Won So My Reads Must Be Right"
            ],
            "c": 3,
            "e": "Winning Does Not Confirm Every Read. Keep Testing Assumptions Against What You Observe.",
            "d": 4
        },
        {
            "q": "How Do The Two Completion Rates Compare?",
            "s": "Before Winning You Completed Eight Of Ten Planned Checks. Afterward You Completed Four Of Five.",
            "o": [
                "The Later Rate Was Half The Earlier Rate",
                "The Two Rates Cannot Be Compared",
                "The Later Rate Exceeded The Earlier Rate",
                "Both Groups Had The Same Completion Rate"
            ],
            "c": 3,
            "e": "Eight Of Ten And Four Of Five Both Equal Eighty Percent. The Smaller Count Came From Fewer Opportunities.",
            "d": 4
        },
        {
            "q": "Which Follow-Up Tests Your New Routine?",
            "s": "After Wins You Now Pause To Name The Current Street. You Want To Know Whether You Name It Correctly In Practice Replays.",
            "o": [
                "Count The Replays That End With A Win",
                "Compare The Sizes Of The Pots You Won",
                "Record How Exciting The Last Hand Felt",
                "Compare Your Street Labels With The Replay"
            ],
            "c": 3,
            "e": "Check Each Label Against The Actual Street In The Replay. This Measures Accuracy On The Skill You Practiced.",
            "d": 3
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-016: VARIANCE ZEN — Accepting swings
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-016': [
        {
            q: 'What is the most accurate one-sentence description of variance in poker?',
            s: 'A new serious player asks a coach to define the concept precisely.',
            o: [
                'Variance is bad luck that targets good players',
                'The unavoidable short-run gap between EV and results',
                'Variance is a flaw in shuffling algorithms',
                'Variance is another word for losing streaks',
            ],
            c: 1,
            e: 'Variance is symmetric and structural: it produces heaters exactly as readily as downswings and applies to everyone dealt cards. Internalizing that it shrinks only relative to sample size, tens of thousands of hands, resets expectations about what any single week can prove.',
            d: 1,
        },
        {
            q: 'Why do winning players NEED variance rather than merely tolerate it?',
            s: 'A frustrated student says he wishes poker had no luck at all.',
            o: [
                'They do not; luck-free poker would pay professionals more',
                'Variance is why weaker players win often enough to keep playing and paying',
                'Variance keeps rake low',
                'Variance only benefits recreational players',
            ],
            c: 1,
            e: 'In a pure-skill game the weaker side loses every time and rationally quits, as no ecosystem of profitable opponents can exist. The suckouts that hurt are the same mechanism that keeps the fish hopeful and funded; a professional\'s income is paid out of variance\'s existence.',
            d: 2,
        },
        {
            q: 'A player runs 8 buy-ins below all-in EV this month. Which conclusion is statistically and mentally sound?',
            s: 'His tracker shows solid decisions, positive expected value, and brutal all-in luck.',
            o: [
                'His game has secretly deteriorated in ways trackers cannot see',
                'The month is within normal variance for his volume',
                'He should switch sites or venues to change his luck',
                'He should tighten up drastically until results recover',
            ],
            c: 1,
            e: 'All-in EV deficits of this scale occur routinely in any honest sample of a grinder\'s career. Strategy changes should be driven by decision-quality evidence, not by which side of expectation the coin landed; chasing results with strategy changes converts variance into real losses.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Discouraged', triggerType: 'Running Below EV' },
        },
        {
            q: 'What does the gambler\'s fallacy predict a player will wrongly believe after losing six flips in a row?',
            s: 'He has lost six consecutive all-in coinflips this week.',
            o: [
                'That flips are 50/50 events with no memory',
                'That he is due because the deck owes a correction',
                'That sample size determines confidence',
                'That his flip results are within normal variance',
            ],
            c: 1,
            e: 'The gambler\'s fallacy is the intuition that independent events self-correct in the short run; in reality the next flip is 50/50 regardless of history. The danger is behavioral: feeling "due" licenses taking worse spots on the expectation that fate now owes payment.',
            d: 2,
        },
        {
            q: 'How does properly understanding variance change the emotional meaning of a downswing?',
            s: 'Two equally skilled players are in identical 20 buy-in downswings; one is calm, one is in crisis.',
            o: [
                'It does not; downswings feel identical to everyone',
                'Pre-accepted weather, not evidence about self-worth',
                'The calm player simply cares less about poker',
                'Understanding variance removes all pain from losing',
            ],
            c: 1,
            e: 'Expectation management is emotional management: an event you have genuinely accepted as inevitable arrives as a known cost, not a betrayal. The crisis player implicitly believed skill should exempt him, so the same math that the calm player budgeted for strikes him as injustice.',
            d: 3,
        },
        {
            q: 'What sample size mindset should govern conclusions about your own win rate?',
            s: 'A player wants to declare himself a 10bb/100 winner after 5,000 good hands.',
            o: [
                '5,000 hands is plenty; results are results',
                'Hold conclusions loosely for tens of thousands of hands',
                'Treat every practical sample as too noisy to estimate a personal win rate',
                'One live session is sufficient if it was long',
            ],
            c: 1,
            e: 'Standard deviations in no-limit hold\'em are enormous relative to win rates, so short samples are dominated by noise. Treating early results, good or bad, as provisional protects against both crushing false despair and expensive false confidence.',
            d: 3,
        },
        {
            q: 'Which daily practice most builds genuine (not merely intellectual) variance acceptance?',
            s: 'A student says he understands the math but still feels every beat as an injustice.',
            o: [
                'Rereading variance formulas until the feelings stop',
                'Repeated exposure with deliberate reframing',
                'Reduce high-variance all-ins so acceptance is challenged less often',
                'Watching other players take beats on stream',
            ],
            c: 1,
            e: 'Intellectual understanding lives in one system and emotional reaction in another; only repeated practice at the moment of the sting transfers the knowledge across. Each beat processed with the script is a training rep, and over months the initial flash of injustice genuinely shrinks.',
            d: 4,
            m: { tiltLevel: 'Medium', emotionalState: 'Frustrated', triggerType: 'Bad Beat' },
        },
        {
            q: 'A player says: "I accept variance when I lose flips, but three-outers on the river are different, those are unfair." What is the error?',
            s: 'He has constructed categories of "acceptable" and "unacceptable" luck.',
            o: [
                'No error; some beats genuinely violate probability',
                'Selective variance acceptance',
                'The error is accepting flips, which are also unfair',
                'River cards follow different mathematics than earlier streets',
            ],
            c: 1,
            e: 'All variance is the same phenomenon at different frequencies; rare events must occur at their rate or the probabilities would be false. The "unfair" category is where residual entitlement hides, and it will keep generating tilt until low-frequency outcomes are accepted as fully lawful.',
            d: 4,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is variance, stated in the plainest useful terms?',
            s: 'A new student asks you to define the word everyone keeps using.',
            o: [
                'The tendency of the cards to even out over a session, so that a bad run is followed by a good one',
                'The gap between results and expectation over any sample',
                'The amount of luck a particular player has, which differs from person to person',
                'The house edge built into every hand, which slowly pulls results downward',
            ],
            c: 1,
            e: 'Variance is simply the scatter of outcomes around what your decisions actually earned. It has no memory, no direction, and no preference for anyone, which is why a plain definition matters before any emotional work begins.',
            d: 1,
        },
        {
            q: 'How long can a winning player run below expectation without anything being wrong?',
            s: 'You have played correctly for two months and are down for the period.',
            o: [
                'No more than a few weeks, because a real edge shows itself quickly at any meaningful volume',
                'Months, and at low volume even longer',
                'Only briefly; a genuine edge should appear in any meaningful sample',
                'One month at most, after which a losing stretch is evidence of a leak',
            ],
            c: 1,
            e: 'The swings in poker are large relative to the edge, so break-even and losing stretches of many thousands of hands are routine for winners. Two months is well inside the range where nothing at all can be concluded from results.',
            d: 2,
        },
        {
            q: 'What does a player who has "accepted variance" actually do differently at the table?',
            s: 'A student says he accepts variance but still slams the table after losing a flip.',
            o: [
                'Nothing different, because acceptance is an internal state that does not have to show in behaviour',
                'Responds to an expected outcome as expected, without a reaction that spends energy',
                'Smiles after every loss, so that opponents cannot tell he is affected',
                'Talks about variance openly, so that the table knows he understands the game',
            ],
            c: 1,
            e: 'Acceptance is visible in the response, not the vocabulary. A player who truly expects to lose flips half the time has no reason to react when one goes wrong; the slam shows the expectation was never really there.',
            d: 2,
        },
        {
            q: 'Why is a coin flip that you lose not a mistake?',
            s: 'You got all in at fifty percent and lost, and part of you is sure you should have found a fold.',
            o: [
                'Because it was a mistake only if the opponent showed the winning hand, which is out of your control',
                'Because the decision was made on the information and odds available, and the outcome came later',
                'Because fifty percent means you should win every second time, and this was the losing turn',
                'Because in poker there are no mistakes, only outcomes',
            ],
            c: 1,
            e: 'The decision and the result are two different events. A play with positive expectation stays correct whether it wins or loses, and the urge to rewrite it as a mistake is hindsight trying to make randomness feel controllable.',
            d: 2,
        },
        {
            q: 'What is the danger of trying to explain every losing session?',
            s: 'You spend an hour after each loss hunting for the cause.',
            o: [
                'There is none, because every loss has a cause and finding it is what study is for',
                'You invent causes for randomness and then fix systems that were not broken',
                'The danger is only wasted time, since most explanations turn out to be correct',
                'The danger is that you stop looking for leaks, because variance becomes an excuse',
            ],
            c: 1,
            e: 'A losing session often has no cause beyond the deck. Insisting on a reason produces changes to sound strategy, and each of those changes is a real leak introduced to cure an imaginary one.',
            d: 3,
        },
        {
            q: 'How should you feel about a sample size of five hundred hands?',
            s: 'You are up big over five hundred hands and want to know what it means.',
            o: [
                'Encouraged, because five hundred hands is enough to show a genuine edge if the results are strong',
                'Neutral, because it says almost nothing',
                'Confident, because a large win over any sample is unlikely to be luck',
                'Suspicious, because a big win over a short sample usually reverses',
            ],
            c: 1,
            e: 'Five hundred hands is a rounding error in poker. The result over that span is dominated by which big pots happened to go your way, and reading anything into it, positive or negative, is a habit that will eventually mislead you.',
            d: 2,
        },
        {
            q: 'What is the honest way to think about a bad beat?',
            s: 'You lost a huge pot as a ninety percent favourite.',
            o: [
                'As an injustice, because ninety percent should hold and losing it means something went wrong',
                'As the ten percent arriving on schedule',
                'As a sign that you should have bet more to protect the hand',
                'As a debt the game owes you, which will be repaid in a later pot',
            ],
            c: 1,
            e: 'One in ten is not rare; it happens constantly at any volume. The beat feels like an outrage because it was large and vivid, but the frequency is exactly what the odds promised, and the game keeps no ledger.',
            d: 1,
        },
        {
            q: 'How does a player with a calm relationship to variance handle a downswing conversation with friends?',
            s: 'Your poker friends ask how the month has gone and you are down badly.',
            o: [
                'Avoid the question, because talking about a downswing makes it feel more real and harder to escape',
                'Answer plainly, because a downswing is a fact and not a confession',
                'Emphasize the bad beats, so that friends understand the loss was not your fault',
                'Change the subject to strategy, because results are private',
            ],
            c: 1,
            e: 'Shame about a downswing implies that results measure the player. A player who has separated decisions from outcomes can report a bad month the way he would report the weather, with no need for defence or concealment.',
            d: 3,
        },
        {
            q: 'What does the idea "the long run" actually promise?',
            s: 'A frustrated student says he has been waiting for the long run for a year.',
            o: [
                'That results will eventually match expectation exactly, so that patience is usually rewarded',
                'That results converge toward expectation, with no date attached',
                'That every bad beat is repaid by an equivalent suck-out at some later point',
                'That after enough hands, the current win rate predicts the next month\'s result within a narrow range',
            ],
            c: 1,
            e: 'The long run is a direction, not a destination. Results drift toward expectation as the sample grows, but there is no hand count at which variance switches off and no guarantee about what any particular year will hold.',
            d: 3,
        },
        {
            q: 'Why is "I am due" a dangerous thought?',
            s: 'After losing six flips in a row you feel the seventh must go your way.',
            o: [
                'It is not dangerous, because streaks do tend to correct and the feeling reflects a real tendency',
                'Because the deck has no memory, and the belief inflates every marginal spot',
                'Because saying it out loud jinxes the result',
                'Because opponents can hear it in your voice and exploit your confidence',
            ],
            c: 1,
            e: 'Each flip is independent; six losses change nothing about the seventh. The feeling of being owed leads to taking marginal spots as if they carried extra equity, which is how a run of bad luck gets converted into a run of bad decisions.',
            d: 2,
        },
        {
            q: 'How should a player think about a session where he played badly and won?',
            s: 'You made several clear errors and still finished up two buy-ins.',
            o: [
                'As a good session, because the result is what counts and the errors clearly did not matter',
                'As a bad session that variance happened to pay for',
                'As proof that the errors were not really errors, since they produced a profit',
                'As a lucky session that should be forgotten rather than studied',
            ],
            c: 1,
            e: 'Winning while playing badly is the most dangerous outcome in poker, because it rewards the wrong thing. The honest verdict is on the decisions, and the profit is a loan from variance that will be collected with interest.',
            d: 3,
        },
        {
            q: 'What is the appropriate emotional response to a downswing that is within normal expectation?',
            s: 'A simulation shows your current losing stretch happens to a player with your win rate about once a year.',
            o: [
                'Alarm, because a once-a-year event is rare enough to demand a full strategy review',
                'Calm, because a once-a-year event is something you will see many times in a career',
                'Anger, because once-a-year events should not happen to a player who works this hard',
                'Denial, because the simulation cannot account for the specific opponents you face',
            ],
            c: 1,
            e: 'Once a year means a long career will contain dozens of these stretches. Reframing the event from "rare disaster" to "regular feature of the job" is what allows the player to keep executing while it lasts.',
            d: 4,
        },
        {
            q: 'How does variance interact with the size of a player\'s edge?',
            s: 'A student asks why a bigger edge makes downswings shorter.',
            o: [
                'It does not; downswings are the same length for everyone because they are determined by the cards',
                'A larger edge pulls results toward expectation faster, so the same luck produces smaller, shorter swings',
                'A larger edge makes downswings longer, because skilled players take more marginal spots',
                'Edge and variance are unrelated, because one is skill and the other is luck',
            ],
            c: 1,
            e: 'Variance is the noise and edge is the signal. The stronger the signal, the less time it takes to dominate the noise, which is why improving your play is also the most reliable way to make variance feel smaller.',
            d: 4,
        },
        {
            q: 'What is the mistake in saying "I never win flips"?',
            s: 'A player is certain his flip record is far below average.',
            o: [
                'There is no mistake if his record really is below average, because some players are genuinely unlucky',
                'Memory keeps the losses and discards the wins, so the record he remembers is not the record',
                'The mistake is grammatical; the correct term is coin toss',
                'The mistake is accepting coin-flip lines when a skilled player should prefer lower-variance edges',
            ],
            c: 1,
            e: 'Painful outcomes are stored more vividly than pleasant ones, so recalled records skew negative for nearly everyone. A tracked record almost always shows something near fifty percent, and the feeling of being cursed is a memory artefact.',
            d: 2,
        },
        {
            q: 'How should you respond when variance turns sharply positive?',
            s: 'You have won eight sessions in a row and feel like a different player.',
            o: [
                'Take the streak as confirmation that your game has reached a new level and move up',
                'Enjoy it while treating it as the same noise, pointing the other way',
                'Slow down and play less, because a streak like this is likely to reverse soon',
                'Tell nobody, because talking about a heater ends it',
            ],
            c: 1,
            e: 'Positive variance feels like skill and negative variance feels like injustice, but both are the same phenomenon. A player who accepts downswings calmly has to accept upswings the same way, or the acceptance was never real.',
            d: 3,
        },
        {
            q: 'What is the role of a tracked results graph in variance acceptance?',
            s: 'A coach suggests you look at your all-time graph rather than the last week\'s.',
            o: [
                'Exclude the graph from review because results add noise without strategic information',
                'The long graph shows the swings in proportion, which the last week cannot',
                'The graph proves you are a winner, which is the reassurance you need to keep playing',
                'The graph shows where the downswings began, so that the causes can be found',
            ],
            c: 1,
            e: 'A week is a magnified slice in which every swing looks enormous. The full graph places the current stretch next to all the others that were survived, and perspective at that scale is the closest thing to acceptance you can see with your eyes.',
            d: 2,
        },
        {
            q: 'Why does understanding variance intellectually often fail to prevent frustration?',
            s: 'You can explain standard deviation and still feel furious after a beat.',
            o: [
                'Because the understanding is incomplete, and a full grasp of the mathematics would remove the frustration',
                'Because knowing a fact and having trained the reaction are two different things',
                'Because frustration sensitivity is mostly temperament and changes little through analysis',
                'Because the mathematics is wrong at the level of individual hands',
            ],
            c: 1,
            e: 'The reaction is produced by a fast emotional system that does not read textbooks. Acceptance is built by repeated exposure and repeated correct response, not by knowing more, which is why calm players are made at the table rather than in the classroom.',
            d: 3,
        },
        {
            q: 'How should you treat a losing session in which every decision was correct?',
            s: 'Your review finds nothing to change and you still lost three buy-ins.',
            o: [
                'Look harder, because a three buy-in loss must contain at least one mistake',
                'Log it as a good session, because the decisions were the part you controlled',
                'Treat it as bad luck that should be forgotten as quickly as possible',
                'Treat it as a warning that the games have become too tough',
            ],
            c: 1,
            e: 'A session is graded on decisions, and a session with correct decisions and a losing result is a win on the only scale that matters. Recording it that way is not consolation; it is the accurate accounting.',
            d: 3,
        },
        {
            q: 'What is the relationship between variance and the urge to change strategy?',
            s: 'You feel a pull to switch to a tighter style after a bad week.',
            o: [
                'The pull is reliable, because discomfort is a signal that the strategy needs adjustment',
                'The pull is usually variance asking for something to blame',
                'The pull should usually be followed, because adapting quickly is what winners do',
                'The pull is irrelevant, because strategy should rarely change once chosen',
            ],
            c: 1,
            e: 'Strategy changes should come from analysis, not from a bad week. When the impulse to change arrives right after losses, the losses are almost always the cause, and the change will be made against the very approach that was working.',
            d: 3,
        },
        {
            q: 'How does a player at peace with variance describe his job?',
            s: 'A student asks what a professional actually does for a living.',
            o: [
                'Wins money, because that is the only measurable outcome and the only one that pays',
                'Makes good decisions repeatedly and lets the results arrive on their own schedule',
                'Manages luck, because at the highest level everyone plays well and luck decides',
                'Avoids variance by playing only in soft games where the edge is large',
            ],
            c: 1,
            e: 'The professional controls the quality of decisions and nothing else. Describing the job that way is not modesty; it is the only description under which a bad month does not mean you failed at work.',
            d: 4,
        },
        {
            q: 'What is the danger of comparing your results with a friend\'s over the same period?',
            s: 'A friend with a similar game is up while you are down for the quarter.',
            o: [
                'None, because comparison shows which player is better and identifies who should study more',
                'A quarter is too short to separate skill from luck, so the comparison teaches nothing and costs confidence',
                'The danger is only to the friendship, because envy is corrosive',
                'The comparison is useful if the friend plays the same stakes and site',
            ],
            c: 1,
            e: 'Two players of equal skill will routinely diverge by many buy-ins over a quarter. Reading skill into that gap produces unearned confidence for one and unearned doubt for the other, and both distortions cost money.',
            d: 4,
        },
        {
            q: 'What does mastery of variance ultimately look like?',
            s: 'A student asks how he will know when he has truly made peace with the swings.',
            o: [
                'When bad beats no longer happen, because a master plays in a way that avoids them',
                'When results stop deciding how you feel about your play',
                'When you can predict which sessions will be winning ones and plan accordingly',
                'When you no longer track results, because a master has no need of them',
            ],
            c: 1,
            e: 'The swings never stop and the beats never get gentler. What changes is the link between outcome and self-assessment, and when that link is cut the same variance that once produced tilt produces nothing but the next hand.',
            d: 5,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-017: STUDY HABITS — Effective learning
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-017': [
        {
            q: 'Which study method produces the most durable improvement per hour invested?',
            s: 'A player has five weekly study hours and must choose how to spend them.',
            o: [
                'Passively watching training videos at high volume',
                'Active solving, marked-hand review, and feedback drills',
                'Reading forum debates about famous hands',
                'Watching the highest-stakes streams available',
            ],
            c: 1,
            e: 'Learning research is unambiguous: retrieval and self-generated answers with feedback outperform passive consumption several-fold. Videos feel productive because recognition is easy, but the skill built is watching, not deciding; deliberate practice targets the deciding.',
            d: 1,
        },
        {
            q: 'What is the ideal ratio relationship between playing and studying for a developing player?',
            s: 'A student plays 30 hours weekly and studies zero, wondering why he has plateaued.',
            o: [
                'Playing is studying; volume alone eventually teaches everything',
                'A meaningful dedicated study block (commonly 15-25 percent of poker time) is required',
                'Studying should exceed playing ten to one at all levels',
                'Established winners need much less study because results already validate their approach',
            ],
            c: 1,
            e: 'Unreviewed play reinforces existing habits, including the bad ones, which is exactly what a plateau is. The review loop, marking confusing spots in-game and resolving them off-table, is the conversion mechanism between raw hands played and actual improvement.',
            d: 2,
        },
        {
            q: 'How should a player choose WHAT to study next?',
            s: 'He owns three courses, two solvers, and a coaching library, and jumps randomly between topics.',
            o: [
                'Study whatever is newest, since the game evolves',
                'Let his own leak data set the next study priority',
                'Study the most advanced topic available to stay ahead',
                'Rotate topics alphabetically for balanced coverage',
            ],
            c: 1,
            e: 'Study ROI equals leak size times how often the spot occurs, which personal data reveals precisely. Random or novelty-driven study optimizes for interest rather than earnings; a boring frequent leak, like big-blind defense, usually outpays an exotic rare one by an order of magnitude.',
            d: 2,
        },
        {
            q: 'Why does reviewing hands immediately after a losing session often backfire?',
            s: 'A player opens his tracker at 2 a.m. still furious about the night\'s beats.',
            o: [
                'Hand histories are inaccurate until the next day',
                'The review is conducted by a tilted brain',
                'It does not backfire; heat improves honesty',
                'Trackers mislabel hands at night',
            ],
            c: 1,
            e: 'Review quality depends on the state of the reviewer, and post-loss emotion plus fatigue is the worst configuration available. The professional pattern is a brief note capture that night, then real analysis in tomorrow\'s calm hours, when hands can be graded on process rather than pain.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Frustrated', triggerType: 'Post-Session Rumination' },
        },
        {
            q: 'What is the purpose of spaced repetition in poker study?',
            s: 'A student masters preflop ranges each Sunday and has forgotten half by Friday.',
            o: [
                'It is a memorization gimmick with no poker application',
                'Revisit material at expanding intervals to resist forgetting',
                'It works only for language learning',
                'Its purpose is to make study feel harder',
            ],
            c: 1,
            e: 'The forgetting curve erases most unreinforced learning within days, which is why Sunday mastery evaporates by Friday. Scheduled re-exposure at expanding intervals is the most evidence-backed fix in learning science, converting fragile familiarity into durable recall.',
            d: 2,
        },
        {
            q: 'A player consumes solver outputs daily but cannot explain WHY the solver prefers its lines. What is the risk?',
            s: 'He memorizes "bet 33 percent here" across hundreds of nodes without grasping the underlying logic.',
            o: [
                'None; memorized outputs are all that matters in-game',
                'Brittle memorization without principles for new spots',
                'The risk is only that solvers might be wrong',
                'Solver study is inherently harmful',
            ],
            c: 1,
            e: 'Real hands land between memorized nodes, and interpolation requires principles rather than lookup tables. The productive solver workflow interrogates outputs, asking what features of the ranges drive the strategy, so the compressed understanding generalizes to unseen spots.',
            d: 4,
        },
        {
            q: 'What role should a study group play in a serious player\'s development?',
            s: 'A self-studier wonders whether joining a hand-history discussion group is worth the schedule cost.',
            o: [
                'None; groups leak your strategies to future opponents',
                'Expose blind spots, test reasoning aloud, and provide accountability',
                'Groups are useful only for absolute beginners',
                'Groups matter only for networking toward staking deals',
            ],
            c: 1,
            e: 'Articulating and defending analysis forces a depth of processing that silent study rarely reaches, and peers spot the assumptions you cannot see around. The accountability effect alone, scheduled sessions with people expecting your work, measurably raises study consistency.',
            d: 3,
        },
        {
            q: 'How should study intensity change during a brutal downswing?',
            s: 'A player mid-downswing wants to either study frantically for 6 hours daily or abandon study entirely.',
            o: [
                'Abandon study; downswings mean rest is all that matters',
                'Maintain the normal sustainable routine with emphasis on confirming fundamentals',
                'Triple study hours; suffering must be answered with grinding',
                'Study only the hands from the downswing itself',
            ],
            c: 1,
            e: 'Desperation-driven marathon study is emotionally motivated and poorly retained, while quitting study removes the main source of legitimate confidence. The steady middle path audits for real leaks, confirms the process is sound, and gives the player evidence-based grounds to keep executing.',
            d: 4,
            m: { tiltLevel: 'Medium', emotionalState: 'Desperate', triggerType: 'Downswing' },
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'What is the most common reason study time fails to improve results?',
            s: 'A student watches training videos for ten hours a week and his win rate has not moved.',
            o: [
                'Ten hours is not enough, because meaningful improvement requires closer to thirty hours a week',
                'Passive consumption is mistaken for practice',
                'The videos are for the wrong game format, which is a common mismatch',
                'Improvement takes years, so ten hours a week is working but has not yet shown',
            ],
            c: 1,
            e: 'Watching an expert think is pleasant and feels productive, but the skill is built by doing the thinking yourself and checking it. Study that never puts the student on the spot leaves the knowledge in the video.',
            d: 1,
        },
        {
            q: 'How should a study session begin?',
            s: 'You sit down with a free hour and open your hand history without a plan.',
            o: [
                'With whatever hand is most recent, because recency keeps the review relevant to current play',
                'With one specific question the session is meant to answer',
                'With a general read-through, because patterns emerge only when you are not looking for them',
                'With the biggest pot lost, because the largest mistakes cost the most',
            ],
            c: 1,
            e: 'An hour without a question becomes an hour of browsing. Naming the target first turns review into an experiment with a result, and a study habit that produces results is one that survives.',
            d: 2,
        },
        {
            q: 'What is the value of reviewing hands you won?',
            s: 'A student only marks losing hands for review.',
            o: [
                'Little, because winning hands were played correctly by definition and time is better spent on losses',
                'Won hands hide mistakes that the result rewarded',
                'Won hands are useful only for confidence, which should be built before a big session',
                'Won hands should be reviewed only if the pot was very large',
            ],
            c: 1,
            e: 'A pot won with a bad call is a mistake that feels like a triumph, and it is exactly the kind of error that survives for years unexamined. Marking hands by uncertainty rather than by result finds these.',
            d: 2,
        },
        {
            q: 'How does a solver fit into a healthy study routine?',
            s: 'A student runs a solver on every hand and copies the output without understanding it.',
            o: [
                'That is the correct use, because the solver is right and understanding is secondary to execution',
                'As a check on your own reasoning after you have committed to an answer',
                'As a replacement for reasoning, because human intuition is unreliable in complex spots',
                'As a tool for advanced players only, because beginners cannot interpret it',
            ],
            c: 1,
            e: 'The solver is a teacher only when there is a prediction to be corrected. Guess first, then check, and the gap between the two is where the learning happens; skip the guess and there is nothing for the answer to attach to.',
            d: 3,
        },
        {
            q: 'What is the problem with studying only when running badly?',
            s: 'Your study log shows sessions clustered after losing weeks and nothing after winning ones.',
            o: [
                'There is no problem, because losing is when motivation is highest and motivation should be used',
                'The study is driven by pain rather than by a plan, so it hunts for causes that may not exist',
                'The problem is that losing weeks leave you too tired to study effectively',
                'The problem is purely one of volume, since the total hours are too low',
            ],
            c: 1,
            e: 'Study that only happens after losses is looking for something to blame, and it will usually find a change to make whether or not one is needed. A schedule detached from results keeps the work honest.',
            d: 3,
        },
        {
            q: 'How should you handle a concept you have studied several times and still get wrong at the table?',
            s: 'You understand a spot perfectly in review and misplay it repeatedly under pressure.',
            o: [
                'Study it again, because the understanding is clearly incomplete and repetition will fix it',
                'Drill it under time pressure until the correct play is automatic',
                'Accept it as a permanent weakness and avoid the spot where possible',
                'Study a different concept, because this one may simply not suit your style',
            ],
            c: 1,
            e: 'Knowing a concept and executing it under pressure are separate skills, and the second is built only by repetition under conditions that resemble the table. More explanation cannot fix a retrieval problem.',
            d: 3,
        },
        {
            q: 'What is the role of a study group in improvement?',
            s: 'A student is unsure whether to join a group or keep working alone.',
            o: [
                'Groups are inefficient, because time is spent on other people\'s leaks instead of your own',
                'Having to explain your reasoning to others exposes gaps that solo study hides',
                'Groups are useful only for beginners, who need basic questions answered',
                'Groups are useful mainly for motivation, since the actual learning happens alone',
            ],
            c: 1,
            e: 'Reasoning that lives only in your head feels complete. Putting it into words for someone who will push back reveals the steps you skipped, and being challenged on a spot is a far stronger memory than reading about it.',
            d: 2,
        },
        {
            q: 'How should you decide what to study next?',
            s: 'There are dozens of topics and you keep choosing whichever seems most interesting.',
            o: [
                'Interest is the right guide, because you learn best what you enjoy studying',
                'Choose by measured cost, starting with the frequent spot you handle worst',
                'Choose the most advanced topic available, because that is where the edge lies',
                'Study everything in sequence from a course syllabus, because coverage matters most',
            ],
            c: 1,
            e: 'The topics that feel interesting are often the exotic ones, while the money leaks out through ordinary spots played slightly wrong many times a session. Choosing by frequency times error size directs effort where it pays.',
            d: 3,
        },
        {
            q: 'What is the danger of learning from too many sources at once?',
            s: 'You follow four coaches whose advice on the same spot conflicts.',
            o: [
                'There is none, because exposure to many views produces the most balanced understanding',
                'Conflicting frameworks leave you without a settled default under pressure',
                'The danger is that you will pick the wrong coach and follow bad advice',
                'The danger is cost, because four coaches is expensive',
            ],
            c: 1,
            e: 'At the table you need one answer quickly. A mind holding four partially absorbed systems produces hesitation and a blend that none of the coaches would endorse. Depth in one framework first, then breadth, is the order that works.',
            d: 3,
        },
        {
            q: 'How should note-taking work during study?',
            s: 'You highlight everything and never look at the highlights again.',
            o: [
                'Highlighting is enough, because the act of marking text fixes it in memory',
                'Write short rules in your own words and test yourself on them later',
                'Take no notes, because writing interrupts the flow of understanding',
                'Copy the coach\'s words exactly, because paraphrasing introduces errors',
            ],
            c: 1,
            e: 'Highlighting feels like learning and produces almost none. A rule rewritten in your own words has been processed once, and a rule you have to recall without looking has been processed in the way the table will demand.',
            d: 2,
        },
        {
            q: 'What is the right ratio between playing and studying for a developing player?',
            s: 'A student asks whether he should play less and study more.',
            o: [
                'Study should dominate, because playing without a complete understanding only reinforces errors',
                'Enough study to give each session a focus, and enough play to test it',
                'Playing should dominate, because experience is the only teacher that matters',
                'Equal hours, because balance is the safest default in the absence of better information',
            ],
            c: 1,
            e: 'Study without play produces knowledge that has never been tested; play without study produces habits that have never been examined. The ratio matters less than the loop: learn something, try it, review it, repeat.',
            d: 2,
        },
        {
            q: 'How should you respond when a study session reveals a large, embarrassing leak?',
            s: 'You discover you have been misplaying a common spot for years.',
            o: [
                'Use embarrassment about the wasted money as fuel to enforce the correction next time',
                'With interest, because a big found leak is the most valuable outcome study can have',
                'With scepticism, because a leak that large would have shown up in results before now',
                'By hiding it, because admitting a leak that size damages your reputation',
            ],
            c: 1,
            e: 'A leak found is a leak that stops costing money, and the bigger it was the more the discovery is worth. Frustration about the past changes nothing, and a student who punishes himself for finding leaks will soon stop finding them.',
            d: 3,
        },
        {
            q: 'What is the purpose of a written study log?',
            s: 'A coach asks you to record what you studied and what you concluded after each session.',
            o: [
                'To prove to the coach that the work was done',
                'To make progress visible and to stop the same question being re-solved from scratch',
                'To provide material for a future book or course',
                'To track hours, so that the study-to-play ratio can be monitored',
            ],
            c: 1,
            e: 'Without a log, the same spot is worked out repeatedly and the sense of progress depends on mood. A record of conclusions builds a personal reference, and looking back over months of it is the best antidote to feeling stuck.',
            d: 2,
        },
        {
            q: 'How should you study an opponent type rather than a spot?',
            s: 'You lose consistently to a particular style of player and want to fix it.',
            o: [
                'Avoid that player type, because some matchups are simply unfavourable',
                'Collect hands against that type, find the common thread, and build an adjustment',
                'Adopt that style yourself, because it is clearly effective',
                'Ask a coach for the general counter-strategy and apply it without reviewing your own hands',
            ],
            c: 1,
            e: 'A recurring loss to a style is a pattern, and patterns yield to evidence. Gathering the hands shows what the style is actually doing to you, and an adjustment built from that evidence sticks in a way a borrowed rule does not.',
            d: 3,
        },
        {
            q: 'What should you do when you cannot understand a concept after honest effort?',
            s: 'A particular idea refuses to make sense no matter how many times you read it.',
            o: [
                'Keep re-reading, because persistence eventually breaks through any barrier',
                'Find a different explanation or a simpler case, then return to the original',
                'Skip the concept, because if it were important it would be easier to understand',
                'Memorize the conclusion, since understanding is less important than knowing the answer',
            ],
            c: 1,
            e: 'A wall usually means a missing step, not a missing talent. A different framing or a smaller example supplies the step, and the original explanation often becomes obvious once it is in place.',
            d: 2,
        },
        {
            q: 'How does fatigue affect study?',
            s: 'You study late at night after long sessions and retain very little.',
            o: [
                'Fatigue is irrelevant to study, because reading requires less energy than playing',
                'Tired study is mostly wasted, so the hour is better spent sleeping and studying fresh',
                'Tired study is actually better, because the mind is less critical and absorbs more',
                'Fatigue matters only for memorization, not for conceptual understanding',
            ],
            c: 1,
            e: 'Learning is effortful in the same way playing is, and a tired mind does neither well. An hour of fresh study is worth several tired ones, and the discipline of putting the work where the energy is beats the discipline of doing it anyway.',
            d: 2,
        },
        {
            q: 'What is the right response to a coach who gives an answer you disagree with?',
            s: 'A respected coach says your line in a hand is wrong and you are sure it is right.',
            o: [
                'Defer, because the coach has more experience and disagreement is a sign of ego',
                'Ask for the reasoning, test it, and change your mind only if the reasoning holds',
                'Ignore the coach, because your read on the spot is the one that counts at the table',
                'Find another coach who agrees with you',
            ],
            c: 1,
            e: 'Coaches are usually right and sometimes wrong, and deference in both cases teaches nothing. Engaging with the argument produces either a corrected belief or a better-defended one, and both are improvements.',
            d: 3,
        },
        {
            q: 'How should you measure whether a study habit is working?',
            s: 'You have followed a study plan for three months and want to evaluate it.',
            o: [
                'By results, because the win rate over three months is the clearest evidence of improvement',
                'By whether specific spots you targeted are now played correctly under pressure',
                'By hours logged, because consistency is the main thing a habit provides',
                'By how confident you feel, since confidence reflects competence',
            ],
            c: 1,
            e: 'Three months of results is dominated by variance. The honest measure is whether the spots you set out to fix are fixed, which can be checked directly by reviewing recent hands in those spots.',
            d: 3,
        },
        {
            q: 'What is the value of teaching a concept to a weaker player?',
            s: 'A friend asks you to explain a topic you consider yourself competent in.',
            o: [
                'Little, because time spent teaching is time not spent learning',
                'Teaching forces you to organize the idea fully, which reveals what you only half know',
                'The value is social, because helping friends keeps the study group together',
                'Teaching is risky, because explaining your strategy gives it away',
            ],
            c: 1,
            e: 'Competence often turns out to be a collection of partly understood pieces that work in practice. Explaining them to someone with questions forces those pieces into a structure, and the places where the structure fails are the next things to study.',
            d: 2,
        },
        {
            q: 'How should you approach a new format you have never studied?',
            s: 'You are moving from cash games to tournaments and feel overwhelmed by how much is different.',
            o: [
                'Play a large volume first, because the differences will become clear through experience',
                'Learn the handful of structural differences first, then build outward from them',
                'Study everything available before playing a single hand',
                'Assume your cash skills transfer and adjust only when results demand it',
            ],
            c: 1,
            e: 'A new format looks vast because everything is unfamiliar at once. A few structural facts explain most of the differences, and learning those first gives the volume that follows something to attach to.',
            d: 3,
        },
        {
            q: 'What is the risk in studying advanced material before basics are automatic?',
            s: 'A beginner is working through a high-level course on multi-street bluffing.',
            o: [
                'None, because advanced material is more interesting and interest sustains study',
                'The advanced ideas get applied without the foundations that make them work',
                'The risk is only wasted time, since the material will make sense later',
                'The risk is confidence, because a beginner will feel discouraged by the difficulty',
            ],
            c: 1,
            e: 'Advanced plays depend on a range of basic judgments that the student has not yet built. Applied without them, the plays turn into expensive guesses, and the student concludes the material does not work.',
            d: 3,
        },
        {
            q: 'What does a mature study habit look like over a career?',
            s: 'A student asks whether professionals still study after years of winning.',
            o: [
                'No, because at some point the game is understood and study becomes unnecessary',
                'Continuous, structured learning as the game and opponents change',
                'Only during downswings, when something has clearly gone wrong',
                'Only when moving up in stakes, when new opponents demand new approaches',
            ],
            c: 1,
            e: 'The player who stops studying is passed by the players who did not, usually without noticing. A sustainable habit is smaller than a beginner\'s but never zero, and it is the reason some players keep winning for decades.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-018: TABLE IMAGE — Perception awareness
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-018': [
        {
            q: 'What is the correct definition of table image as a strategic concept?',
            s: 'A student uses the phrase constantly but cannot define it.',
            o: [
                'How well-dressed and confident you appear',
                'Each opponent\'s current model of your strategy',
                'Your lifetime results reputation',
                'The average of what the whole table thinks of everyone',
            ],
            c: 1,
            e: 'Image is opponent-specific and observation-based: each player runs a different model of you depending on what they have seen and remembered. Its strategic value is predictive, knowing their model of you tells you how they will interpret your next bet.',
            d: 1,
        },
        {
            q: 'You have been caught bluffing twice in the last 30 minutes. What is the correct exploitation of your new image?',
            s: 'The table now visibly distrusts your bets, and players are talking about your bluffs.',
            o: [
                'Bluff more; they will assume you cannot possibly bluff again',
                'Favor value bets and reduce bluffs while calls widen',
                'Tighten betting frequency for an orbit so opponents stop expecting another bluff',
                'Show your next three strong hands to reset the image manually',
            ],
            c: 1,
            e: 'Image exploitation is about second-level thinking: they think you bluff too much, so their calling ranges widen, which raises value-bet EV and craters bluff EV. Playing into their adjustment, not against your own caricature, is the profitable response.',
            d: 2,
        },
        {
            q: 'Against which opponent type is cultivating a table image nearly worthless?',
            s: 'A player carefully constructs a tight image at a table of drinking tourists playing their first session.',
            o: [
                'Aggressive professionals',
                'Players who are not observing or adjusting',
                'Tight elderly regulars',
                'Online players with tracking software',
            ],
            c: 1,
            e: 'Image is a message, and messages require a receiver; players focused on their own cards and cocktails are not decoding your folding frequency. Against non-observers, straightforward value-oriented play beats any image investment, which is pure cost with no audience.',
            d: 2,
        },
        {
            q: 'How does anchoring bias shape the image opponents form of you?',
            s: 'In your first orbit you showed down a wild three-barrel bluff; two hours of tight play later, opponents still call you "the maniac."',
            o: [
                'It does not; images update quickly with new evidence',
                'Vivid first impressions anchor and update slowly',
                'Anchoring applies only to bet sizing decisions',
                'Opponents forget everything within one orbit',
            ],
            c: 1,
            e: 'Human impression-formation overweights initial and vivid data, and a showdown bluff is both. Knowing this, early-session showdowns are disproportionately valuable advertising, and you should expect opponents\' models of you to lag your actual current strategy by a wide margin.',
            d: 3,
        },
        {
            q: 'What is the psychological trap of becoming attached to a "fearless bluffer" image?',
            s: 'A player has built a wild image he is proud of, and keeps bluffing even as the table adjusts to call everything.',
            o: [
                'There is no trap; consistency of image is paramount',
                'Identity capture: defending a persona after it stops paying',
                'The trap is that bluffing is inherently unprofitable',
                'The image will attract cheaters to his table',
            ],
            c: 1,
            e: 'An image is a rented billboard, useful only while it manipulates opponents profitably; the moment they adjust, its value inverts. When persona becomes identity, ego blocks the pivot to value-betting that the new table dynamic screams for, converting an edge into a leak.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Prideful', triggerType: 'Image Attachment' },
        },
        {
            q: 'A quiet tight player suddenly makes a huge river raise. How should your read incorporate his image management?',
            s: 'He has played 11 percent of hands over four hours and never raised a river.',
            o: [
                'Assume he is finally bluffing, since everyone bluffs eventually',
                'Weight the tight player\'s unusual line strongly toward value',
                'Ignore the history; each hand is independent',
                'Call to send a message about not being pushed around',
            ],
            c: 1,
            e: 'Behavioral consistency is strongest exactly where money peaks: tight players do not select their first river raise of the night as the moment to start bluffing. "Unprecedented action from a predictable player" is among the most reliable read categories in live poker, and it points firmly toward folding.',
            d: 3,
        },
        {
            q: 'How should awareness of your OWN image change after you win several big pots in a row?',
            s: 'You have dragged four consecutive significant pots, some at showdown, and the table has gone quiet around you.',
            o: [
                'Assume nothing changed; images require weeks to form',
                'Expect more folds and strength-heavy resistance',
                'Expect everyone to attack you out of jealousy',
                'Leave immediately before they adapt',
            ],
            c: 1,
            e: 'A visible heater manufactures a temporarily fearsome image, and fear shows up as over-folding and strength-only continues. That means bluffs print and thin value shrinks, the exact opposite adjustment most players make while euphoric, which is why image self-awareness pays.',
            d: 4,
        },
        {
            q: 'What is the mental-game skill underlying all image play?',
            s: 'A coach says image work is "empathy with a scorecard."',
            o: [
                'Acting talent from theater training',
                'Model what each specific opponent has actually observed',
                'Memorizing your own statistics',
                'Maintaining a single permanent persona across all games',
            ],
            c: 1,
            e: 'Image play fails most often through projection, assuming opponents noticed what you noticed and reason as you reason. The skill is running their model: an unobservant player saw nothing, a sharp regular saw everything, and your image-based moves must be addressed to the actual audience.',
            d: 4,
        },
        {
            q: 'You have been card-dead for two hours and shown down nothing. What image should you expect from an attentive opponent?',
            s: 'Your actual strategy has not changed, but your visible participation rate is unusually low.',
            o: [
                'A tight image based on the actions they observed',
                'No image at all, because card distribution is private information',
                'A loose image, because long quiet stretches look deceptive',
                'Your lifetime image, regardless of tonight\'s evidence',
            ],
            c: 0,
            e: 'Table image describes the evidence available to an opponent, not the hidden cause of that evidence. Card-deadness can therefore create a usable tight image even though it says nothing about your intended ranges.',
            d: 2,
        },
        {
            q: 'A new player joins after your two exposed bluffs. How much should those bluffs influence your plan against her?',
            s: 'She did not see either hand and nobody has discussed them since she sat down.',
            o: [
                'Fully; one table has one shared image of you',
                'Partly; chips remember how they were won',
                'None unless that information reaches her',
                'Only on the first hand she plays',
            ],
            c: 2,
            e: 'Images are held by people, not by the table as an entity. A late arrival cannot adjust to evidence she never received, so treating her like the opponents who saw the bluffs would be an unsupported assumption.',
            d: 2,
        },
        {
            q: 'Which observation is the strongest evidence that an opponent has actually adjusted to your image?',
            s: 'You suspect the cutoff now believes you are opening too many buttons.',
            o: [
                'He looks at you after every hand',
                'He mentions that you have won several pots',
                'He buys more chips before your blind',
                'A relevant change in how often he defends or three-bets',
            ],
            c: 3,
            e: 'An image matters strategically only when it changes behavior. Relevant action-frequency changes provide stronger evidence than attention, conversation, or stack management, none of which establishes a poker adjustment.',
            d: 3,
        },
        {
            q: 'You showed a large bluff, but the next three value bets were folded to. What is the best conclusion?',
            s: 'You expected the exposed bluff to generate immediate calls.',
            o: [
                'Reassess who saw it and look for actual adjustment',
                'The table is certainly setting a trap for you',
                'The bluff advertisement failed, so show every future hand',
                'Bet larger with all hands until someone calls',
            ],
            c: 0,
            e: 'Image hypotheses must be tested against behavior rather than treated as facts. Three folds may reflect weak ranges, different players, or no adjustment, so the disciplined response is more observation rather than an escalating attempt to manufacture calls.',
            d: 3,
        },
        {
            q: 'What is the main danger of using a single table-wide label for your image?',
            s: 'You describe yourself as "the tight player" without distinguishing among opponents.',
            o: [
                'The label is too difficult to remember during a hand',
                'It prevents you from changing seats',
                'Different opponents saw different evidence and update differently',
                'Tight images are usually strategically harmful',
            ],
            c: 2,
            e: 'One opponent may have seen your bluff, another only your folds, and a third may not be watching. Maintaining separate lightweight models avoids making a precise adjustment to an imaginary consensus.',
            d: 3,
        },
        {
            q: 'When is deliberately showing a folded or winning hand most defensible as image management?',
            s: 'You are considering giving away private information to shape later action.',
            o: [
                'Whenever the hand makes you look clever',
                'Whenever the pot was large',
                'Whenever a friend at the table asks',
                'When a predicted response repays the cost',
            ],
            c: 3,
            e: 'Showing is an investment, not entertainment: it has an immediate information cost and an uncertain future return. Without a defined observer, predicted adjustment, and likely opportunity to exploit it, keeping the hand private is superior.',
            d: 4,
        },
        {
            q: 'An opponent calls your river bet and says, "I knew you were bluffing," but you show value. What should you update?',
            s: 'The comment is spontaneous and consistent with several earlier light calls.',
            o: [
                'He may currently discount your value; keep verifying',
                'Assume every player now shares that belief',
                'Conclude that verbal statements usually reveal exact ranges',
                'Ignore it because table talk rarely contains information',
            ],
            c: 0,
            e: 'The statement and action jointly support an opponent-specific hypothesis that your bets are being under-credited. It is useful evidence, but not certainty or a table-wide fact, so subsequent decisions should remain responsive to new observations.',
            d: 3,
        },
        {
            q: 'How should a HUD statistic affect your understanding of table image in an online game?',
            s: 'A regular has thousands of hands on you, while a recreational player has only twelve.',
            o: [
                'Both opponents necessarily see the same image because the software is shared',
                'HUD data eliminates the need to observe current dynamics',
                'The regular may use long-term data; the newcomer, recent hands',
                'Recent actions rarely matter once a database exists',
            ],
            c: 2,
            e: 'A long-term statistical image and a short-term narrative image can coexist at the same table. Their weight depends on what each opponent has access to and actually uses, so identical actions need not produce identical responses.',
            d: 4,
        },
        {
            q: 'Why is a dramatic showdown often over-weighted in table-image analysis?',
            s: 'One unusual bluff is remembered more vividly than twenty routine folds.',
            o: [
                'Showdowns reveal nothing because cards are random',
                'Routine folds are usually more important than revealed cards',
                'Players calculate exact Bayesian weights for every hand',
                'Vivid evidence is remembered beyond its true frequency',
            ],
            c: 3,
            e: 'Availability and salience biases make vivid exposed hands disproportionately influential. The effect is useful only if you recognize that opponents may remember the story rather than estimate the underlying frequency accurately.',
            d: 3,
        },
        {
            q: 'You have a tight image, but a strong regular keeps folding the big blind at normal rates. What is the best adjustment?',
            s: 'Your image-based steal hypothesis has not appeared in his behavior.',
            o: [
                'Keep opening based on his real defense rate, not your assumed image',
                'Open every button until he proves he can call',
                'Tell him that you have been playing tight',
                'Reduce steals for an orbit to preserve the tight image for a later, larger pot',
            ],
            c: 0,
            e: 'An image is valuable through its measured effect, not as a reward for prior discipline. If the predicted over-fold is absent, expanding beyond what the actual defense rate supports turns a sound hypothesis into wishful exploitation.',
            d: 4,
        },
        {
            q: 'What distinguishes an image adjustment from a strategy leak?',
            s: 'After being seen bluffing, you consider tightening your betting range.',
            o: [
                'An image adjustment must last for the rest of the session',
                'A leak usually involves losing a showdown',
                'It tracks demonstrated behavior and changes when that behavior changes',
                'There is no meaningful distinction',
            ],
            c: 2,
            e: 'Good exploitation is conditional and monitored. The same value-heavy shift becomes a leak if it continues after opponents stop calling wider or if it was based only on an imagined reaction in the first place.',
            d: 4,
        },
        {
            q: 'At a multiway table, who should matter most when evaluating whether your loose image increases a value bet?',
            s: 'Three opponents remain, but only one must decide whether to call your river bet.',
            o: [
                'The player who has known you longest outside poker',
                'The average opinion of all players who were dealt in',
                'The dealer, because the dealer saw every hand',
                'The current decision-maker and what that player observed',
            ],
            c: 3,
            e: 'Image analysis should follow the decision path. Other players may affect future hands, but the current bet earns or loses money through the range and beliefs of the opponent who is choosing now.',
            d: 2,
        },
        {
            q: 'What is a reliable way to track table image without overloading attention?',
            s: 'You want opponent-specific awareness but cannot maintain elaborate narratives for nine players.',
            o: [
                'Keep one or two decision-relevant observations per opponent',
                'Assign everyone a permanent personality type on the first orbit',
                'Memorize every folded hand you might have held',
                'Ask each opponent directly how they perceive you',
            ],
            c: 0,
            e: 'Compact notes such as "saw two bluffs" or "joined after heater" preserve the information that can change a future decision. Elaborate stories create false precision and consume attention needed for the current hand.',
            d: 2,
        },
        {
            q: 'You normally play aggressively, but today the table has seen only your strong hands. Which statement is strategically correct?',
            s: 'Your self-image and your observed image have diverged.',
            o: [
                'Opponents should know your normal style from intuition',
                'Your intent determines image more than exposed actions',
                'Use the image their evidence supports, not your self-image',
                'Avoid all bluffs until another session',
            ],
            c: 2,
            e: 'Opponents cannot respond to unobserved frequencies. A player who thinks of himself as loose can still possess a tight image today, and profitable adjustments begin by separating personal identity from the information available at this table.',
            d: 3,
        },
        {
            q: 'Why can trying to "balance your image" after every exposed hand be costly?',
            s: 'After showing value, you feel compelled to bluff soon so nobody labels you tight.',
            o: [
                'Opponents update slowly, so a deliberate counter-move after each showdown keeps them uncertain',
                'Balance applies only to tournament poker',
                'Exposed value hands make future bluffs less credible for the rest of the session',
                'It lets the last result dictate a context-free next action',
            ],
            c: 3,
            e: 'Image is an input, not a command. Compensating mechanically turns a descriptive observation into emotional sequencing, and attentive opponents can exploit the forced switch as easily as any other pattern.',
            d: 4,
            m: { tiltLevel: 'Low', emotionalState: 'Self-Conscious', triggerType: 'Showdown Exposure' },
        },
        {
            q: 'An opponent accuses you of always having it after you value-bet twice. What is the disciplined use of that comment?',
            s: 'You are considering a bluff in a later, unrelated pot against the same player.',
            o: [
                'Treat it as a hypothesis and require behavior plus a sound spot',
                'Bluff the very next hand regardless of cards or board',
                'Assume he is reverse-telling you and will call everything',
                'Ignore all speech as strategically meaningless',
            ],
            c: 0,
            e: 'Table talk can reveal a model, but a model is not permission to abandon hand selection. The best use is to combine the clue with observed folds and a technically credible candidate, then monitor the result without becoming attached to the read.',
            d: 4,
        },
        {
            q: 'How quickly should you expect a sharp opponent to update an outdated image?',
            s: 'You shifted from a loose first hour to a disciplined second hour.',
            o: [
                'Only after a large contradictory showdown, because first impressions resist ordinary evidence',
                'Exactly after three hands, regardless of evidence',
                'Update speed varies; infer it from changed responses',
                'Only after you announce the change',
            ],
            c: 2,
            e: 'Good opponents update faster than inattentive ones, yet even they need evidence. Because there is no universal expiry time, the practical signal is a change in how they defend, call, or attack you.',
            d: 3,
        },
        {
            q: 'What is the image implication of playing in an anonymous online pool?',
            s: 'Opponent identities reset and players cannot retain long-term notes between tables.',
            o: [
                'Your permanent personal brand becomes more important',
                'Every player has access to your lifetime statistics',
                'Treat each new orbit as a fresh image because recent actions dominate memory',
                'Long-term reputation fades, but session-level image still matters',
            ],
            c: 3,
            e: 'Anonymity shortens the memory horizon rather than eliminating perception. Current opponents may still react to visible recent actions, so image work becomes local and temporary instead of reputation-based.',
            d: 2,
        },
        {
            q: 'You suspect your aggressive image will earn a thin river call. What should happen before you bet?',
            s: 'The value margin is close and the opponent has seen several large bluffs.',
            o: [
                'Estimate whether wider calls add enough worse hands',
                'Bet automatically because image usually increases calls',
                'Choose the largest possible size to maximize the image effect',
                'Show a bluff first, even if it requires losing the current pot',
            ],
            c: 0,
            e: 'Image does not replace range analysis; it modifies it. A thin value bet remains valid only when the anticipated adjustment adds enough worse calls and the size is appropriate for that adjusted range.',
            d: 5,
        },
        {
            q: 'Which practice best prevents confirmation bias in table-image reads?',
            s: 'You believe an opponent sees you as a bluffer and notice every light call.',
            o: [
                'Count only hands that reach showdown',
                'Change your read whenever you lose a pot',
                'Record behavior that contradicts the image hypothesis',
                'Avoid forming image hypotheses at all',
            ],
            c: 2,
            e: 'A useful model must risk being wrong. Tracking predictions that fail, not just memorable confirmations, prevents a favorite story from surviving after the opponent\'s actual decisions have contradicted it.',
            d: 4,
        },
        {
            q: 'What is wrong with sacrificing a clearly profitable play solely to preserve a desired image?',
            s: 'You consider folding a strong value hand so opponents keep thinking you are cautious.',
            o: [
                'Nothing; image value usually exceeds one pot',
                'It is wrong only in cash games',
                'The image will be stronger if you show the fold',
                'Uncertain future image value may not repay immediate EV',
            ],
            c: 3,
            e: 'Image investments need the same expected-value discipline as any other decision. Giving up known profit for a vague future benefit is usually an ego-driven performance rather than a measured strategic trade.',
            d: 5,
        },
        {
            q: 'What is the best post-session review question for improving table-image awareness?',
            s: 'You want review notes that create better predictions next session.',
            o: [
                'Compare their evidence, your prediction, and action',
                'Did I look confident while stacking chips?',
                'How many hands did I show to the table?',
                'Did opponents compliment my playing style?',
            ],
            c: 0,
            e: 'Review improves image skill by comparing a specific information set and behavioral prediction with evidence. That process calibrates perspective-taking; appearance, compliments, and raw show counts do not test whether a model helped a decision.',
            d: 4,
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-019: AUTOPILOT ESCAPE — Staying present
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-019': [
        {
            "q": "Which Action Shows Autopilot In This Drill?",
            "s": "You Are Practicing The Habit Of Checking Current Conditions Before Acting. One Decision Uses A Familiar Pattern Without A Fresh Check.",
            "o": [
                "Choosing The Same Action After Comparing Both Spots",
                "Copying An Earlier Action Without Reviewing This Spot",
                "Checking The Current Stacks Before Repeating A Size",
                "Recalling A Similar Hand And Checking What Changed"
            ],
            "c": 1,
            "e": "The Missing Step Is Checking The Current Situation. Repeating An Action After A Fresh Evaluation Can Still Be Deliberate.",
            "d": 1
        },
        {
            "q": "Which Cue Occurs At The Start Of Each Hand?",
            "s": "You Want A Reliable Reminder To Scan The Table Once Per Hand, Before Your First Voluntary Decision.",
            "o": [
                "The First Pot You Win Each Orbit",
                "A New Staff Dealer Taking Over",
                "The New Deal At Your Table",
                "An Opponent Showing A Bluff"
            ],
            "c": 2,
            "e": "A New Deal Marks Each Hand. Wins, Dealer Changes And Shown Bluffs Do Not Occur Once Per Hand.",
            "d": 2
        },
        {
            "q": "How Can You Check A Familiar Table For Changes?",
            "s": "You Recognize Most Players And Almost Reuse Last Week’s Notes Without Looking. Today Two Seats Have Changed.",
            "o": [
                "Copy The Prior Lineup Into Today’s Record",
                "Compare Today’s Lineup With The Notes",
                "Check Only The Name Of The Card Room",
                "Use Your Last Result To Estimate The Lineup"
            ],
            "c": 1,
            "e": "Look For The Two Changed Seats And Treat The New Occupants As Separate Players. Familiar Surroundings Do Not Establish The Current Lineup.",
            "d": 3
        },
        {
            "q": "Which Check Tests Whether You Tracked The Action?",
            "s": "You Want To Know What You Remember From The Most Recent Practice Hand Before Opening Its Replay.",
            "o": [
                "Compare Your Final Stack With Your Starting Stack",
                "Rate How Focused You Felt During The Hand",
                "List The Actions In Order And Check The Replay",
                "Recall The Board Without Reviewing The Bets"
            ],
            "c": 2,
            "e": "Compare Your Recollection With The Recorded Sequence. A Mismatch Identifies A Detail To Recheck Without Establishing Why You Missed It.",
            "d": 2
        },
        {
            "q": "Why Should You Recheck A Studied Default?",
            "s": "A Training Example Assumed Equal Stacks. In The Current Exercise One Stack Is Much Shorter. You Are About To Copy The Example.",
            "o": [
                "The Shorter Stack Proves A New Action Is Best",
                "The Original Example Has Become Invalid",
                "The Same Cards Require The Same Play",
                "The Stack Assumption Has Changed"
            ],
            "c": 3,
            "e": "A Different Stack Can Change The Decisions Available. Recheck The Assumptions Before Applying The Example. The Change Alone Does Not Identify A Best Action.",
            "d": 4
        },
        {
            "q": "What Can You Track While You Are Out Of A Hand?",
            "s": "You Feel Bored After Several Folds. You Want A Specific Observation Task That Does Not Require Entering Another Pot.",
            "o": [
                "Enter A Pot To See How The Players Respond",
                "Record The Positions Of The Opening Raises",
                "Switch To A Different App Until You Play",
                "Review The Week’s Profit Instead Of The Table"
            ],
            "c": 1,
            "e": "Opening Positions Are Visible While You Are Out Of The Hand. Recording Them Gives You An Observation Task Without Changing Your Entry Decisions.",
            "d": 2
        },
        {
            "q": "How Can You Practice Returning After A Distraction?",
            "s": "In A Practice Replay You Notice Your Attention Has Wandered. Your Goal Is To Rejoin The Current Decision Accurately.",
            "o": [
                "Skip To The Result And Grade The Pot Size",
                "Repeat The Previous Hand From Memory",
                "Pause And Reconstruct The Action You Missed",
                "Resume From The Next Hand Without Checking"
            ],
            "c": 2,
            "e": "Use The Replay To Recover The Missing Actions Before You Continue. This Exercise Tests Reconstruction Without Assuming Why Attention Shifted.",
            "d": 3
        },
        {
            "q": "What Can You Learn From An Automatic Fold?",
            "s": "You Folded Without Reading The Prior Action. The Decision Is Final And You Have No Analysis Of The Alternatives.",
            "o": [
                "Mark The Missed Step And Reset For The Next Hand",
                "Assign The Fold A Loss Of One Big Blind",
                "Compensate By Playing The Next Hand",
                "Assume The Fold Was Correct Because You Saved Chips"
            ],
            "c": 0,
            "e": "The Skipped Check Is Known. The Value Of A Different Action Is Unknown. Mark The Hand For Review And Avoid Carrying A Guess Into The Next Decision.",
            "d": 3
        },
        {
            "q": "Which Scan Covers The Current Decision?",
            "s": "Your Practice Checklist Requires Position, Stacks, Prior Action And The Choice You Face. You Want One Brief Check Before Acting.",
            "o": [
                "Name The Seat, Board, Result And Session Length",
                "Recall The Last Hand And Your Usual Response",
                "Name The Seat, Stacks, Action And Decision",
                "Check The Pot, Your Mood And The Clock"
            ],
            "c": 2,
            "e": "Verify All Four Items Against The Current Hand. A Prior Example Or A Partial List Can Leave Out Information The Checklist Requires.",
            "d": 2
        },
        {
            "q": "Which Change Addresses Both Phone Interruptions And Idle Time?",
            "s": "You Keep Missing Opening Actions While Checking Your Phone. You Want Fewer Alerts And A Table Task Between Decisions.",
            "o": [
                "Silence The Phone And Review Your Message History",
                "Silence The Phone And Track Opening Positions",
                "Track Opening Positions With Alerts Still On",
                "Leave The Phone Visible And Check Each Alert"
            ],
            "c": 1,
            "e": "Silencing Addresses Alerts. Tracking Openers Gives You A Table Task. Each Other Choice Leaves At Least One Goal Unmet.",
            "d": 2
        },
        {
            "q": "Which Observation Argues Against Adding A Table?",
            "s": "You Set A Rule To Add A Practice Table Only When You Can Follow The Action On All Current Tables.",
            "o": [
                "You Missed Several Raises On A Current Table",
                "You Have An Empty Space On Your Screen",
                "The Practice App Supports More Tables",
                "Your Last Three Practice Hands Were Winners"
            ],
            "c": 0,
            "e": "Missing Raises Fails The Tracking Requirement. Screen Space And Recent Results Cannot Establish That You Followed The Action.",
            "d": 3
        },
        {
            "q": "Why Use A Reset After Winning A Large Pot?",
            "s": "You Are Still Counting The Chips You Won And Miss Who Opened The Next Hand. Your Routine Calls For A Reset After A Missed Action.",
            "o": [
                "The Missed Action Triggers Your Routine",
                "Winning Changes The Rules For The Next Hand",
                "The Size Of The Win Predicts The Next Deal",
                "The Previous Result Proves Your Process Was Sound"
            ],
            "c": 0,
            "e": "The Trigger Is The Missed Action. Shift Attention To The Current Hand And Confirm The Sequence Before Deciding.",
            "d": 3
        },
        {
            "q": "Which Goal Measures Your Own Observation Work?",
            "s": "You Want A Goal For Each Orbit That You Can Meet Without Winning A Pot Or Being Dealt A Particular Hand.",
            "o": [
                "Win One Pot During Each Orbit",
                "Reach One Showdown During Each Orbit",
                "Receive A Suited Connector Each Orbit",
                "Log One Observed Action Per Orbit"
            ],
            "c": 3,
            "e": "An Observation Can Be Recorded While You Are Out Of A Pot. The Other Goals Depend On Results, Participation Or The Cards You Receive.",
            "d": 2
        },
        {
            "q": "When Does Your Break Rule Apply?",
            "s": "You Precommitted To Sit Out After Two Failed Resets. You Tried Twice And Still Cannot Follow The Action.",
            "o": [
                "Wait For A Third Failed Reset To Confirm",
                "Play Until The Next Change Of Dealer",
                "Use The Next Pot Result As The Deciding Factor",
                "Sit Out Now And Reassess Before Returning"
            ],
            "c": 3,
            "e": "Two Failed Resets Meet Your Rule. Take The Break And Stop If You Still Cannot Follow The Action.",
            "d": 4
        },
        {
            "q": "What Should A Brief Note Capture?",
            "s": "You Noticed Yourself Rushing After A Phone Alert. You Want To Preserve The Trigger And The First Observable Change For Later Review.",
            "o": [
                "Final Session Result And Number Of Hands",
                "A List Of Every Player Who Was Present",
                "Phone Alert Followed By Faster Decisions",
                "The Size Of Your Biggest Winning Pot"
            ],
            "c": 2,
            "e": "Record The Alert And The Change In Pace. Their Order Gives You A Pattern To Check Again Without Proving That The Alert Caused It.",
            "d": 2
        },
        {
            "q": "What Would Make Repeated Bet Sizes Evidence Of Autopilot?",
            "s": "You Used The Same Flop Size In Several Practice Hands. You Want To Distinguish A Deliberate Pattern From An Unchecked Habit.",
            "o": [
                "The Replays Show Identical Sizes In Several Hands",
                "Two Different Opponents Called The Same Size",
                "You Copied The Size Without Evaluating Each Spot",
                "The Same Size Won Pots On Different Boards"
            ],
            "c": 2,
            "e": "Identical Sizes Alone Do Not Tell You How The Decisions Were Made. Skipping Evaluation Is Direct Evidence Of The Habit Being Tested.",
            "d": 3
        },
        {
            "q": "Which Part Of Your Recall Needs Checking?",
            "s": "You Correctly Reconstruct Each Board But Cannot Recall Who Acted Or Which Bets Were Made.",
            "o": [
                "The Betting Sequence And The Players Involved",
                "The Suit And Rank Of Every Community Card",
                "The Number Of Cards In A Standard Deck",
                "The Final Profit For The Whole Session"
            ],
            "c": 0,
            "e": "The Gap Concerns Actions And Actors. Compare Them With The Record Before Drawing Any Conclusion About The Cause Of The Gap.",
            "d": 3
        },
        {
            "q": "Which Break Matches Your Plan?",
            "s": "You Set Aside Ten Minutes Away From Screens And Poker Analysis After A Long Practice Block.",
            "o": [
                "Review A Hand History On Your Phone",
                "Step Away From The Screen And Take A Short Walk",
                "Watch A Strategy Clip Without Taking Notes",
                "Study A Printed Chart Of Opening Ranges"
            ],
            "c": 1,
            "e": "A Walk Away From The Screen Meets Both Conditions. The Printed Chart Avoids A Screen But Continues The Poker Study.",
            "d": 2
        },
        {
            "q": "How Should You Respond To The Failed Check?",
            "s": "You Tried An Observation Task And Still Lost Track Of The Action. Your Rule Is To Pause When Tracking Fails.",
            "o": [
                "Conclude That Fatigue Was The Cause",
                "Pause Because The Tracking Check Failed",
                "Conclude That Boredom Was The Cause",
                "Continue Until You Can Identify The Cause"
            ],
            "c": 1,
            "e": "The Check Shows That Tracking Still Failed. It Does Not Distinguish Fatigue From Boredom. You Can Follow Your Pause Rule Without Diagnosing The Cause.",
            "d": 4
        },
        {
            "q": "What Does A Brief Reason Test?",
            "s": "You Ask Yourself To State One Current Fact Supporting Your Choice Before Acting. You Can Do So Without Delaying The Game.",
            "o": [
                "Whether You Can Connect The Choice To This Spot",
                "Whether The Choice Has The Highest Expected Value",
                "Whether Your Opponent Will Agree With Your Reason",
                "Whether The Next Card Will Reward Your Choice"
            ],
            "c": 0,
            "e": "Naming A Relevant Fact Checks Whether Your Reason Refers To This Situation. One Reason Alone Cannot Establish The Best Play.",
            "d": 3
        },
        {
            "q": "Which Cue Could Interrupt A Repeated Error Earlier?",
            "s": "Replay Shows That You Click Call Before Reading The Raise Size. You Usually Notice The Omission After The Result.",
            "o": [
                "Check The Pot Only After Seeing The Result",
                "Count The Missed Sizes At The End Of The Week",
                "Check The Raise Size Before Clicking Call",
                "Review Your Final Stack After The Session"
            ],
            "c": 2,
            "e": "Put The Check Before The Click That Finalizes The Decision. Later Counts Can Help Review But Cannot Interrupt That Click.",
            "d": 4
        },
        {
            "q": "What Should A Familiar Board Prompt You To Compare?",
            "s": "A Replay Shows The Same Flop As Yesterday’s Drill But A Different Sequence Of Bets Before The Flop.",
            "o": [
                "Copy Yesterday’s Response Because The Flop Matches",
                "Compare The Prior Actions Before Using The Example",
                "Assume Both Players Have The Same Range As Before",
                "Discard The Current Action And Study Only The Board"
            ],
            "c": 1,
            "e": "The Board Matches And The Earlier Actions Differ. Check Whether The Earlier Example Still Applies Before Using It.",
            "d": 3
        },
        {
            "q": "Which Hotkey Routine Keeps Your Decision Check?",
            "s": "Your Practice Goal Is To Use A Shortcut Without Skipping The Step Of Confirming The Action And Amount.",
            "o": [
                "Press The Key And Check The Amount In Replay",
                "Confirm The Amount But Ignore The Action Label",
                "Choose The Key From The Previous Hand’s Layout",
                "Confirm The Action And Amount Before The Keypress"
            ],
            "c": 3,
            "e": "A Shortcut Changes How You Enter A Decision. Verify Both The Action And The Amount Before Committing It.",
            "d": 3
        },
        {
            "q": "When Should You Schedule A Preventive Break?",
            "s": "Your Recent Logs Show Missed Actions Starting Around Minute Ninety. You Want A Break Before That Usual Point.",
            "o": [
                "At Minute Eighty Of The Session",
                "At Minute Ninety Of The Session",
                "At Minute One Hundred Of The Session",
                "After The First Missed Action Is Recorded"
            ],
            "c": 0,
            "e": "Minute Eighty Is Before The Recorded Onset. The Other Timed Options Are At Or After It. Waiting For A Miss Is Reactive.",
            "d": 3
        },
        {
            "q": "How Can You Avoid Using Old Notes On Autopilot?",
            "s": "A Note Calls An Opponent Passive. Today You Have Observed Several Raises. You Want To Check The Label Against Current Evidence.",
            "o": [
                "Apply The Old Label Without Checking",
                "Replace The Label With A Firm Opposite Read",
                "Ignore The Observed Raises Until You Lose A Pot",
                "Compare Today’s Actions With The Old Note"
            ],
            "c": 3,
            "e": "Use The Old Note As A Starting Point And Record What Has Changed. A Few Raises Warrant A Check Without Establishing A New Permanent Label.",
            "d": 4
        },
        {
            "q": "What Should You Check After Moving Tables?",
            "s": "Your Seat Number And Stakes Stay The Same. The Opponents And Their Stacks Are Different.",
            "o": [
                "Apply The Prior Lineup For One More Orbit",
                "Use The Old Stack Sizes Until Showdown",
                "Copy The Last Hand From The Previous Table",
                "Review The New Lineup And Current Stacks"
            ],
            "c": 3,
            "e": "The New Players And Stack Sizes Are Current Inputs. A Matching Seat Number Does Not Transfer The Old Table State.",
            "d": 2
        },
        {
            "q": "Which Measure Tracks Recovery From Drift?",
            "s": "You Record When You First Miss An Action And When You Resume Accurate Tracking. You Want To Compare Recovery Across Practice Blocks.",
            "o": [
                "Time From The First Miss To Accurate Tracking",
                "Total Money Won During Each Practice Block",
                "Number Of Hands Dealt During The Block",
                "Time From The Start To The First Winning Hand"
            ],
            "c": 0,
            "e": "Subtract The Time Of The First Miss From The Time Accurate Tracking Resumes. That Interval Measures Recovery As Defined In Your Log.",
            "d": 3
        },
        {
            "q": "How Can A Winning Streak Hide A Skipped Check?",
            "s": "Your Results Improve, But The Replays Show Repeated Decisions Made Before Reading The Bet Amount.",
            "o": [
                "Winning Shows The Amount Was Unnecessary",
                "The Replays Lose Their Value When You Win",
                "The Missing Check Matters Only In Losing Pots",
                "The Results Can Look Good Despite The Omission"
            ],
            "c": 3,
            "e": "A Favorable Result And A Missed Step Can Occur In The Same Hand. Review The Sequence Even When The Pot Was Won.",
            "d": 4
        },
        {
            "q": "How Can You Turn A Missed Detail Into A Future Cue?",
            "s": "You Used A Default Response Before Noticing An Unusual Bet Size. The Action Is Final.",
            "o": [
                "Change The Next Decision To Compensate For This One",
                "Mark The Hand And Check Future Sizes Before Acting",
                "Wait For The Same Opponent To Win Before Reviewing",
                "Treat The Miss As A Reason To Ignore Future Sizes"
            ],
            "c": 1,
            "e": "Save The Example For Review And Add A Size Check Before Your Next Decision. No Compensating Play Can Change The Completed Action.",
            "d": 4
        },
        {
            "q": "Should A Favorable Lineup Override Your Stop Rule?",
            "s": "You Planned To Stop If You Could No Longer Track The Action After A Break. The Check Failed Even Though You Like The Table.",
            "o": [
                "Stop Because The Tracking Condition Was Met",
                "Continue Until The Table Becomes Less Appealing",
                "Wait For A Losing Hand Before Applying The Rule",
                "Ignore The Tracking Check While You Are Ahead"
            ],
            "c": 0,
            "e": "The Plan Makes Tracking A Requirement For Continuing. A Favorable Impression Of The Table Cannot Substitute For The Failed Check.",
            "d": 5
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-020: MIND MASTER — Full mental game
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-020': [
        {
            "q": "Which Test Measures Execution Under Pressure?",
            "s": "You Can Describe Your Pause Routine In Detail. You Still Skip It When A Practice Clock Is Running.",
            "o": [
                "Recite The Steps Without A Clock",
                "Define Each Term In The Routine",
                "Explain The Routine To A Partner",
                "Track Whether You Pause In Timed Drills"
            ],
            "c": 3,
            "e": "Timed Drills Test The Missing Behavior. Explaining A Skill Shows What You Know But Does Not Demonstrate That You Use It.",
            "d": 4
        },
        {
            "q": "Which Response Covers All Three Warning Signs?",
            "s": "After A Cooler, A Taunt And An Urge To Chase, Your Plan Calls For A Break, A Trigger Review And A Readiness Check.",
            "o": [
                "Check Only Whether The Last Hand Was Correct",
                "Wait For The Taunting Player To Leave",
                "Decide Whether To Stay From The Last Result",
                "Step Away, Identify Each Trigger And Reassess"
            ],
            "c": 3,
            "e": "Check Each Trigger During The Break. Stop If You Still Feel Driven To Chase Or Cannot Follow Your Limits.",
            "d": 5
        },
        {
            "q": "Which Practice Target Addresses Your Weakest Play?",
            "s": "You Classify Your Best Sessions As A, Typical Ones As B And Weakest Ones As C. In Your C Sessions You Repeatedly Skip The Pre-Call Check And Rush Your Calls.",
            "o": [
                "Find Another Example Of Your Best Bluff",
                "Study A New Opening From Your A Sessions",
                "Practice A Decision Check Before Those Calls",
                "Extend A Typical B Session By One Orbit"
            ],
            "c": 2,
            "e": "A Pre-Call Check Addresses The Repeated Omission In The C Sessions. The Grades Describe Your Observations And Do Not Measure Money Lost.",
            "d": 4
        },
        {
            "q": "What Is Missing From This Tilt Profile?",
            "s": "Your Written Profile Lists The Trigger, The First Sign, How It Escalates And What You Missed. It Gives No Instructions For The Next Incident.",
            "o": [
                "A Second Description Of The Trigger",
                "A Response Matched To The First Sign",
                "The Names Of Everyone At The Table",
                "Another Estimate Of Past Session Costs"
            ],
            "c": 1,
            "e": "Pair An Observable Cue With A Specific Response. For Example, If You Start Rushing Decisions, Sit Out And Review Your Readiness.",
            "d": 5
        },
        {
            "q": "Which Observation Shows Recovery After A Bad Beat?",
            "s": "You Feel Angry, Take A Break And Return Only After You Can Follow Your Decision Checklist Again.",
            "o": [
                "You Avoid Feeling Any Anger In The First Place",
                "You Win The Next Pot After Returning",
                "You Hide All Visible Signs From Opponents",
                "You Regain The Ability To Follow The Checklist"
            ],
            "c": 3,
            "e": "Here Recovery Is Defined By Restoring The Decision Process. A Future Win Or A Calm Appearance Cannot Show Whether The Checklist Was Used.",
            "d": 4
        },
        {
            "q": "How Can You Link Two Study Logs?",
            "s": "Your Emotion Log Flags Tension In Large River Pots. Your Strategy Log Records Uncertainty About Bet Sizes In Some Of Those Hands.",
            "o": [
                "Compare The Entries For The Same Hands",
                "Treat Tension As Proof Of A Strategy Error",
                "Erase The Emotion Notes After Each Session",
                "Compare Only The Total Winnings Each Week"
            ],
            "c": 0,
            "e": "Matching Hand Records Lets You Check Where Tension And Uncertainty Overlap. An Overlap Alone Cannot Identify A Cause Or Establish A Strategy Error.",
            "d": 5
        },
        {
            "q": "Which Self-Assessment Uses A Controllable Standard?",
            "s": "You Want To Assess Your Commitment To Careful Review Separately From The Money You Won Or Lost.",
            "o": [
                "My Last Session Ended In Profit",
                "My Graph Reached A New High Today",
                "I Won More Showdowns Than Yesterday",
                "I Reviewed All Five Hands I Marked"
            ],
            "c": 3,
            "e": "The Number Of Marked Hands Reviewed Measures Follow-Through. Results Also Depend On Factors Outside Your Control And Do Not Measure Your Worth.",
            "d": 5
        },
        {
            "q": "How Do You Close The Daily Practice Loop?",
            "s": "You Set A Goal, Track It During Play And Review Your Notes Afterward. A Recurring Mistake Emerges.",
            "o": [
                "Practice A Correction In The Next Warm-Up",
                "File The Notes Without Acting On Them",
                "Repeat The Same Goal Without Reading The Notes",
                "Base The Next Practice Topic On Your Winnings"
            ],
            "c": 0,
            "e": "Bring The Specific Mistake Into Your Next Warm-Up And Rehearse A Better Response. That Connects Yesterday’s Evidence To Today’s Work.",
            "d": 5
        },
        {
            "q": "Which Rule Takes Priority In Your Plan?",
            "s": "You Scheduled Two Hours Of Play But Agreed To Stop Early If You Twice Lost Track Of The Action. That Has Happened Twice.",
            "o": [
                "Stay Until The Two Hours Are Finished",
                "Wait For A Losing Pot Before Stopping",
                "End The Session At The Agreed Signal",
                "Count Only Missed Actions In Large Pots"
            ],
            "c": 2,
            "e": "The Two Hours Were A Schedule. The Earlier Stop Condition Has Already Been Met, Regardless Of The Pot Sizes Or Outcomes.",
            "d": 4
        },
        {
            "q": "Which Plan Addresses Both Problems?",
            "s": "You Rush River Decisions When Ranges Are Unclear. A Brief Pause Helps With The Rush, But Range Construction Still Needs Work.",
            "o": [
                "Keep The Pause And Practice Range Construction",
                "Rely On The Pause To Teach Range Construction",
                "Study Only The Pots You Won On The River",
                "Drop The Pause And Record Only Your Results"
            ],
            "c": 0,
            "e": "The Pause Addresses Pace. Separate Study Addresses The Unclear Ranges. Neither Observation Identifies A Specific Correct River Action.",
            "d": 5
        },
        {
            "q": "What Should Your Next Warm-Up Rehearse?",
            "s": "Yesterday You Noticed Rushed Calls After Losing Medium Pots. You Want To Practice A Pause At That Specific Cue.",
            "o": [
                "A Review Of Only Your Winning Showdowns",
                "A Simulated Loss Followed By The Pause",
                "An Unrelated Drill On Starting Hand Names",
                "A Goal To Win The First Medium Pot Today"
            ],
            "c": 1,
            "e": "Recreate The Trigger In Practice And Perform The Intended Response. You Can Then Check Whether The Pause Occurred.",
            "d": 4
        },
        {
            "q": "How Should You Score The Process?",
            "s": "You Lost Money But Followed Every Planned Mental Routine. Several Technical Decisions Still Need Review.",
            "o": [
                "Record Routine Success And Review The Decisions",
                "Declare Every Decision Correct And Skip Review",
                "Record Routine Failure Because You Lost",
                "Treat The Session As Having No Useful Data"
            ],
            "c": 0,
            "e": "The Routine Was Followed. Technical Accuracy Remains A Separate Question That The Session Result Cannot Answer On Its Own.",
            "d": 3
        },
        {
            "q": "What Does Your Hard Stop Require?",
            "s": "You Set A Firm Loss Limit Before Play. You Have Reached It And Feel Calm Enough To Continue.",
            "o": [
                "Raise The Limit Because You Still Feel Calm",
                "Wait Until You Also Notice A Tilt Trigger",
                "End The Session Without Raising The Limit",
                "Play Another Orbit To Confirm Your Readiness"
            ],
            "c": 2,
            "e": "The Hard Limit Applies Even When You Feel Calm. A Readiness Check Can Prompt An Earlier Exit But Does Not Cancel A Firm Stop.",
            "d": 5
        },
        {
            "q": "What Is Missing After Successful Resets?",
            "s": "You Often Recover From The Same Trigger At The Table. You Never Examine Why It Recurs Or Practice A Different Response.",
            "o": [
                "Count Only How Many Pots You Won Afterward",
                "Assume Recovery Removed The Underlying Issue",
                "Review The Pattern And Rehearse A Response",
                "Log The Final Score Instead Of The Trigger"
            ],
            "c": 2,
            "e": "A Reset Addresses The Immediate Episode. Reviewing Repeated Incidents Can Identify A Pattern To Practice Without Promising It Will Disappear.",
            "d": 4
        },
        {
            "q": "Which Choice Preserves Your Existing Limits?",
            "s": "You Feel Confident After A Winning Week. Your Written Plan Requires A Separate Review Before Any Change Of Stakes.",
            "o": [
                "Treat The Week As The Required Review",
                "Leave The Limits In Place Pending Review",
                "Waive The Review For A Single Session",
                "Replace The Plan With A Confidence Rating"
            ],
            "c": 1,
            "e": "The Review Has Not Taken Place. Confidence And Recent Results Do Not Authorize An Exception To Your Written Plan.",
            "d": 4
        },
        {
            "q": "Why Include Decision Quality In A Risk Plan?",
            "s": "A Session Is Within Your Financial Limits, But Worry Has Made You Miss Several Actions. Your Plan Requires Both Affordable Risk And Attentive Play.",
            "o": [
                "Being Within Budget Satisfies Both Conditions",
                "The Attention Requirement Is Also Binding",
                "Missed Actions Matter Only After A Loss",
                "Confidence Alone Determines Affordable Risk"
            ],
            "c": 1,
            "e": "The Plan Requires Both Conditions. Stop When Attention Fails Even If The Financial Limit Has Not Been Reached.",
            "d": 5
        },
        {
            "q": "How Should You Evaluate A Routine That Has Stalled?",
            "s": "You Consistently Perform The Routine, Yet The Rate Of Rushed Decisions Has Not Improved Over Several Weeks.",
            "o": [
                "Declare Success From Consistent Use Alone",
                "Treat The Error Rate As A Fixed Trait",
                "Recheck The Measure And Test A Revised Routine",
                "Discard The Records And Trust Your Impression"
            ],
            "c": 2,
            "e": "Consistent Use Measures Adherence. The Target Behavior Has Not Improved In These Records, So Check Your Measure And The Assumptions Behind The Routine.",
            "d": 5
        },
        {
            "q": "Which Note Makes A Reset Easier To Review?",
            "s": "You Have Five Minutes To Document An Episode. Tomorrow You Want To Know What Happened Before And After The Reset.",
            "o": [
                "Trigger, First Sign, Response And Recovery",
                "Final Profit, Largest Pot And Session Length",
                "A General Rating Of Your Luck And Mood",
                "A List Of Players At The Table That Day"
            ],
            "c": 0,
            "e": "Record The Sequence And Describe What Changed After The Reset. The Sequence Can Guide A Follow-Up Question Without Proving Causation.",
            "d": 3
        },
        {
            "q": "How Can You Get Feedback And Keep Responsibility?",
            "s": "A Study Partner Offers To Review Your Decisions After A Practice Session. You Want To Check Your Reasoning Independently.",
            "o": [
                "Adopt Every Suggestion Without Checking It",
                "Show Only Hands That Support Your Opinion",
                "Let The Partner Decide Which Limits To Ignore",
                "Ask For Objections And Test Them Yourself"
            ],
            "c": 3,
            "e": "A Partner Can Point Out Gaps. Checking The Evidence Yourself Preserves Responsibility For Your Conclusions And Your Limits.",
            "d": 4
        },
        {
            "q": "Which Review Belongs After The Timed Drill?",
            "s": "You Have Seconds Left In A Practice Decision. Your Short Reset Is Complete, But Understanding The Trigger Requires A Longer Review.",
            "o": [
                "Use The Remaining Seconds For A Full Debrief",
                "Save The Full Trigger Analysis For Later",
                "Treat The Time Limit As Proof Of A Mistake",
                "Skip All Follow-Up Because You Used The Reset"
            ],
            "c": 1,
            "e": "Finish The Timed Exercise Within Its Rules. Mark The Trigger For A Separate Debrief Where You Can Examine The Sequence Carefully.",
            "d": 5
        },
        {
            "q": "Which Practice Target Meets All Three Criteria?",
            "s": "Your Plan Prioritizes Problems That Are Frequent, Costly In Review Points And Ready To Drill. Only One Fits All Three.",
            "o": [
                "A Rare High-Cost Error With A Ready Drill",
                "Repeated High-Cost Errors With A Ready Drill",
                "Frequent Low-Cost Errors With A Ready Drill",
                "Frequent High-Cost Errors With No Drill Yet"
            ],
            "c": 1,
            "e": "Check Frequency, Cost And Readiness Separately. Each Alternative Misses One Of The Three Requirements In This Practice Plan.",
            "d": 4
        },
        {
            "q": "What Distinguishes Recovery From Hiding A Reaction?",
            "s": "Two Players Appear Calm. One Can Describe The Trigger, The Reset And How They Restored Their Decision Process.",
            "o": [
                "The Absence Of A Visible Facial Reaction",
                "An Opponent Saying Both Players Look Relaxed",
                "The Size Of The Pot Each Player Won Next",
                "Evidence That The Decision Process Returned"
            ],
            "c": 3,
            "e": "Appearance Alone Cannot Distinguish The Two Cases. The Report Describes A Return To The Task, While The Other Observations Do Not Address It.",
            "d": 4
        },
        {
            "q": "Which Progress Measure Allows For Frustration?",
            "s": "Your Current Score Counts Any Moment Of Frustration As A Failed Session. You Want To Track How You Respond Instead.",
            "o": [
                "How Often You Recognize The Cue And Reset",
                "How Often You Feel No Frustration At All",
                "How Often You Conceal Your Frustration",
                "How Often A Frustrating Hand Ends In A Win"
            ],
            "c": 0,
            "e": "Record The Response When Frustration Occurs. A Session With A Feeling Can Still Include A Successful Reset.",
            "d": 4
        },
        {
            "q": "How Should You Handle Conflicting Evidence?",
            "s": "You Believe You Never Rush Under Pressure. A Review Shows Several Rushed Decisions In Large Pots.",
            "o": [
                "Discard Large Pots To Preserve Your Claim",
                "Assume The Same Pattern In Every Small Pot",
                "Stop Reviewing Hands That Challenge The Claim",
                "Revise The Claim And Practice Those Spots"
            ],
            "c": 3,
            "e": "Verified Counterexamples Refute The Word Never. They Identify Practice Spots Without Showing That Every Decision Is Rushed.",
            "d": 5
        },
        {
            "q": "Which Change Removes A Predictable Distraction?",
            "s": "Your Notes Show That Each Incoming Alert Interrupts Your Practice. You Need To Complete A Short Drill Without Notifications.",
            "o": [
                "Check Every Alert As Soon As It Arrives",
                "Silence Alerts Before Starting The Drill",
                "Keep The Alerts On And Count Interruptions",
                "Wait For A Mistake Before Silencing Alerts"
            ],
            "c": 1,
            "e": "Silencing Alerts Removes The Named Interruption For The Drill. Counting The Interruptions Would Measure A Different Goal.",
            "d": 4
        },
        {
            "q": "How Can You Test A Simpler Reset?",
            "s": "You Can Recall Your Six Steps During Review But Repeatedly Forget Them Under A Practice Clock.",
            "o": [
                "Add More Steps To Cover More Situations",
                "Practice Only Without A Time Limit",
                "Test A Shorter Cue Under The Same Clock",
                "Judge The Routine By The Next Pot Result"
            ],
            "c": 2,
            "e": "The Difficulty Appears Under Time Pressure. Testing A Shorter Version Under The Same Constraint Checks Whether You Can Use It There.",
            "d": 5
        },
        {
            "q": "What Would Provide Evidence Of Improvement?",
            "s": "You Found A Repeated Error And Want To Rebuild Trust In Your Ability To Handle That Situation.",
            "o": [
                "Track Performance On Comparable Practice Spots",
                "Repeat A Reassuring Statement Each Morning",
                "Ignore The Review That Identified The Error",
                "Measure Confidence Without Testing The Skill"
            ],
            "c": 0,
            "e": "Comparable Exercises Give You Evidence About Execution. Reassurance Or Confidence Ratings Alone Cannot Show Whether The Error Rate Changed.",
            "d": 4
        },
        {
            "q": "What Can You Conclude About A New Warm-Up?",
            "s": "You Used It For A Week. Profit Rose, But You Did Not Measure The Behavior You Wanted To Change Or Run A Comparison.",
            "o": [
                "The Profit Change Alone Cannot Prove An Effect",
                "The Warm-Up Caused All Of The Extra Profit",
                "The Intended Behavior Must Have Improved",
                "Future Weeks Will Produce The Same Result"
            ],
            "c": 0,
            "e": "Record The Target Behavior And Plan A Comparison. A Short Profit Record Alone Does Not Establish What Caused The Change.",
            "d": 5
        },
        {
            "q": "What Should You Review After A Disciplined Exit?",
            "s": "You Followed A Stop Rule But Feel Ashamed For Leaving. You Want To Assess Your Decision Against The Plan.",
            "o": [
                "Judge The Exit By The Next Pot You Missed",
                "Ask Whether Opponents Approved Of Leaving",
                "Compare The Observed Signal With The Rule",
                "Treat Regret As Proof That The Exit Was Wrong"
            ],
            "c": 2,
            "e": "Check Whether The Recorded Signal Met The Stop Condition. Regret And Missed Outcomes Do Not Change What The Plan Required.",
            "d": 4
        },
        {
            "q": "How Can A Practice Plan Adapt Over Time?",
            "s": "Your Schedule And Recurring Triggers Have Changed. You Want To Know Whether Your Current Routine Still Fits.",
            "o": [
                "Keep The Routine Unchanged Regardless Of Fit",
                "Track New Triggers, Test Changes And Review",
                "Choose A New Routine Based On Popularity",
                "Wait For A Major Failure Before Reviewing"
            ],
            "c": 1,
            "e": "Record What Changed And Test A Specific Adjustment. Reviewing The Target Behavior Gives You Evidence For Keeping Or Revising The Plan.",
            "d": 5
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // cash-020: TABLE SELECTION — Finding soft spots
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'cash-020': [
        {
            q: 'What is the single most important factor when choosing between available cash games?',
            s: 'Three tables run at your stake: one full of regulars, one mixed, one with several loose recreational players.',
            o: [
                'The table with the best seat aesthetics and atmosphere',
                'The presence of weaker players',
                'The table where you have the best history of running hot',
                'The table with the most professional players to learn from',
            ],
            c: 1,
            e: 'Edge comes from the skill gap, and table selection is the only decision that sets the gap directly. A modest player in a great game outearns a great player in a tough one; selection is the highest-ROI skill most players systematically neglect.',
            d: 1,
        },
        {
            q: 'Which observable signs most reliably indicate a soft live cash game?',
            s: 'You are scanning tables from the rail before requesting a seat.',
            o: [
                'Quiet players with neat, full stacks and headphones',
                'Limped multiway pots, social play, and weak showdowns',
                'Fast, silent, efficient dealing with no conversation',
                'A long waiting list, because demand often signals that regulars view the game as profitable',
            ],
            c: 1,
            e: 'Recreational games advertise themselves: loose passive preflop play, social atmosphere, and showdown junk are direct evidence of the mistakes that fund your win rate. Silent efficient tables full of postured regulars are the opposite signal, a rake battle among sharks.',
            d: 2,
        },
        {
            q: 'Seat selection: the table\'s wild aggressive player is seated, and one seat opens. Where do you want him relative to you?',
            s: 'A maniac is raising every other hand, and you may choose the open seat to his left or his right.',
            o: [
                'On your left, so he raises after you act',
                'On your right (you to his left)',
                'It makes no difference where aggression sits',
                'Directly across the table for the best view of his face',
            ],
            c: 1,
            e: 'Money flows clockwise from loose aggression, and position over the maniac converts his volatility into your equity: you see his action first and hold positional control in the biggest pots. With him on your left, every pot you enter risks a squeeze behind you, taxing your whole range.',
            d: 2,
        },
        {
            q: 'What psychological barrier most commonly stops players from leaving a table that has become tough?',
            s: 'The two whales busted an hour ago, five regulars remain, and a player stays "because I am stuck 400 here."',
            o: [
                'Fear of offending the dealer by leaving',
                'Sunk cost and the urge to win it back there',
                'Uncertainty about whether other games exist',
                'Loyalty programs that reward continuous play',
            ],
            c: 1,
            e: 'Losses feel attached to the table where they happened, creating the illusion that this specific game owes repayment. EV lives only in the future: a table of regulars is now a worse investment than the lobby, and leaving stuck is a skill that separates professionals from patrons.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Stuck', triggerType: 'Sunk Cost' },
        },
        {
            q: 'How should game selection discipline change during a downswing?',
            s: 'A player mid-downswing feels drawn to tougher games "to prove he can still beat real players."',
            o: [
                'Seek the toughest lineups; proving ability restores confidence',
                'Tighten selection standards further',
                'Keep the familiar lineup during a downswing because changing games adds avoidable uncertainty',
                'Play only heads-up against the best regular you can find',
            ],
            c: 1,
            e: 'A downswing already taxes decision quality, so the rational move increases edge cushion rather than shrinking it. The "prove myself" pull is entitlement and ego, not strategy; validation belongs in review data, while the seat belongs in the softest game running.',
            d: 3,
            m: { tiltLevel: 'Medium', emotionalState: 'Defiant', triggerType: 'Downswing' },
        },
        {
            q: 'In an online lobby, which statistics best identify soft tables at a glance?',
            s: 'The client displays players-per-flop percentage, average pot size, and hands per hour for each table.',
            o: [
                'Low players-per-flop and small average pots',
                'High players-per-flop percentage combined with large average pots',
                'The fastest hands-per-hour tables',
                'Tables where the biggest stack is exactly 100 big blinds',
            ],
            c: 1,
            e: 'Players-per-flop is a direct census of preflop looseness, the foundational recreational error, and big average pots confirm the looseness continues postflop. Tight, fast tables with small pots are regular-dominated; the lobby numbers are a free soft-game detector most players never read.',
            d: 2,
        },
        {
            q: 'A player refuses to change tables because he "finally has reads on everyone here," though a visibly softer game just opened. What is the correct analysis?',
            s: 'His current table is break-even regulars he knows well; the new table has three splashy unknowns.',
            o: [
                'Stay; reads are the most valuable asset in poker',
                'Move: reads on break-even regulars are precise knowledge of a barren field',
                'Stay, because switching tables resets rake considerations',
                'Split time equally between both tables out of fairness',
            ],
            c: 1,
            e: 'Information has value only in proportion to the EV it unlocks, and perfect reads on players who make few mistakes unlock little. The structural edge of weak opposition is the prize; comfort with the familiar table is the endowment effect wearing a strategy costume.',
            d: 4,
        },
        {
            q: 'What is the professional\'s attitude toward waiting lists and game-starting effort?',
            s: 'The best game in the room has a 45-minute list, while a mediocre seat is open now.',
            o: [
                'Usually take the immediate seat; playing time is everything',
                'Treat selection effort as paid work',
                'Waiting lists are for players without confidence',
                'Cap waiting at five minutes because unused playing time dominates table-quality differences',
            ],
            c: 1,
            e: 'The hourly rate difference between a great game and a marginal one routinely exceeds anything achievable through in-game skill alone. Professionals treat the lobby and the floor as part of the job: time invested in acquiring the right seat is often the best-paid time of the session.',
            d: 3,
        },
        // Authored 2026-09-23: bank extended to 30 distinct entries so every level, including the 30-hand Level 12 attempt, can be served without repetition.
        {
            q: 'Before sitting down, what is the most reliable single piece of information to gather about a live cash table?',
            s: 'You arrive at a card room with three tables of your stake running and the floor asks which one you want.',
            o: [
                'How many players are stacked deeper than the maximum buy-in, since deep stacks mean the game will play big',
                'The average pot size relative to the blinds over the last few orbits',
                'Whether the dealer at that table is fast or slow',
                'How long the current players have been sitting there',
            ],
            c: 1,
            e: 'Pot size relative to the blinds is the most direct proxy for how much money is voluntarily going in, which is what a winning player profits from. Deep stacks and seat duration tell you little about skill, and dealer speed only changes hands per hour, not your edge per hand.',
            d: 1,
        },
        {
            q: 'A game looks soft but every weak player is short-stacked while the two strongest players cover you. What is the correct read on the money flow?',
            s: 'Six players at your table: four recreational players with 30 big blinds each and two regulars with 250 big blinds.',
            o: [
                'The table is ideal because four of six players are weak, and weak players lose money no matter how much they have in front of them',
                'The table is unplayable because two strong players are present',
                'Most of the money you can win sits with the strong players, so the game is far tougher than the headcount suggests',
                'Short stacks are usually the most profitable opponents regardless of skill',
            ],
            c: 2,
            e: 'You win money from the stacks in front of you, not from the number of weak players. When the recreational players are short and the regulars are deep, most of the pots that matter will be contested against the strongest opponents, which is the opposite of a soft game.',
            d: 3,
        },
        {
            q: 'Which habit best separates players who consistently sit in good games from those who sit wherever they land?',
            s: 'Two regulars with the same technical skill have very different long-run results in the same card room.',
            o: [
                'Arriving exactly when the room opens every day',
                'Re-evaluating the table every 30 to 45 minutes and acting on the answer',
                'Playing only the highest stake the bankroll allows, because bigger games attract the recreational players with the most money',
                'Prioritize the same familiar seat at every table to reduce adjustment costs',
            ],
            c: 1,
            e: 'Games change as players come and go, so the decision to sit is really a decision that must be renewed. A scheduled re-evaluation turns table selection from a one-time choice into an ongoing discipline, which is where the hourly-rate difference comes from.',
            d: 2,
        },
        {
            q: 'What is the strongest reason to keep a written record of the players in your regular card room?',
            s: 'You play three nights a week in the same room and see many of the same faces.',
            o: [
                'To settle disputes with the floor about who acted first and to document any rule violations you witness during a session',
                'To choose tables and seats from evidence rather than from the impression of the last session',
                'To have stories to share with friends after a big night',
                'To calculate exactly how much each opponent owes you over time',
            ],
            c: 1,
            e: 'Memory is dominated by the most recent or most dramatic hands, which distorts who you think is weak or strong. Written notes give you a stable picture across many sessions, so the decision of where to sit rests on evidence instead of on the last pot you played.',
            d: 2,
        },
        {
            q: 'A friend insists the best table is the one with the most drinking and laughing. When is that heuristic misleading?',
            s: 'A loud, social table has three players drinking, but the biggest pots are being won by a quiet player in seat nine.',
            o: [
                'When the loud players are short-stacked and the quiet player is the one taking their chips',
                'When the room is too noisy to hear the dealer announce the action, because missed information costs more than the loose play is worth',
                'When the players are drinking soft drinks rather than alcohol',
                'When the table has fewer than nine seats',
            ],
            c: 0,
            e: 'Social energy correlates with loose play, but the money still has to be winnable by you. If the loose players are nearly felted and a competent player is already harvesting them, you would be competing with that player for scraps rather than joining a soft game.',
            d: 3,
        },
        {
            q: 'What should you do when the only open seat at a great table puts the most aggressive player directly on your left?',
            s: 'The softest game in the room has one seat available and the maniac who three-bets constantly would act after you.',
            o: [
                'Decline the seat and wait for a different table to open',
                'Take the seat, tighten your opening ranges against his position, and move to a better seat as soon as one opens',
                'Take the seat and play every hand to fight fire with fire, because an aggressive player only respects someone who refuses to back down',
                'Ask the floor to force the aggressive player to move',
            ],
            c: 1,
            e: 'A soft game with one bad seat is still worth more than no game, provided you adjust. Tighter opens reduce how often you face his aggression out of position, and seat changes are a normal part of the room, so the bad seat is temporary while the soft table is the prize.',
            d: 2,
        },
        {
            q: 'In an online lobby, what does a high average pot combined with a low players-per-flop percentage usually indicate?',
            s: 'A table shows an average pot of 45 big blinds but only 18 percent of players seeing the flop.',
            o: [
                'A passive table full of weak players limping in and calling down, which is why the pots have grown large without many flops being seen',
                'A table where large pots are being contested by a few aggressive regulars rather than by many loose players',
                'A table where the software is displaying a statistics error',
                'A table that has just started so the numbers are meaningless',
            ],
            c: 1,
            e: 'Big pots created by few flop viewers means the money is going in through aggressive preflop and postflop play between a small group, which is the signature of regulars battling each other. The soft-table pattern is the reverse: many players seeing flops and building pots passively.',
            d: 3,
        },
        {
            q: 'How should the decision to stay at a table change once the two weakest players have left?',
            s: 'Your winnings tonight came almost entirely from two recreational players who have just cashed out.',
            o: [
                'Stay because your image at this table is already established and the remaining players will keep paying off your value bets out of habit',
                'Stay until you have played exactly one more orbit for politeness',
                'Reassess immediately, because the reason the game was good has walked out the door',
                'Leave only if you are currently losing',
            ],
            c: 2,
            e: 'A table is good because of specific players, not because of the felt. When the source of the profit leaves, the correct question is whether the remaining lineup still beats your alternatives, and that question deserves an answer now rather than an orbit later.',
            d: 2,
        },
        {
            q: 'Why do many players wildly overestimate how soft their regular game is?',
            s: 'A grinder describes his home casino as "the softest room in the state" but his results there are break-even over a year.',
            o: [
                'Because the room advertises its games as soft and most players accept marketing claims about a game without checking their own results',
                'Because they remember the loose players vividly and forget the regulars who take most of the money',
                'Because game softness is too subjective to measure consistently across rooms',
                'Because regulars downplay their skill, making the lineup look softer than it is',
            ],
            c: 1,
            e: 'Availability bias makes the memorable recreational players stand out while the quiet regulars fade into the background. Results over a meaningful sample are the honest measure of a game, and a break-even year says the room is not as soft as the memories suggest.',
            d: 3,
        },
        {
            q: 'What is the professional approach when a must-move list would send you from a great table to an unknown one?',
            s: 'The room runs a must-move rule and your name is next to be moved off the best game in the building.',
            o: [
                'Ask the floor to preserve your seat until the destination table has been observed for an orbit',
                'Ask to be placed at the bottom of the list, and if you must move, evaluate the new table on its own merits rather than resenting it',
                'Play recklessly before the move so you leave with a memorable pot, since the table image you built there will be lost anyway',
                'Cash out and rejoin later rather than let the floor choose a worse seat',
            ],
            c: 1,
            e: 'House rules are not negotiable, but your process is. Delaying legitimately where allowed and then judging the new table honestly keeps table selection working for you; resenting the move or quitting a profitable night over it costs far more than the rule itself.',
            d: 3,
        },
        {
            q: 'Which seat, relative to a loose passive player who calls too much, is generally worth the most?',
            s: 'A player who calls preflop with almost any two cards and rarely raises has just sat down at your table.',
            o: [
                'Directly to his right, so he acts after you and you can watch how he reacts to your bets before committing more chips',
                'Directly to his left, so you act after him on every street',
                'Across the table so you can see his face',
                'Seat position does not matter against a passive player',
            ],
            c: 1,
            e: 'Acting after a loose passive player lets you isolate him with raises, size your value bets with knowledge of his action, and avoid guessing. Position is the mechanism that converts his looseness into your profit, and the seat to his left is where that mechanism works best.',
            d: 2,
        },
        {
            q: 'When choosing between a nine-handed game full of tight regulars and a six-handed game with two weak players, what matters most?',
            s: 'Both games run at the same stake and both have a seat open right now.',
            o: [
                'The number of hands per hour in each game, because more hands usually means more profit regardless of who is at the table',
                'How much money the weak players have in play and how often you can play pots with them',
                'Which game offers the more comfortable environment for a long session',
                'Which game has the familiar opponents you already know how to read',
            ],
            c: 1,
            e: 'Your edge is realized in pots against players who make mistakes. A shorter game with weak players in play means more hands against them per hour with more of their money on the table; a full ring of competent regulars offers volume but almost no profitable confrontations.',
            d: 2,
        },
        {
            q: 'What is the main game-selection error a winning player makes after a long losing stretch?',
            s: 'After three losing weeks a player starts sitting in tougher games "to prove the losses were just bad luck."',
            o: [
                'Choosing the softest games available and grinding slowly',
                'Seeking tougher lineups to validate skill instead of choosing the most profitable available game',
                'Taking a week away from the table to review hands, because no game should be played until the cause of the losing stretch is identified',
                'Reducing the number of tables played online',
            ],
            c: 1,
            e: 'Downswings tempt players to make ego-driven selection choices, turning game selection into a search for validation. The profitable move during a losing stretch is the same as always: sit where the expected value is highest, which is almost never the toughest available game.',
            d: 3,
        },
        {
            q: 'How should a player treat the first 20 minutes at a new table?',
            s: 'You have just sat down at an unfamiliar table with nine players you have never seen before.',
            o: [
                'As a time to play aggressively and establish a fearless image before the other players have any information about you',
                'As an observation period to identify who is loose, who is passive, and where the money is likely to flow',
                'As a warm-up period where mistakes do not count',
                'As a chance to tell the table about your recent results',
            ],
            c: 1,
            e: 'The early orbits are where you learn whether this table deserves your time and which seats and opponents create your edge. Establishing an image or announcing yourself gives away information while you have gathered none; quiet observation is the higher-value use of those minutes.',
            d: 1,
        },
        {
            q: 'Which factor is most often ignored when comparing an online game to a live game at the same stake?',
            s: 'A player debates between a single live table and four online tables that all look similarly soft.',
            o: [
                'That live games are usually softer than online games because live players are recreational and online players are studied regulars',
                'That online games deal far more hands per hour, multiplying whatever edge exists at each table',
                'That live tells make edge estimates more precise than online hand histories',
                'That live sessions have lower direct operating costs once venue comps are included',
            ],
            c: 1,
            e: 'Edge per hand is only half of the hourly rate; the other half is hands per hour. Online play multiplies a smaller edge across many more hands, so the comparison must weigh both factors rather than assuming the live game wins because its individual opponents look weaker.',
            d: 3,
        },
        {
            q: 'A regular refuses to sit in games below his usual stake even when they are far softer. What principle is he violating?',
            s: 'The only soft game tonight is one stake lower than the player normally plays, and he leaves rather than sit in it.',
            o: [
                'The principle that you should usually play the highest stake your bankroll can support so that your skill is rewarded at full scale',
                'The principle that expected hourly earnings, not stake label, decide where to sit',
                'The principle that lower stakes have worse rake structures',
                'The principle that a player should stay loyal to one game',
            ],
            c: 1,
            e: 'The stake on the placard is not the measure of a game; your expected earnings in it are. A softer lower game frequently beats a tougher higher game on hourly rate, and refusing it out of status protects an image at the cost of money.',
            d: 2,
        },
        {
            q: 'What does it mean when a table has been running for eight hours and every remaining player is a known regular?',
            s: 'It is late, the recreational players have gone home, and the game is now six regulars trading small pots.',
            o: [
                'The game is about to get better because everyone is tired and tired regulars start making the same mistakes as recreational players',
                'The game has reached the point where it is likely unprofitable for everyone, and leaving is the disciplined choice',
                'The game is perfect for building a tight image for tomorrow',
                'The regulars must be worse than they look or they would have left',
            ],
            c: 1,
            e: 'When only competent players remain, the rake becomes the largest edge at the table and everyone is playing a negative-sum game against each other. Recognizing that moment and leaving is one of the most valuable table-selection skills, especially late at night when fatigue makes it hardest.',
            d: 3,
        },
        {
            q: 'How should you interpret a table where several players have large stacks built from many small pots rather than from a few big ones?',
            s: 'Three players each have 300 big blinds, and the dealer mentions the table has had no all-in pots all evening.',
            o: [
                'The table is soft because deep stacks usually mean loose play, and players who accumulate big stacks tend to gamble them away later',
                'The table likely rewards steady, skilled play, which suggests the big stacks belong to competent players',
                'The table is a good target because nobody there will go all-in',
                'The lack of all-ins proves the players are scared and easy to bluff',
            ],
            c: 1,
            e: 'Stacks built through many small pots point to players who win by accuracy rather than gambling. That is a description of strong opponents, and a table dominated by them is rarely the best use of your seat even though the deep stacks look tempting.',
            d: 4,
        },
        {
            q: 'What is the correct response when the floor offers a seat in a lineup your hand review rates as negative EV?',
            s: 'Your tracked hands against these regulars show recurring leaks that this lineup exploits, and independent review estimates your current strategy is negative EV here.',
            o: [
                'Take the seat because raw losses should usually be ignored once variance exists',
                'Take the seat but tighten globally so the lineup cannot exploit the reviewed leaks',
                'Decline for now because reviewed hand and EV evidence shows no current edge',
                'Take the seat for one session to see whether the reviewed EV estimate reverses',
            ],
            c: 2,
            e: 'The decision rests on reviewed strategy and expected value, not a short run of wins or losses. Until study or lineup changes create a credible edge, the disciplined choice is to spend those hours in a game where the evidence supports playing.',
            d: 3,
        },
        {
            q: 'Why is table selection considered a larger source of profit than most in-game technical improvements?',
            s: 'A coach tells a student to spend a week studying the lobby instead of studying river bluff frequencies.',
            o: [
                'Because technical skill stops mattering once you choose a table, since the lineup decides the result before the first hand is dealt',
                'Because the difference in win rate between a soft table and a tough one usually exceeds what any single technical fix can add',
                'Because coaches prefer topics that are easier to teach',
                'Because river bluffing frequencies cannot be studied',
            ],
            c: 1,
            e: 'Even a large technical improvement adds a fraction of a big blind per hundred hands, while moving from a tough lineup to a soft one can change the win rate by several big blinds per hundred. The lobby decision is the single largest lever most players have, which is why coaches point to it first.',
            d: 2,
        },
        {
            q: 'How should you handle a soft game one stake above your usual level when your written bankroll policy includes a qualifying shot?',
            s: 'Your written bankroll policy preauthorizes one two-buy-in shot a stake higher when explicit lineup conditions are met, and tonight\'s game qualifies.',
            o: [
                'Expand the preapproved allocation because a softer lineup automatically reduces bankroll risk',
                'Use only the preapproved shot allocation and stop-loss; otherwise decline the game',
                'Decline because a shot provision should require recent success at the lower stake before activation',
                'Take the shot but remove the stop-loss if the game remains soft after early losses',
            ],
            c: 1,
            e: 'The written policy made this bounded exception while calm, before the attractive game appeared. Following its exact allocation and stop-loss obeys the bankroll rules; exceeding either limit, or improvising an unapproved shot, means declining the game.',
            d: 4,
        },
        {
            q: 'How should a player evaluate a table where the weakest opponent plays wildly but is also winning huge pots every hour?',
            s: 'A recreational player has run his 100 big blinds up to 900 by playing every hand aggressively.',
            o: [
                'Avoid the table because he is clearly the best player in the room tonight',
                'Stay and play solid poker, because his huge stack built by high-variance play is exactly the money a patient player is positioned to win',
                'Match more of his aggression across marginal spots to deny him table control before his growing stack pressures the lineup',
                'Leave because a player running that hot cannot be beaten',
            ],
            c: 1,
            e: 'A wild player with a giant stack is the most profitable situation in cash poker: the money is in play and it belongs to someone making large mistakes. Patience and solid value play let you collect it over time, while matching his aggression hands your edge back to variance.',
            d: 2,
        },
    ],
};

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// GENERAL POOL — fallback for unknown SCENARIO gameIds
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
const GENERAL_POOL_KEYS = ['psy-001', 'psy-007', 'psy-014', 'psy-016'];

function buildGeneralPool() {
    const pool = [];
    for (const key of GENERAL_POOL_KEYS) {
        for (const raw of BANK[key]) pool.push(raw);
    }
    return pool;
}
const GENERAL_POOL = buildGeneralPool();

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// SELECTION + FORMATTING
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

/** Map a training level (1-12) to an inclusive difficulty band. */
function difficultyBandForLevel(level) {
    const lvl = Math.min(12, Math.max(1, parseInt(level, 10) || 1));
    if (lvl <= 4) return [1, 2];
    if (lvl <= 8) return [2, 4];
    return [3, 5];
}

/** Format one raw bank entry into the standard training question contract. */
function stableGameSeed(gameId) {
    let hash = 2166136261;
    for (const char of String(gameId)) {
        hash ^= char.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function formatQuestion(raw, idx, gameId, level) {
    // Put the correct answer in a stable, identity-derived slot. Raw BANK
    // order remains immutable, while every 30-question bank distributes its
    // correct slots 7/8 per a-d instead of teaching an answer-position tell.
    // Level, count, selection order and seenIds never affect this mapping.
    // These reviewed banks already have balanced, independently shuffled answer slots.
    // Preserve the authored order and keep legacy fingerprints unchanged elsewhere.
    const correctIndex = ['psy-011', 'psy-014', 'psy-015', 'psy-019', 'psy-020'].includes(gameId)
        ? raw.c : (idx + stableGameSeed(gameId)) % OPTION_IDS.length;
    const distractors = raw.o.filter((_, rawIndex) => rawIndex !== raw.c);
    const displayOptions = new Array(OPTION_IDS.length);
    displayOptions[correctIndex] = raw.o[raw.c];
    let distractorIndex = 0;
    for (let displayIndex = 0; displayIndex < displayOptions.length; displayIndex += 1) {
        if (displayIndex !== correctIndex) {
            displayOptions[displayIndex] = distractors[distractorIndex];
            distractorIndex += 1;
        }
    }
    const correctId = OPTION_IDS[correctIndex];
    const gtoFrequencies = {};
    OPTION_IDS.forEach((id) => { gtoFrequencies[id] = id === correctId ? 100 : 0; });

    const question = {
        id: `psych_${gameId}_${idx}`,
        gameId,
        level,
        question: raw.q,
        scenario: {
            isPsychology: true,
            description: raw.s,
        },
        options: displayOptions.map((text, i) => ({ id: OPTION_IDS[i], text })),
        correctAnswer: correctId,
        explanation: raw.e,
        gtoFrequencies,
        difficulty: raw.d,
        source: 'PSYCHOLOGY_BANK',
    };
    if (raw.m) question.metadata = raw.m;
    return question;
}

/**
 * Deterministically select psychology/scenario questions for a game.
 *
 * @param {string} gameId  - e.g. 'psy-001' or 'cash-020'
 * @param {number} level   - training level 1-12 (scales difficulty band)
 * @param {number} count   - how many questions to return
 * @param {string[]|Set<string>} seenIds - question ids to avoid when possible
 * @returns {Object[]} formatted questions; never more than the bucket holds
 *   (no entry is repeated to reach `count`)
 */
export function getPsychologyQuestions(gameId, level, count = 10, seenIds = []) {
    const bucket = BANK[gameId] || GENERAL_POOL;
    if (!bucket || bucket.length === 0) return [];

    const requested = Math.max(1, parseInt(count, 10) || 1);
    const [minDiff, maxDiff] = difficultyBandForLevel(level);
    const seen = seenIds instanceof Set ? seenIds : new Set(seenIds || []);

    // Index entries so ids stay stable regardless of filtering order
    const indexed = bucket.map((raw, idx) => ({ raw, idx }));

    // Prefer entries inside the level's difficulty band; widen if too few
    let eligible = indexed.filter((e) => e.raw.d >= minDiff && e.raw.d <= maxDiff);
    if (eligible.length < Math.min(requested, indexed.length)) eligible = indexed;

    // Deterministic rotation so different levels lead with different questions
    const lvl = Math.min(12, Math.max(1, parseInt(level, 10) || 1));
    const start = (lvl * 7) % eligible.length;
    const rotated = eligible.slice(start).concat(eligible.slice(0, start));

    // Unseen first, then seen again, never the same entry twice in one batch.
    // If the difficulty band leaves too few unseen questions, widen to unseen
    // questions from the whole bucket before returning anything already seen.
    const qid = (e) => `psych_${gameId}_${e.idx}`;
    const unseen = rotated.filter((e) => !seen.has(qid(e)));
    if (unseen.length < requested) {
        const included = new Set(unseen.map((e) => e.idx));
        for (const e of indexed) {
            if (!included.has(e.idx) && !seen.has(qid(e))) {
                unseen.push(e);
                included.add(e.idx);
            }
        }
    }
    const unseenIdx = new Set(unseen.map((e) => e.idx));
    const seenAgain = rotated.filter((e) => !unseenIdx.has(e.idx));
    const ordered = unseen.concat(seenAgain);

    return ordered.slice(0, requested).map((entry) => formatQuestion(entry.raw, entry.idx, gameId, lvl));
}

/** Number of distinct entries in a game's bucket (0 when the game has none). */
export function getPsychologyBankSize(gameId) {
    const bucket = BANK[gameId];
    return Array.isArray(bucket) ? bucket.length : 0;
}

/** List of gameIds with a dedicated bucket (useful for tests/tooling). */
export function getPsychologyGameIds() {
    return Object.keys(BANK);
}

export default { getPsychologyQuestions, getPsychologyGameIds, getPsychologyBankSize };
