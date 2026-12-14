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
            "q": "What Comes First In This Routine?",
            "s": "Your Drill Requires Checking Position Before Price. You Know The Price Already.",
            "o": [
                "Compare Stack Sizes",
                "Confirm Position",
                "Name A Hand Class",
                "Confirm The Price"
            ],
            "c": 1,
            "e": "Knowing The Price Does Not Change The Sequence. Start With Position.",
            "d": 2
        },
        {
            "q": "What Varies With Strength In This Sample?",
            "s": "You Give Strong Hands Eight Seconds And Weak Hands Two In Otherwise Similar Spots.",
            "o": [
                "Position Order",
                "Blind Level",
                "Opponent Count",
                "Decision Time"
            ],
            "c": 3,
            "e": "The Measured Gap Is Six Seconds. It Concerns Your Pace.",
            "d": 2
        },
        {
            "q": "How Long Did Your Decision Take?",
            "s": "Your Turn Starts At Second Four And Ends At Second Eleven.",
            "o": [
                "Fifteen Seconds",
                "Four Seconds",
                "Eleven Seconds",
                "Seven Seconds"
            ],
            "c": 3,
            "e": "Subtract The Start From The Finish. Eleven Minus Four Is Seven.",
            "d": 1
        },
        {
            "q": "Which Interval Measures Thinking After The Screen Updates?",
            "s": "A Replay Shows Three Seconds Of Lag Before A Four-Second Decision.",
            "o": [
                "Seven Seconds",
                "Three Seconds",
                "Four Seconds",
                "One Second"
            ],
            "c": 2,
            "e": "The Initial Delay Belongs To The Connection. Count The Four Seconds After The Update.",
            "d": 2
        },
        {
            "q": "What Should Stay Consistent?",
            "s": "A Complicated River Needs More Thought Than An Obvious Fold. Your Target Is A Consistent Process.",
            "o": [
                "The Checks You Perform",
                "The Chips You Select",
                "The Exact Elapsed Time",
                "The Street You Reach"
            ],
            "c": 0,
            "e": "Use The Same Checks. Different Problems Can Take Different Amounts Of Time.",
            "d": 2
        },
        {
            "q": "Which Step Preserves Your Routine?",
            "s": "You Normally Confirm The Amount Before Acting. A Friend Urges You To Hurry.",
            "o": [
                "Estimate From Chip Color",
                "Follow The Friend's Pace",
                "Verify The Current Amount",
                "Use The Previous Amount"
            ],
            "c": 2,
            "e": "The Current Price Is The Required Input. Social Pressure Supplies No Amount.",
            "d": 1
        },
        {
            "q": "What Can You Record Directly?",
            "s": "A Player Took Twelve Seconds Once. You Have Neither A Baseline Nor Their Cards.",
            "o": [
                "A Disguised Value Hand",
                "A Difficult Bluff",
                "A Reluctant Call",
                "A Twelve-Second Pause"
            ],
            "c": 3,
            "e": "Duration Is Visible. Intent And Hand Strength Are Unknown.",
            "d": 2
        },
        {
            "q": "Which Factor Changes Alongside The Action?",
            "s": "You Compare Quick Folds With Slow Raises But All Folds Were Preflop And Raises On The River.",
            "o": [
                "The Betting Street",
                "The Number Of Seats",
                "The Dealer's Identity",
                "The Table Stakes"
            ],
            "c": 0,
            "e": "The Actions Occurred On Different Streets. Compare Similar Decisions Before Attributing A Timing Pattern.",
            "d": 2
        },
        {
            "q": "What Is Your Thinking Budget?",
            "s": "The Timer Displays Nine Seconds. Your Practice Rule Reserves Three For Submitting.",
            "o": [
                "Six Seconds",
                "Three Seconds",
                "Nine Seconds",
                "Twelve Seconds"
            ],
            "c": 0,
            "e": "The Reserve Is Part Of The Nine Seconds. Subtract Three.",
            "d": 1
        },
        {
            "q": "Which Entry Needs A Technical Flag?",
            "s": "Your Log Has Four Clean Timings And One Frozen Screen.",
            "o": [
                "The Latest Clean Raise",
                "The Quickest Clean Fold",
                "The Slowest Clean Call",
                "The Frozen Screen"
            ],
            "c": 3,
            "e": "The Freeze Interrupted Access. Mark It Separately From Deliberate Time.",
            "d": 1
        },
        {
            "q": "What Is The Median Response Time?",
            "s": "Your Last Practice Times Were Two, Five And Twenty Seconds.",
            "o": [
                "Twenty Seconds",
                "Five Seconds",
                "Nine Seconds",
                "Two Seconds"
            ],
            "c": 1,
            "e": "Order The Three Times. The Middle Value Is Five.",
            "d": 2
        },
        {
            "q": "What Is The Observed Range?",
            "s": "You Want To Measure The Spread Between Your Fastest And Slowest Decisions. They Took Three And Nine Seconds.",
            "o": [
                "Three Seconds",
                "Six Seconds",
                "Twelve Seconds",
                "Nine Seconds"
            ],
            "c": 1,
            "e": "The Range Is Maximum Minus Minimum. Nine Minus Three Gives Six.",
            "d": 2
        },
        {
            "q": "Which Count Measures Completed Price Checks?",
            "s": "In Ten Drills You Skipped The Price Check Twice, Both After A Quick Win.",
            "o": [
                "Ten Checks",
                "Two Checks",
                "Eight Checks",
                "Six Checks"
            ],
            "c": 2,
            "e": "Two Of Ten Were Missed. Eight Were Completed.",
            "d": 2
        },
        {
            "q": "What Timing Error Can You Prevent?",
            "s": "Your Turn Begins After The Player On Your Right Acts. You Reach For Chips While They Are Still Thinking.",
            "o": [
                "Using Your Own Clock",
                "Confirming The Wager",
                "Checking Your Position",
                "Moving Before Your Turn"
            ],
            "c": 3,
            "e": "The Other Player Still Has The Action. Wait For Your Turn.",
            "d": 2
        },
        {
            "q": "How Much Bank Remains?",
            "s": "A Time Bank Starts With Thirty Seconds. A Decision Uses Eight Bank Seconds.",
            "o": [
                "Thirty-Eight Seconds",
                "Thirty Seconds",
                "Twenty-Two Seconds",
                "Eight Seconds"
            ],
            "c": 2,
            "e": "Deduct Only The Eight Bank Seconds Used. Twenty-Two Remain.",
            "d": 1
        },
        {
            "q": "What Should You Separate In The Log?",
            "s": "Your Baseline Is For Single-Table Play. You Add Another Table And Your Responses Slow.",
            "o": [
                "Wins And Losses Only",
                "First And Last Seat Numbers",
                "Red And Black Flops",
                "One And Two Table Sessions"
            ],
            "c": 3,
            "e": "The Workload Changed. Group By Table Count Before Comparing Response Times.",
            "d": 2
        },
        {
            "q": "Where Does Your Stopwatch Start?",
            "s": "You Plan To Time From When Action Reaches You. The Previous Player Thinks For Fifteen Seconds.",
            "o": [
                "When Action Reaches You",
                "When The Pot Is Awarded",
                "When Cards Are Dealt",
                "When Their Clock Starts"
            ],
            "c": 0,
            "e": "The Previous Decision Belongs To Someone Else. Exclude That Interval.",
            "d": 2
        },
        {
            "q": "Which Step Completes The Test?",
            "s": "A Test Requires A Legal Submission Before The Clock Expires. You Finish The Checks With Time Left.",
            "o": [
                "Review The Last Hand",
                "Submit The Chosen Action",
                "Restart The Countdown",
                "Wait For The Timeout"
            ],
            "c": 1,
            "e": "The Checks Prepare The Decision. The Test Also Requires An Actual Submission.",
            "d": 2
        },
        {
            "q": "Which Goal Remains Unverified By A Uniform Delay?",
            "s": "You Record The Same Five-Second Delay On Every Hand, But Miss The Bet Size On Several.",
            "o": [
                "Completing The Price Check",
                "Matching The Time Target",
                "Using Five Seconds",
                "Holding A Fixed Interval"
            ],
            "c": 0,
            "e": "Elapsed Time Alone Does Not Show What You Checked. Track The Price Step Directly.",
            "d": 2
        },
        {
            "q": "Which Label Preserves The Known Cause?",
            "s": "Your Practice App Reports A Timeout After A Disconnected Hand.",
            "o": [
                "Intentional Slow Fold",
                "Uncertain Hand Strength",
                "Disconnected Before Submission",
                "Deliberate Extended Thought"
            ],
            "c": 2,
            "e": "A Known Disconnect Explains Missing Access. It Does Not Show A Decision.",
            "d": 2
        },
        {
            "q": "What Is The Total Decision Time?",
            "s": "You Took Four Seconds On Each Of Three Decisions.",
            "o": [
                "Four Seconds",
                "Twelve Seconds",
                "Seven Seconds",
                "Sixteen Seconds"
            ],
            "c": 1,
            "e": "Add Three Intervals Of Four Seconds. The Total Is Twelve.",
            "d": 2
        },
        {
            "q": "Which Setting Should Be Tagged?",
            "s": "A Review Compares An Instant Preselected Action With A Manual Response.",
            "o": [
                "Opponent Stack Depth",
                "Dealer Button Location",
                "Total Session Result",
                "Automatic Action Enabled"
            ],
            "c": 3,
            "e": "A Preselection Can Execute Without A Fresh Click. Separate It From Manual Response Time.",
            "d": 2
        },
        {
            "q": "What Does The Cue Directly Report?",
            "s": "Your Clock Warns At Five Seconds. A Warning Just Sounded.",
            "o": [
                "Hand Quality",
                "Equity Needed",
                "Time Remaining",
                "Bet Strength"
            ],
            "c": 2,
            "e": "The Warning Is Tied To The Clock. It Supplies No Strategic Information.",
            "d": 1
        },
        {
            "q": "Why Might Repeating This Delay Disclose Information?",
            "s": "A Player Deliberately Pauses Before Every Bluff And Nowhere Else.",
            "o": [
                "The Delay Changes The Pot Size",
                "The Clock Changes Card Ranks",
                "The Pause Tracks One Action Type",
                "The Wait Changes The Blind Level"
            ],
            "c": 2,
            "e": "The Same Pause Accompanies Each Bluff In The Example. A Repeated Association May Become Visible.",
            "d": 2
        },
        {
            "q": "Which Pair Is Most Comparable?",
            "s": "You Need A Fair Before-And-After Timing Test After Changing Your Routine.",
            "o": [
                "New Spots Versus Memorized Ones",
                "Matched Drills Under The Same Clock",
                "One Table Versus Four Tables",
                "Live Play Versus A Timed Quiz"
            ],
            "c": 1,
            "e": "Keep The Task And Timing Conditions Similar. That Reduces Competing Explanations.",
            "d": 2
        },
        {
            "q": "What Should You Clarify?",
            "s": "The Dealer Has Not Finished Counting A Raise. Your First Checkpoint Is The Full Amount.",
            "o": [
                "The Total Raise",
                "The Previous Pot",
                "The Seat Number",
                "The Next Blind"
            ],
            "c": 0,
            "e": "A Partial Count Can Change. Ask For The Full Amount.",
            "d": 1
        },
        {
            "q": "Which Field Is Missing?",
            "s": "You Want To Compare Pace On Strong And Weak Hands, But Your Notes Contain Times Alone.",
            "o": [
                "Hand Category At Decision Time",
                "Date Of The Next Session",
                "Number Of Tables In The Room",
                "Final Pot After Showdown"
            ],
            "c": 0,
            "e": "The Proposed Comparison Needs A Category For Each Time. Record It At The Decision.",
            "d": 2
        },
        {
            "q": "What Fraction Finished Strictly Under Five?",
            "s": "Four Of Eight Manual Decisions Took Under Five Seconds. Two More Took Exactly Five.",
            "o": [
                "Two Of Eight",
                "Four Of Eight",
                "Six Of Eight",
                "Eight Of Eight"
            ],
            "c": 1,
            "e": "Exactly Five Is Outside A Strict Under-Five Rule. Count The First Four.",
            "d": 2
        },
        {
            "q": "What Data Would Complete The Comparison?",
            "s": "A Drill Asks Whether You Respond Faster After Losses. You Have Timed Only Hands Following Wins.",
            "o": [
                "Average Pot Size After Wins",
                "Longer Sessions After Wins",
                "More Decisions After Wins",
                "Matched Decisions After Losses"
            ],
            "c": 3,
            "e": "One Side Of The Comparison Is Missing. Add The Other Condition In Practice.",
            "d": 2
        },
        {
            "q": "How Can You Practice Every Step Without Timing Out?",
            "s": "Your Practice Hand Times Out Twice Before You Finish A Long Checklist. You Can Switch To Untimed Review.",
            "o": [
                "Rehearse In Untimed Review",
                "Skip The Last Two Checks",
                "Shorten The Decision Clock",
                "Count The Timeout As A Choice"
            ],
            "c": 0,
            "e": "Untimed Practice Lets You Complete The Sequence. Timed Drills Can Then Test Its Pace.",
            "d": 2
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
            "q": "Which Source Answers That Question?",
            "s": "The Crowd Goes Quiet During A Large River Bet. You Need The Call Amount.",
            "o": [
                "The Confirmed Wager",
                "The Prior Result",
                "The Size Of The Crowd",
                "Your Pulse Rate"
            ],
            "c": 0,
            "e": "Only The Wager Gives The Price. Silence Supplies No Amount.",
            "d": 2
        },
        {
            "q": "What Comes Before Counting?",
            "s": "Your Checklist Says Identify The Bettor, Then Count The Bet. The Clock Starts.",
            "o": [
                "Compare The Stacks",
                "Estimate The Pot",
                "Recall The Last Loss",
                "Identify Who Bet"
            ],
            "c": 3,
            "e": "Start With The Actor. The Amount Follows In This Checklist.",
            "d": 2
        },
        {
            "q": "What Earns The Process Point?",
            "s": "A Friend Says A Fold Will Look Weak. Your Drill Scores Whether You Verify The Action.",
            "o": [
                "Making A Quick Call",
                "Getting A Friend To Agree",
                "Checking The Action History",
                "Showing A Strong Hand"
            ],
            "c": 2,
            "e": "The Stated Score Rewards Verification. Approval Is Outside The Rubric.",
            "d": 2
        },
        {
            "q": "What Is Your Current Miss Streak?",
            "s": "Your Practice Stop Rule Triggers After Two Missed Checks In A Row. You Miss, Complete, Then Miss.",
            "o": [
                "Zero Misses",
                "Three Misses",
                "One Miss",
                "Two Misses"
            ],
            "c": 2,
            "e": "A Completed Check Broke The Streak. Only The Latest Miss Remains.",
            "d": 1
        },
        {
            "q": "What Can Resolve The Official Wager?",
            "s": "At A Live Table Two Players Announce Different Totals. The Dealer Is Available.",
            "o": [
                "Choose The Smaller Figure",
                "Request The Dealer's Count",
                "Use The Louder Estimate",
                "Average The Two Amounts"
            ],
            "c": 1,
            "e": "Two Estimates Conflict. Ask The Dealer To Confirm The Wager.",
            "d": 2
        },
        {
            "q": "Which Item Is A Direct Bodily Observation?",
            "s": "You Notice Tight Shoulders And Think Everyone Expects You To Win.",
            "o": [
                "A Costly Mistake Awaits",
                "Others Expect A Win",
                "A Bluff Is Coming",
                "Tight Shoulders"
            ],
            "c": 3,
            "e": "Muscle Tension Is Something You Noticed. The Other Statements Are Predictions Or Interpretations.",
            "d": 2
        },
        {
            "q": "How Much Time Precedes That Reserve?",
            "s": "A Timed Drill Gives Twelve Seconds. You Reserve Four For Checking Your Selection.",
            "o": [
                "Sixteen Seconds",
                "Twelve Seconds",
                "Four Seconds",
                "Eight Seconds"
            ],
            "c": 3,
            "e": "The Four Seconds Are Inside The Limit. Twelve Minus Four Gives Eight.",
            "d": 2
        },
        {
            "q": "Which Input Is Missing For Prize Analysis?",
            "s": "The Final Table Adds A Prize Jump. A Friend Offers A Cash-Game Answer Based Solely On Chip Value.",
            "o": [
                "The Table Color",
                "The Payout Structure",
                "The Spectator Count",
                "The Prior Cash Result"
            ],
            "c": 1,
            "e": "Cash Chip Values Alone Do Not Describe Prize Payments. The Payout Structure Is Required.",
            "d": 2
        },
        {
            "q": "Which Action Respects The Cutoff?",
            "s": "You Promised To Stop At Nine. At Nine You Feel Pressure To Recover A Loss.",
            "o": [
                "Move The Cutoff Back",
                "Add One More Orbit",
                "End Play At Nine",
                "Wait For A Profit"
            ],
            "c": 2,
            "e": "The Cutoff Was Set By Time. A Loss Does Not Extend It.",
            "d": 2
        },
        {
            "q": "Which Description Fits?",
            "s": "You Need A One-Sentence Description Without Predicting The Outcome.",
            "o": [
                "I Am About To Lose",
                "I Face A River Raise",
                "They Expect A Call",
                "I Will Be Embarrassed"
            ],
            "c": 1,
            "e": "A Raise Is A Recorded Event. The Rest Predict A Result Or A Reaction.",
            "d": 1
        },
        {
            "q": "Which Detail Should You Recover?",
            "s": "A Large Pot Makes You Forget Whether The Button Folded. The Replay Is Available.",
            "o": [
                "The Button's Last Action",
                "The Dealer's Next Move",
                "The Button's Last Win",
                "The Final Payout"
            ],
            "c": 0,
            "e": "The Missing Fact Concerns Who Remains. The Action Log Can Settle It.",
            "d": 2
        },
        {
            "q": "Which Setup Isolates That Cue?",
            "s": "You Want To Test Pressure From A Countdown Without Risking Money.",
            "o": [
                "Free Drills Versus Paid Events",
                "Timed Turns Versus Untimed Rivers",
                "Same Free Drills With And Without A Timer",
                "Different Formats On Different Clocks"
            ],
            "c": 2,
            "e": "A Matched Practice Set Changes The Timer Alone. The Other Designs Add Differences.",
            "d": 2
        },
        {
            "q": "How Many Process Points Did You Earn?",
            "s": "A Practice Score Gives One Point Per Completed Step. You Finish Three Of Five.",
            "o": [
                "Two Points",
                "Three Points",
                "One Point",
                "Five Points"
            ],
            "c": 1,
            "e": "Each Completed Step Earns One Point. Three Steps Earn Three.",
            "d": 1
        },
        {
            "q": "Where Should Verification Resume?",
            "s": "A Rail Comment Interrupts You Halfway Through Checking The Amount.",
            "o": [
                "At The Final Result Summary",
                "At The Next Hand In The Session",
                "At The Interrupted Amount Check",
                "At The Previous Session's Score"
            ],
            "c": 2,
            "e": "The Interrupted Check Is Unfinished. Verify It Before Relying On The Amount.",
            "d": 2
        },
        {
            "q": "Which Step Prevents A Selection Mismatch?",
            "s": "You Feel Rushed But The Clock Still Shows Time. Your Plan Requires One Review Of The Chosen Button.",
            "o": [
                "Compare The Previous Result",
                "Predict How The Pot Ends",
                "Check The Audience Reaction",
                "Read The Selected Action Back"
            ],
            "c": 3,
            "e": "Reading The Button Tests The Intended Selection. A Prediction Cannot Verify The Control.",
            "d": 2
        },
        {
            "q": "Which Change Removes The Countdown While You Review?",
            "s": "A Free Drill Pauses Automatically At Your Request.",
            "o": [
                "Hide The Chip Stacks",
                "Pause The Drill",
                "Skip The Review",
                "Mute The Sound"
            ],
            "c": 1,
            "e": "The Pause Stops The Timer. Muting A Sound Leaves The Countdown Running.",
            "d": 1
        },
        {
            "q": "What Should You Add To Measure Recall?",
            "s": "You Suspect Pressure Affects Your Recall. You Record Only How Much You Won.",
            "o": [
                "Actions Recalled Accurately",
                "Average Chips Won",
                "Session Profit Rank",
                "Size Of The Largest Winning Pot"
            ],
            "c": 0,
            "e": "Recall Requires Comparison With The Event Log. Results Measure A Different Outcome.",
            "d": 2
        },
        {
            "q": "What Full Amount Faces You To Call?",
            "s": "You Need To Distinguish The Bet From The Pot. The Pot Was 40 Before A Bet Of 15 With No Raise.",
            "o": [
                "15 Chips",
                "70 Chips",
                "40 Chips",
                "55 Chips"
            ],
            "c": 0,
            "e": "The Outstanding Bet Is 15. The Existing Pot Is Separate.",
            "d": 2
        },
        {
            "q": "Which Response Keeps The Boundary?",
            "s": "A Player Demands You Explain A Live Hand While Your Plan Forbids Discussing It.",
            "o": [
                "Confirm Their Guess",
                "Describe One Hole Card",
                "Decline To Discuss The Hand",
                "Give Your Exact Reasoning"
            ],
            "c": 2,
            "e": "Declining Keeps The Information Private. Even A Partial Answer Can Reveal It.",
            "d": 2
        },
        {
            "q": "What Confirms Whether The Action Registered?",
            "s": "The Screen Flashes A Connection Error During Submission. The History Is Available.",
            "o": [
                "The Amount You Intended",
                "The Accepted Action In History",
                "The Warning Sound",
                "A Memory Of Tapping"
            ],
            "c": 1,
            "e": "An Attempted Tap Does Not Prove Acceptance. Check The Recorded Event.",
            "d": 2
        },
        {
            "q": "How Many Steps Were Still Completed?",
            "s": "Your Pressure Rehearsal Uses A Five-Step Checklist. Two Steps Are Skipped When Observers Arrive.",
            "o": [
                "Five Steps",
                "Three Steps",
                "Seven Steps",
                "Two Steps"
            ],
            "c": 1,
            "e": "Subtract The Two Omissions From Five. Three Steps Remain.",
            "d": 2
        },
        {
            "q": "Which Set Has The Higher Error Rate?",
            "s": "You Compare Four Calm Drills With Eight Timed Drills. Both Sets Have Two Mistakes.",
            "o": [
                "Neither Has Errors",
                "Equal Rates",
                "The Timed Set",
                "The Calm Set"
            ],
            "c": 3,
            "e": "Two Of Four Is Half. Two Of Eight Is One Quarter.",
            "d": 1
        },
        {
            "q": "What Fulfills That Trigger?",
            "s": "Your Written Break Trigger Is Losing Track Of The Pot Twice. It Just Happened For The Second Time.",
            "o": [
                "Switch To Another Table",
                "Restart The Counter",
                "Take The Planned Break",
                "Wait For A Losing Hand"
            ],
            "c": 2,
            "e": "The Second Lapse Meets The Condition. Pot Results Do Not Enter The Rule.",
            "d": 2
        },
        {
            "q": "Which Amount Should You Verify Before Acting?",
            "s": "A Player Announces A Raise And Your App Still Shows The Previous Bet. You Can Wait For An Update.",
            "o": [
                "The Earlier Bet Size",
                "The Current Prize Jump",
                "The Updated Total To Call",
                "The Table's Average Pot"
            ],
            "c": 2,
            "e": "The Announced Raise May Change The Price. Check The Current Total.",
            "d": 2
        },
        {
            "q": "What Does The Count Comparison Show?",
            "s": "You Practiced Identifying Pressure Cues. During A Big Hand Your Hands Shake But Your Count Matches The Log.",
            "o": [
                "Your Count Was Accurate Here",
                "Pressure Improved Your Math",
                "Shaking Predicts A Mistake",
                "The Next Count Will Be Right"
            ],
            "c": 0,
            "e": "The Counts Agree For This Hand. One Match Does Not Establish A Cause Or Future Accuracy.",
            "d": 2
        },
        {
            "q": "Which Note Includes Both?",
            "s": "A Coach Asks For A Cue And A Concrete Response.",
            "o": [
                "When Rushed, Read Back The Bet",
                "I Should Feel Calmer Next Time",
                "The River Decision Took Longer",
                "The Last Hand Felt Stressful"
            ],
            "c": 0,
            "e": "The Cue Is Feeling Rushed. Reading Back The Bet Is An Observable Response.",
            "d": 2
        },
        {
            "q": "When Must Practice End To Leave The Full Debrief?",
            "s": "Your Rehearsal Has A Ten-Minute Limit, Including A Two-Minute Debrief.",
            "o": [
                "After Twelve Minutes",
                "After Ten Minutes",
                "After Two Minutes",
                "After Eight Minutes"
            ],
            "c": 3,
            "e": "The Debrief Uses Part Of The Block. Eight Minutes Remain For Rehearsal.",
            "d": 1
        },
        {
            "q": "What Removes The Remaining Visible Distraction?",
            "s": "You Want To Reduce Audience Distraction. A Muted Practice Replay Still Shows Chat.",
            "o": [
                "Change The Replay Speed",
                "Disable The Bet Labels",
                "Turn The Volume Lower",
                "Hide The Chat Panel"
            ],
            "c": 3,
            "e": "The Remaining Distraction Is Visual Text. Hide That Panel While Retaining Hand Information.",
            "d": 1
        },
        {
            "q": "Which Note Records An Actual Correction?",
            "s": "Your Partner Wants An Example Of Recovery After A Missed Check.",
            "o": [
                "I Thought About Reviewing My Timing",
                "I Reopened The Log And Verified The Raise",
                "I Won Despite Forgetting The Price",
                "I Felt Rushed As The Clock Ran Down"
            ],
            "c": 1,
            "e": "Reopening The Log Recovered The Missing Information. Feelings And Results Do Not Establish A Correction.",
            "d": 2
        },
        {
            "q": "What Comparison Accounts For Different Exposure?",
            "s": "A Single Crowded Session Contains More Errors Than A Quiet One, But The Crowded Session Was Twice As Long.",
            "o": [
                "Errors Per Decision",
                "Attendance Per Room",
                "Largest Error Alone",
                "Total Mistakes Alone"
            ],
            "c": 0,
            "e": "A Rate Uses The Number Of Opportunities. Raw Totals Ignore How Many Decisions Occurred.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-005: PATIENCE MASTER — Waiting for spots
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-005': [
        {
            "q": "Which Input Is Still Missing?",
            "s": "Your Entry Checklist Requires Both A Known Position And A Confirmed Price. You Know Only Your Position.",
            "o": [
                "The Current Price",
                "The Previous Result",
                "The Seat Location",
                "The Next Dealer"
            ],
            "c": 0,
            "e": "Position Is Known. The Price Remains Unknown.",
            "d": 2
        },
        {
            "q": "What Did Those Folds Change About The Next Deal?",
            "s": "You Folded Ten Hands And Now Feel Owed A Premium Pair In A Fresh Independent Deal.",
            "o": [
                "A Pair Became Due",
                "Nothing About Its Odds",
                "Strong Hands Became Rarer",
                "The Chance Of Aces Rose"
            ],
            "c": 1,
            "e": "Independent Shuffles Do Not Track Your Folds. The Next Deal Has The Same Distribution.",
            "d": 2
        },
        {
            "q": "Why Pause Before Using The Chart?",
            "s": "Your Practice Chart Covers Unopened Pots. Someone Raises Before You.",
            "o": [
                "Your Cards Have Two Ranks",
                "The Blinds Are Posted",
                "The Pot Is Already Open",
                "The Button Still Has Chips"
            ],
            "c": 2,
            "e": "A Raise Changes The Spot. The Unopened Chart No Longer Describes It.",
            "d": 1
        },
        {
            "q": "How Much Time Remains?",
            "s": "Your Plan Caps Practice At Twenty Minutes. You Have Spent Sixteen Waiting And Two Reviewing.",
            "o": [
                "Eighteen Minutes",
                "Sixteen Minutes",
                "Four Minutes",
                "Two Minutes"
            ],
            "c": 3,
            "e": "Waiting And Review Both Count. Eighteen Of Twenty Minutes Have Passed.",
            "d": 1
        },
        {
            "q": "Which Reason Comes From Social Pressure?",
            "s": "A Friend Challenges You To Enter The Next Pot Because You Look Bored.",
            "o": [
                "Confirming The Active Seats",
                "Rechecking The Current Price",
                "Identifying The First Raiser",
                "Proving You Will Get Involved"
            ],
            "c": 3,
            "e": "The Challenge Asks You To Prove Something. It Supplies No Hand Information.",
            "d": 2
        },
        {
            "q": "Which Entry Is Descriptive?",
            "s": "You Want To Log Boredom Without Inferring A Strategy Error.",
            "o": [
                "My Range Has Become Too Tight",
                "My Next Raise Will Be Wrong",
                "I Felt Restless After Six Folds",
                "The Table Forced Me To Loosen"
            ],
            "c": 2,
            "e": "The Feeling And Count Are Reported Directly. The Other Claims Need More Evidence.",
            "d": 2
        },
        {
            "q": "Which Condition Failed?",
            "s": "A Study Exercise Requires A Button Open Against Two Blinds. The Cutoff Has Already Limped.",
            "o": [
                "An Unopened Pot",
                "A Known Seat Order",
                "Two Blind Positions",
                "A Visible Button"
            ],
            "c": 0,
            "e": "A Limp Is A Voluntary Entry. This Example Does Not Begin With An Unopened Pot.",
            "d": 2
        },
        {
            "q": "How Should You Follow The Plan?",
            "s": "Your Plan Says To Stop When You Start Seeking Action For Its Own Sake. You Notice Exactly That Urge.",
            "o": [
                "Wait For A Big Win",
                "Seek A Faster Table",
                "Add Another Game",
                "End The Session"
            ],
            "c": 3,
            "e": "The Urge Itself Is The Stated Trigger. Switching Games Does Not Stop Play.",
            "d": 2
        },
        {
            "q": "What Share Did You Enter?",
            "s": "In Twelve Hands You Folded Nine Before The Flop And Entered The Other Three.",
            "o": [
                "Three Quarters",
                "One Third",
                "One Quarter",
                "One Half"
            ],
            "c": 2,
            "e": "Three Divided By Twelve Equals One Quarter. This Is A Description Of This Sample.",
            "d": 2
        },
        {
            "q": "What Should You Compare?",
            "s": "You Want To Measure How Often Impatience Changes A Planned Decision.",
            "o": [
                "Planned And Actual Actions",
                "Largest And Smallest Pots",
                "Seat Numbers And Wins",
                "Starting And Ending Balances"
            ],
            "c": 0,
            "e": "A Plan Deviation Is Visible In The Action Comparison. Record The Reason Separately.",
            "d": 2
        },
        {
            "q": "What Did The Dry Spell Replace?",
            "s": "Your Notes Say You Skipped The Range Check To End A Long Dry Spell.",
            "o": [
                "The Blind Posting",
                "The Range Check",
                "The Hand History",
                "The Dealer Change"
            ],
            "c": 1,
            "e": "The Skipped Step Was Checking The Range. A Long Wait Supplies No Substitute For It.",
            "d": 2
        },
        {
            "q": "Who Entered Voluntarily First?",
            "s": "A Drill Asks You To Identify The First Voluntary Entry. Two Players Fold And The Third Calls The Blind.",
            "o": [
                "The Forced Blind",
                "The Third Player",
                "The Second Player",
                "The First Player"
            ],
            "c": 1,
            "e": "Folds Put No Voluntary Chips In. The Third Player Chose To Call.",
            "d": 2
        },
        {
            "q": "How Long Is The Current Fold Streak?",
            "s": "A Practice Block Permits A Break After Five Consecutive Folds. Your Sequence Is Fold, Fold, Call, Fold, Fold.",
            "o": [
                "Five Hands",
                "Two Hands",
                "Four Hands",
                "One Hand"
            ],
            "c": 1,
            "e": "The Call Interrupted The Earlier Sequence. The Final Two Folds Form The Current Streak.",
            "d": 2
        },
        {
            "q": "Which Exercise Fits Without Extending The Block?",
            "s": "You Have Three Minutes For Review. One Candidate Exercise Needs Five Minutes And Another Needs Two.",
            "o": [
                "The Five-Minute Exercise",
                "Two Five-Minute Runs",
                "Both In Sequence",
                "The Two-Minute Exercise"
            ],
            "c": 3,
            "e": "Only The Shorter Exercise Fits. It Leaves One Minute.",
            "d": 2
        },
        {
            "q": "What Meets Both Conditions?",
            "s": "Your List Permits Reviewing Marked Hands While Away From Live Play. You Want Practice Without Entering Another Pot.",
            "o": [
                "Wait At An Active Table",
                "Enter A New Tournament",
                "Review A Saved Hand Offline",
                "Join A Short Cash Session"
            ],
            "c": 2,
            "e": "A Saved Hand Provides A Decision To Study. It Creates No New Live Exposure.",
            "d": 2
        },
        {
            "q": "What Makes The Entry Counts Comparable?",
            "s": "You Compare Patience At Two Tables. One Dealt Twice As Many Hands In The Same Hour.",
            "o": [
                "Entries Per Hand Dealt",
                "Net Chips Per Session",
                "Minutes In The Room",
                "Entries Per Hour Alone"
            ],
            "c": 0,
            "e": "Hands Dealt Measure Opportunities To Enter. Equal Clock Time Need Not Mean Equal Exposure.",
            "d": 2
        },
        {
            "q": "Which Note Qualifies?",
            "s": "Your Workbook Labels Any Entry Made Solely To Relieve Boredom As Forced Action.",
            "o": [
                "I Called Just To Break The Wait",
                "I Checked The Size Before Calling",
                "I Marked A Close Hand For Review",
                "I Folded After Checking Position"
            ],
            "c": 0,
            "e": "Only The Call Made To End The Wait States Boredom As Its Reason. Speed Alone Would Not Show That.",
            "d": 2
        },
        {
            "q": "What Should You Match Before Applying The Example?",
            "s": "A Raise Comes From A Different Position Than The One In Your Saved Example.",
            "o": [
                "The Length Of The Wait",
                "The Last Pot Winner",
                "The Opener's Position",
                "The Color Of The Felt"
            ],
            "c": 2,
            "e": "The Two Openers Occupy Different Positions. That Is The Known Mismatch To Resolve.",
            "d": 1
        },
        {
            "q": "Which Choice Keeps The Original Boundary?",
            "s": "Your Session Ends When The Alarm Sounds. It Rings While You Are Between Hands.",
            "o": [
                "Leave Before The Next Deal",
                "Stay For A Premium Pair",
                "Play Until The Next Win",
                "Wait For One More Button"
            ],
            "c": 0,
            "e": "The Alarm Ends The Block. A Card-Based Exception Changes The Agreement.",
            "d": 1
        },
        {
            "q": "How Do The Observed Rates Compare?",
            "s": "You Took Four Unplanned Entries In Twenty Opportunities Yesterday And Two In Ten Today.",
            "o": [
                "Today Was Twice As High",
                "Both Are Ten Percent",
                "Yesterday Was Twice As High",
                "Both Are Twenty Percent"
            ],
            "c": 3,
            "e": "Four Of Twenty And Two Of Ten Each Reduce To One Fifth. The Counts Differ But The Rates Match.",
            "d": 1
        },
        {
            "q": "When Should You Record Your Intended Decision?",
            "s": "You Are Studying Patience With A Hidden-Result Replay. The Next Cards Are Still Covered.",
            "o": [
                "After Seeing The River",
                "Before Revealing The Runout",
                "After The Pot Is Awarded",
                "After Reading The Winner's Note"
            ],
            "c": 1,
            "e": "A Prediction Recorded Now Preserves Your Original Reasoning. Later Cards Add Hindsight.",
            "d": 1
        },
        {
            "q": "Which Response Preserves The Limit?",
            "s": "A Seat Opens In A Game Outside Your Written Limits. Waiting Is Frustrating.",
            "o": [
                "Raise The Limit Now",
                "Borrow The Difference",
                "Decline The Seat",
                "Take A Short Trial"
            ],
            "c": 2,
            "e": "An Opening Does Not Change The Written Boundary. Declining Keeps It Intact.",
            "d": 1
        },
        {
            "q": "Which Note Identifies The Selection Rule?",
            "s": "Your Coach Wants An Exercise On First Entry From The Button.",
            "o": [
                "I Reviewed The Biggest Winning Pot",
                "I Filtered For Unopened Button Spots",
                "I Opened The First Available Clip",
                "I Chose The Newest Hand In My Log"
            ],
            "c": 1,
            "e": "The Button And Prior Action Define A Specific Practice Situation. Recency Alone Does Not Match It.",
            "d": 2
        },
        {
            "q": "How Many Players Are Still Involved?",
            "s": "A Drill Requires A Heads-Up Flop. The Opener And Two Callers Remain.",
            "o": [
                "Four Players",
                "One Player",
                "Three Players",
                "Two Players"
            ],
            "c": 2,
            "e": "Count The Opener Plus Both Callers. Three Remain, So The Drill Requires A Different Example.",
            "d": 2
        },
        {
            "q": "Which Check Would Address The New Information?",
            "s": "You Notice Your Hand Moving Toward The Call Button Before Reading A New Raise.",
            "o": [
                "Review The Waiting List",
                "Count Recent Folds",
                "Recall Your Last Payoff",
                "Read The Updated Amount"
            ],
            "c": 3,
            "e": "A New Raise Changes The Amount Faced. The Wait Is Separate From That Price.",
            "d": 2
        },
        {
            "q": "How Many Should Be Set Aside As Off-Topic?",
            "s": "You Have A List Of Eight Hands To Review. Three Match The Current Study Topic.",
            "o": [
                "Eleven Hands",
                "Three Hands",
                "Eight Hands",
                "Five Hands"
            ],
            "c": 3,
            "e": "Take The Three Matches From Eight. Five Belong Outside This Block.",
            "d": 1
        },
        {
            "q": "Which Record Establishes Advance Planning?",
            "s": "You Want To Distinguish A Planned Change From A Reaction To Inactivity.",
            "o": [
                "A Reason Added After The Session",
                "A Guess From The Final Chip Count",
                "A Dated Rule Written Before The Session",
                "A Comment After A Long Wait"
            ],
            "c": 2,
            "e": "The Dated Rule Predates The Dry Spell. A Later Explanation Cannot Establish When You Formed It.",
            "d": 2
        },
        {
            "q": "Which Conclusion Is Supported?",
            "s": "A Player Claims Your Last Seven Folds Prove You Are Playing Too Tightly. Your Cards And The Action Are Unavailable.",
            "o": [
                "All Seven Folds Were Errors",
                "Seven Folds Were Observed",
                "Seven Profitable Calls Were Missed",
                "The Opening Range Was Too Small"
            ],
            "c": 1,
            "e": "The Count Is Known. Judging The Decisions Requires Context.",
            "d": 2
        },
        {
            "q": "What Is A Valid Reason To Skip?",
            "s": "Your Practice Routine Allows Skipping A Drill If A Required Stack Size Is Missing.",
            "o": [
                "The Effective Stack Is Unknown",
                "The Last Example Was Easy",
                "The Last Drill Ended In A Fold",
                "The Previous Hand Was Slow"
            ],
            "c": 0,
            "e": "The Stack Is A Required Field. The Other Details Do Not Meet The Stated Condition.",
            "d": 2
        },
        {
            "q": "Which Task Fits?",
            "s": "During A Quiet Stretch You Want A Neutral Observation Task With No Extra Bets.",
            "o": [
                "Track Who Opens Each Pot",
                "Enter The Next Three Hands",
                "Raise To Test A Reaction",
                "Call To See More Flops"
            ],
            "c": 0,
            "e": "Tracking Public Actions Requires No Extra Entry. The Other Tasks Add Bets.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-006: FOCUS FLOW — Concentration drills
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-006': [
        {
            "q": "Which Detail Should You Recover From The Action Log?",
            "s": "A Phone Alert Distracts You Just As Someone Raises.",
            "o": [
                "Your Last Result",
                "The Raise Amount",
                "The Chat Timestamp",
                "The Next Blind Level"
            ],
            "c": 1,
            "e": "The Interruption Overlapped The Raise. Recheck Its Size Before Relying On Memory.",
            "d": 2
        },
        {
            "q": "Which Adjustment Restores The Missing Information?",
            "s": "You Are Replaying A Hand. Chat Covers The Last Community Card.",
            "o": [
                "Collapse The Chat Panel",
                "Mute Notification Sounds",
                "Change The Table Color",
                "Hide The Stack Labels"
            ],
            "c": 0,
            "e": "The Obstruction Is Visual. Move It Away From The Board.",
            "d": 2
        },
        {
            "q": "Which Board Belongs In The Current Assessment?",
            "s": "The Previous Hand Ended With A Flush. A New Flop Shows Three Different Suits.",
            "o": [
                "The Three-Suit Flop",
                "The Previous Turn Cards",
                "The Earlier Flush Board",
                "The Previous Five Cards"
            ],
            "c": 0,
            "e": "The New Hand Has A Fresh Board. The Earlier Cards Belong To A Different Deal.",
            "d": 2
        },
        {
            "q": "How Many Opponents Remain?",
            "s": "You Are Tracking Active Opponents. Four Saw The Flop Including You And One Opponent Folded.",
            "o": [
                "Two Opponents",
                "Four Opponents",
                "One Opponent",
                "Three Opponents"
            ],
            "c": 0,
            "e": "Three Opponents Saw The Flop. Subtract The One Who Folded.",
            "d": 2
        },
        {
            "q": "What Should You Recompute As The Next Hand Begins?",
            "s": "A Replay Shows The Dealer Button Moved One Seat Between Hands.",
            "o": [
                "Your Last Hand Rank",
                "The Previous Payout",
                "The Previous Pot",
                "Your Current Position"
            ],
            "c": 3,
            "e": "Position Depends On The Button. The Previous Hand's Result Is Already Fixed.",
            "d": 1
        },
        {
            "q": "Which Question Restores That Missing Fact?",
            "s": "You Can Recall The Pot But Lost Track Of The Last Bettor.",
            "o": [
                "How Large Was The Pot",
                "Who Made The Last Bet",
                "When Is The Next Break",
                "Who Won The Prior Hand"
            ],
            "c": 1,
            "e": "The Gap Is The Actor's Identity. Asking For The Amount Would Address Another Field.",
            "d": 1
        },
        {
            "q": "What Did That Response Identify?",
            "s": "Your Focus Drill Requires Naming Every Suit On The Flop. You Say Ace, King, Seven.",
            "o": [
                "Ranks And Suits",
                "Betting Order",
                "Suits Alone",
                "Ranks Alone"
            ],
            "c": 3,
            "e": "Ace, King And Seven Identify Ranks. Suit Names Are Missing.",
            "d": 2
        },
        {
            "q": "How Many Clubs Are Visible On The Board?",
            "s": "The Practice Board Is Ac 6c 2h. Your Task Is To Count Clubs.",
            "o": [
                "Three Clubs",
                "Zero Clubs",
                "Two Clubs",
                "One Club"
            ],
            "c": 2,
            "e": "The Ace And Six Carry The Club Suit. The Deuce Is A Heart.",
            "d": 2
        },
        {
            "q": "How Many Community Cards Should You Be Tracking?",
            "s": "You Pause A Replay After The Turn, Before The River.",
            "o": [
                "Two Cards",
                "Three Cards",
                "Four Cards",
                "Five Cards"
            ],
            "c": 2,
            "e": "The Turn Adds One Card To The Three-Card Flop. The River Has Not Arrived.",
            "d": 2
        },
        {
            "q": "Which Ordering Repairs The Street Sequence?",
            "s": "A Distracted Note Lists A River Action Before The Turn In One Ordinary Hold'em Hand.",
            "o": [
                "Flop, River, Turn",
                "Flop, Turn, River",
                "River, Turn, Flop",
                "Turn, Flop, River"
            ],
            "c": 1,
            "e": "The Turn Follows The Flop. The River Comes Last.",
            "d": 2
        },
        {
            "q": "How Many Chips Are Now In The Middle?",
            "s": "A Replay Starts With A Pot Of 60. An Opponent Bets 20 And You Have Yet To Act.",
            "o": [
                "100 Chips",
                "40 Chips",
                "60 Chips",
                "80 Chips"
            ],
            "c": 3,
            "e": "Add The Opponent's 20 To 60. Your Possible Call Is Not In The Pot Yet.",
            "d": 1
        },
        {
            "q": "What Have You Left Out?",
            "s": "You Intend To Check The Cards, Price And Position. You Name The Cards And Position.",
            "o": [
                "The Seat Relative To The Button",
                "The Ranks Of Your Cards",
                "The Suits Of Your Cards",
                "The Price To Continue"
            ],
            "c": 3,
            "e": "The Price Was The Second Item. Neither A Seat Nor A Card Identifies It.",
            "d": 1
        },
        {
            "q": "What Change Directly Removes The Moving Distraction?",
            "s": "You Are Studying Seat Order. A Video In Another Window Keeps Catching Your Eye.",
            "o": [
                "Pause The Other Video",
                "Enlarge The Pot Label",
                "Lower The Table Sound",
                "Rearrange The Chip Colors"
            ],
            "c": 0,
            "e": "The Motion Comes From The Video. Pausing It Removes That Competing Stimulus.",
            "d": 1
        },
        {
            "q": "What Belongs Outside That Decision Snapshot?",
            "s": "A Hand Review Asks For Facts Visible Before Your Action. Your Notes Include A Later Showdown.",
            "o": [
                "The Open Positions",
                "The Later Revealed Cards",
                "The Current Bet Size",
                "The Visible Board"
            ],
            "c": 1,
            "e": "The Showdown Happened Later. Exclude Its Information From The Earlier Snapshot.",
            "d": 2
        },
        {
            "q": "Which Change Tests A Lower Attention Load?",
            "s": "You Have Lost Track Of The Action In Both Of Two Simultaneous Replays.",
            "o": [
                "Speed Up Both Replays",
                "Add A Second Commentary",
                "Review One Hand At A Time",
                "Compare Three Boards At Once"
            ],
            "c": 2,
            "e": "A Single Hand Reduces Simultaneous Inputs. The Other Choices Retain Or Increase Them.",
            "d": 2
        },
        {
            "q": "How Many Happened Without An Alert?",
            "s": "Your Log Records Five Attention Lapses. Three Happened During Message Alerts.",
            "o": [
                "Three Lapses",
                "Two Lapses",
                "Eight Lapses",
                "Five Lapses"
            ],
            "c": 1,
            "e": "Three Of Five Coincided With Alerts. Two Did Not.",
            "d": 2
        },
        {
            "q": "What Is Established So Far?",
            "s": "You Need To Test Whether An Alert Caused A Missed Count. One Alert And One Miss Coincided.",
            "o": [
                "The Alert Caused The Miss",
                "The Alert Improved Recall",
                "The Miss Triggered The Alert",
                "They Happened Together"
            ],
            "c": 3,
            "e": "The Timing Is Recorded. One Coincidence Does Not Identify A Cause.",
            "d": 1
        },
        {
            "q": "Which Note Fills All Three?",
            "s": "A Replay Resumes After A Pause. Your Checkpoint Asks For Street, Actors And Outstanding Wager.",
            "o": [
                "Turn, Button Bets, 20 To Call",
                "Turn, Pot 80, Two Players Left",
                "Turn, Button Bets, Time Running",
                "Button Bets, 20, Hand Number 12"
            ],
            "c": 0,
            "e": "The Complete Record Names The Turn, The Bettor And The Price. Each Alternative Lacks One.",
            "d": 2
        },
        {
            "q": "Which Card Is Duplicated?",
            "s": "Your Task Is To Spot A Duplicated Card. Your Hand Is Ah Qd And The Recorded Flop Is Ah 7s 4c.",
            "o": [
                "Four Of Clubs",
                "Ace Of Hearts",
                "Seven Of Spades",
                "Queen Of Diamonds"
            ],
            "c": 1,
            "e": "The Same Ace Appears In Both Lists. Flag The Record Before Using It.",
            "d": 2
        },
        {
            "q": "How Much Can Both Players Still Match?",
            "s": "You Are Reviewing A Heads-Up Wager. One Stack Has 40 And The Other 75 Behind.",
            "o": [
                "75 Chips",
                "35 Chips",
                "115 Chips",
                "40 Chips"
            ],
            "c": 3,
            "e": "The Shorter Stack Limits What Both Can Match. Its Remaining Amount Is 40.",
            "d": 2
        },
        {
            "q": "Which Amount Is Relevant To Your Current Price?",
            "s": "You Tagged A Hand Because You Missed A Raise. During Review You Found A Second Raise Before Your Turn.",
            "o": [
                "The Latest Outstanding Total",
                "The Original Opening Amount",
                "The First Raise Alone",
                "The Previous Hand's Bet"
            ],
            "c": 0,
            "e": "The Second Raise Supersedes The Earlier Target. Account For Any Chips You Already Put In.",
            "d": 2
        },
        {
            "q": "Which Identifier Would Distinguish Those Live Windows?",
            "s": "While Reviewing You Read The Right Cards From The Wrong Table.",
            "o": [
                "The Common Game Type",
                "The Table ID",
                "The Current Minute",
                "The Shared Stakes"
            ],
            "c": 1,
            "e": "An ID Distinguishes Tables Even When The Format And Stakes Match. Check It With The Hand Number.",
            "d": 2
        },
        {
            "q": "How Should That Call Appear In The Focus Log?",
            "s": "Your Task Is To Mark Missed Actions As They Happen. A History Later Fills In A Missed Call.",
            "o": [
                "Correct On The First Pass",
                "Recorded As Two Misses",
                "Initially Missed, Later Recovered",
                "Excluded Because Recovered"
            ],
            "c": 2,
            "e": "The Recovery Changes What You Now Know. It Does Not Undo The Original Lapse.",
            "d": 2
        },
        {
            "q": "Which Cue Remains Available?",
            "s": "A Sound Cue Marks Your Turn, But You Muted Sound. The Action Indicator Is Still Visible.",
            "o": [
                "The Previous Dealer Change",
                "The Muted Turn Chime",
                "An Earlier Hand Alert",
                "The Visual Turn Indicator"
            ],
            "c": 3,
            "e": "The Screen Still Identifies The Actor. A Muted Signal Cannot Provide That Cue.",
            "d": 2
        },
        {
            "q": "What Is Your Combined Recall Score?",
            "s": "You Correctly Recall Eight Of Ten Actions, Then All Five Actions In A Shorter Hand.",
            "o": [
                "Nine Of Fifteen",
                "Fifteen Of Fifteen",
                "Thirteen Of Fifteen",
                "Eight Of Fifteen"
            ],
            "c": 2,
            "e": "Add Eight And Five Correct Responses. The Total Number Tested Is Fifteen.",
            "d": 1
        },
        {
            "q": "Which Entry Describes Only Visible Behavior?",
            "s": "Your Coach Asks You To Separate Observation From A Guess About Motive.",
            "o": [
                "The Player Wanted To Intimidate Me",
                "The Player Regretted The Call",
                "The Player Looked At The Clock",
                "The Player Hoped For A Fold"
            ],
            "c": 2,
            "e": "The Glance Is Visible. A Motive Needs Further Evidence.",
            "d": 2
        },
        {
            "q": "What Would Verify The Current Hand?",
            "s": "You Suspect The Displayed Board Is Stale After Reconnecting.",
            "o": [
                "Use The Cards From The Previous Window",
                "Check The Current Session Balance",
                "Match Hand ID And Current Board To The Log",
                "Recall The Last Winning Combination"
            ],
            "c": 2,
            "e": "A Matching Hand ID Links The Board To The Right Deal. A Balance Cannot Establish The Cards.",
            "d": 2
        },
        {
            "q": "What Does The Latest Sequence Require?",
            "s": "Your Practice Plan Says To Pause On Two Consecutive Missed Actors. You Identify, Miss, Miss.",
            "o": [
                "Count Only Missed Bets",
                "Wait For A Third Miss",
                "Reset Without A Pause",
                "Pause The Exercise"
            ],
            "c": 3,
            "e": "The Last Two Actors Were Missed Consecutively. That Meets The Pause Rule.",
            "d": 2
        },
        {
            "q": "Which Cue Redirects Attention To The Present Hand?",
            "s": "You Need A Quick Factual Cue To Return To The Live Decision After Thinking About Yesterday.",
            "o": [
                "What Amount Am I Facing Now",
                "How Much Was Yesterday's Biggest Pot",
                "Why Did I Lose Yesterday",
                "What Will My Week Total Be"
            ],
            "c": 0,
            "e": "The Current Amount Is Part Of The Present Decision. The Other Questions Shift Away From It.",
            "d": 1
        },
        {
            "q": "What Metric Adjusts For Length?",
            "s": "You Want To Check Whether Your Focus Improved After Turning Off Chat. The Two Drill Sets Had Different Lengths.",
            "o": [
                "Missed Actions Per Action Shown",
                "Total Misses Per Set",
                "Longest Hand In Each Set",
                "Number Of Hands Won"
            ],
            "c": 0,
            "e": "Divide Misses By Opportunities. The Resulting Rate Accounts For Different Action Counts.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-007: RESULT DETACHMENT — Process over outcome
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-007': [
        {
            "q": "How Should The Checklist Score That Step?",
            "s": "You Skipped A Required Stack Check But Won The Pot.",
            "o": [
                "Removed From Scoring",
                "Missed Despite The Win",
                "Completed By Winning",
                "Completed At Showdown"
            ],
            "c": 1,
            "e": "The Check Was Skipped. Winning Cannot Supply The Missing Step.",
            "d": 2
        },
        {
            "q": "What Bias Does That Order Target?",
            "s": "Your Review Hides The River Until You Explain A Turn Call.",
            "o": [
                "Misreading The Chip Colors",
                "Confusing The Seat Order",
                "Forgetting The Blind Level",
                "Judging By The Later Card"
            ],
            "c": 3,
            "e": "The River Was Unknown On The Turn. Hiding It Preserves That Information Boundary.",
            "d": 1
        },
        {
            "q": "What Can Receive The Same Process Score?",
            "s": "Two Decisions Have Identical Recorded Inputs And Reasoning But Different Runouts.",
            "o": [
                "The Decisions Before The Runout",
                "The Chips Ultimately Won",
                "The Cards Dealt Afterward",
                "The Final Hand Ranks"
            ],
            "c": 0,
            "e": "The Process Rubric Uses The Same Inputs. The Later Cards Can Change Results.",
            "d": 1
        },
        {
            "q": "What Did The Reveal Establish?",
            "s": "You Folded And Later Learned A Bluff Would Have Lost To Your Hand.",
            "o": [
                "You Would Beat That Holding",
                "Your Fold Was A Strategy Error",
                "Every Similar Bet Is A Bluff",
                "Your Opponent Bluffs Too Often"
            ],
            "c": 0,
            "e": "One Reveal Identifies The Particular Holding. It Does Not Establish The Whole Betting Range.",
            "d": 2
        },
        {
            "q": "Which Item Qualifies?",
            "s": "A Friend Praises A Call Because The Last Card Helped. You Want Evidence Available At The Call.",
            "o": [
                "The Final River Card",
                "The Winning Payout",
                "The Price Offered Then",
                "The Later Applause"
            ],
            "c": 2,
            "e": "The Price Was Available At The Decision. The Rest Arrived Later.",
            "d": 1
        },
        {
            "q": "How Many Passed The Process Rubric?",
            "s": "You Recorded Six Sound Processes By Your Rubric. Two Ended In Losses.",
            "o": [
                "Six Hands",
                "Eight Hands",
                "Four Hands",
                "Two Hands"
            ],
            "c": 0,
            "e": "All Six Met The Stated Criteria. Losses Are Tracked Separately.",
            "d": 2
        },
        {
            "q": "Where Should A Rivered Flush That Won The Pot Go?",
            "s": "Your Log Has Columns For Reasoning And Outcome.",
            "o": [
                "The Preflop Rationale",
                "The Initial Range Estimate",
                "The Outcome Column",
                "The Planned Response"
            ],
            "c": 2,
            "e": "The River Describes What Happened. It Was Not A Known Preflop Input.",
            "d": 2
        },
        {
            "q": "Which Comparison Is Missing?",
            "s": "You Review Only Pots You Lost.",
            "o": [
                "Streets Of Losing Folds",
                "Quality Of Winning Decisions",
                "Size Of The Lost Pots",
                "Timing Of Losing Calls"
            ],
            "c": 1,
            "e": "Winning Decisions Are Absent. The Sample Cannot Compare The Two Outcomes.",
            "d": 2
        },
        {
            "q": "What Is The Expected Net Per Toss?",
            "s": "A Practice Coin Awards Two Points For Heads And Costs One For Tails. It Is Fair.",
            "o": [
                "Half A Point Lost",
                "One Point Gained",
                "Two Points Gained",
                "Half A Point Gained"
            ],
            "c": 3,
            "e": "Average Plus Two And Minus One With Equal Weights. The Result Is Plus One Half.",
            "d": 2
        },
        {
            "q": "What Was The Realized Change On That Toss?",
            "s": "A Coin-Toss Exercise Loses One Point On Its First Toss.",
            "o": [
                "Half A Point Gained",
                "One Point Lost",
                "Zero Change",
                "Two Points Gained"
            ],
            "c": 1,
            "e": "The First Toss Produced A Loss Of One. An Average Over Possibilities Is A Different Number.",
            "d": 2
        },
        {
            "q": "Which Source Best Preserves Your Earlier Uncertainty?",
            "s": "You Say A River Card Was Obvious After Seeing It. Your Earlier Note Listed Several Possible Cards.",
            "o": [
                "The Timestamped Note",
                "The Showdown Reaction",
                "A Later Edited Recap",
                "Your Present Certainty"
            ],
            "c": 0,
            "e": "The Earlier Note Predates The Reveal. A Later Belief Can Reflect Hindsight.",
            "d": 2
        },
        {
            "q": "How Was That Comparison Requirement Met?",
            "s": "A Practice Rule Requires Comparing Two Options. You Compared Both, Chose One And Lost.",
            "o": [
                "The Result Was Favorable",
                "Both Options Were Played",
                "The Winner Was Identified",
                "Both Options Were Examined"
            ],
            "c": 3,
            "e": "The Task Required Evaluation Of Alternatives. One Outcome Does Not Erase The Comparison.",
            "d": 2
        },
        {
            "q": "What Correction Addresses The Input Error?",
            "s": "You Awarded A High Grade For A Win, Then Noticed The Hand Was Entered With The Wrong Stack.",
            "o": [
                "Leave The Grade Because It Won",
                "Adjust Only The Final Payout",
                "Erase The Opponent's Cards",
                "Regrade Using The Verified Stack"
            ],
            "c": 3,
            "e": "The Stack Affected The Decision Record. Correct That Input Before Evaluating The Line.",
            "d": 2
        },
        {
            "q": "What Differs In Their Information Sets?",
            "s": "One Student Sees The Result Before Grading. Another Grades Without Seeing It.",
            "o": [
                "Access To The Outcome",
                "The Position Of The Button",
                "The Original Bet Sizes",
                "The Original Hole Cards"
            ],
            "c": 0,
            "e": "Only One Reviewer Sees The Outcome. Both Can Use The Same Hand History Up To The Decision.",
            "d": 2
        },
        {
            "q": "Which Selection Rule Fits?",
            "s": "You Want A Sample Chosen Without Reference To Profit.",
            "o": [
                "The Ten Biggest Wins",
                "Each Losing Showdown",
                "Every Tenth Hand Dealt",
                "All Profitable Calls"
            ],
            "c": 2,
            "e": "A Fixed Interval Ignores The Outcome. The Other Groups Depend On Results.",
            "d": 2
        },
        {
            "q": "Which Statement Is Compatible With That Estimate?",
            "s": "Your Model Estimated A One-In-Four Chance Of An Event. It Happened Once.",
            "o": [
                "The Estimate Was Certainly Wrong",
                "The Event Was Certain",
                "The Model Predicted A Miss Only",
                "The Event Had A Positive Chance"
            ],
            "c": 3,
            "e": "A One-In-Four Event Can Occur. One Observation Cannot Validate Calibration.",
            "d": 2
        },
        {
            "q": "How Should You Label Execution?",
            "s": "A Hand Won After An Accidental Click. You Intended To Check And Submitted A Bet.",
            "o": [
                "Intent Changed After Settlement",
                "Execution Was Validated By Profit",
                "Action Matched The Plan",
                "Action Differed From Intent"
            ],
            "c": 3,
            "e": "Compare The Submitted Bet With The Intended Check. They Differ Even Though The Hand Won.",
            "d": 2
        },
        {
            "q": "What Evidence Would Improve That Evaluation?",
            "s": "You Wrote That A Call Was Poor Solely Because Your Opponent Showed A Strong Hand.",
            "o": [
                "The Size Of The Losing Streak",
                "The Final Order Of Finish Alone",
                "The Price And Plausible Range At The Time",
                "The Opponent's Celebration Afterward"
            ],
            "c": 2,
            "e": "A Decision Faces Possible Holdings At A Price. The Revealed Hand Is One Realization.",
            "d": 2
        },
        {
            "q": "What Is Its Expected Net Score?",
            "s": "A Free Drill Pays Four Points On A Win And Loses Four On A Loss. It Wins Half The Time.",
            "o": [
                "Four Points Gained",
                "Eight Points Gained",
                "Two Points Lost",
                "Zero Points"
            ],
            "c": 3,
            "e": "Equal Weights On Plus Four And Minus Four Cancel. Individual Outcomes Still Vary.",
            "d": 2
        },
        {
            "q": "What Can Be Recorded With Certainty?",
            "s": "Your Opponent Folded To A Bluff. You Do Not Know What They Held.",
            "o": [
                "They Will Fold Next Time",
                "They Folded This Time",
                "They Folded A Better Hand",
                "They Held A Missed Draw"
            ],
            "c": 1,
            "e": "The Fold Is Visible. The Cards And Next Response Are Unknown.",
            "d": 2
        },
        {
            "q": "How Much Did The Grade Increase?",
            "s": "You Gave A Decision Seven Points Before The Reveal And Nine Afterward. Nothing About The Process Changed.",
            "o": [
                "Sixteen Points",
                "Nine Points",
                "Two Points",
                "Seven Points"
            ],
            "c": 2,
            "e": "Nine Minus Seven Is Two. Investigate Why The Outcome Affected A Process Grade.",
            "d": 2
        },
        {
            "q": "Which Required Item Lacks Documentation?",
            "s": "Your Checklist Requires Both A Count And A Range Estimate. Only A Count Appears In The Notes.",
            "o": [
                "The Next Board Card",
                "The Range Estimate",
                "The Final Winner",
                "The Chip Count"
            ],
            "c": 1,
            "e": "The Count Is Present. A Missing Note Leaves The Estimate Unverified.",
            "d": 1
        },
        {
            "q": "What Should You Match Before Relying On Its Feedback?",
            "s": "After Losing You Discover The Review Tool Used A Different Game Format.",
            "o": [
                "The Number Of Losses",
                "The Winner's Nickname",
                "The Actual Format",
                "The Last Payout Size"
            ],
            "c": 2,
            "e": "The Tool Evaluated A Different Setup. Match The Game Before Comparing Decisions.",
            "d": 1
        },
        {
            "q": "Which Question Fits?",
            "s": "A Coach Asks For A Process Question Instead Of A Result Question.",
            "o": [
                "Did I Verify The Price",
                "Who Collected The Chips",
                "What Was My Final Profit",
                "Did I Win The Pot"
            ],
            "c": 0,
            "e": "Verifying Price Is A Decision Step. The Other Questions Concern Results.",
            "d": 2
        },
        {
            "q": "Which Number Can You Compute?",
            "s": "You Counted Eight Wins In Twenty Hands. The History Lacks Decision Details.",
            "o": [
                "Eight Justified Calls",
                "A Forty Percent Error Rate",
                "A Forty Percent Win Share",
                "Twelve Incorrect Folds"
            ],
            "c": 2,
            "e": "Eight Divided By Twenty Is Forty Percent. The Log Does Not Classify Decisions.",
            "d": 1
        },
        {
            "q": "What Is Missing From That Justification?",
            "s": "A Player Says They Made The Right Choice Because A Rival Disliked It.",
            "o": [
                "A Stronger Reaction From The Rival",
                "Evidence About The Decision Itself",
                "A Second Opinion About The Rival",
                "A Count Of Spectators Nearby"
            ],
            "c": 1,
            "e": "A Reaction Is Not A Decision Criterion. Check The Actual Inputs And Reasoning.",
            "d": 1
        },
        {
            "q": "What Does The Chart Comparison Establish?",
            "s": "You Correctly Followed A Practice Chart But Entered A Losing Streak.",
            "o": [
                "The Chart Predicts A Recovery",
                "The Chart Fits Every Game",
                "You Followed That Chart",
                "The Losses Prove A Bad Chart"
            ],
            "c": 2,
            "e": "A Match Establishes Adherence. Applicability And Future Results Need Separate Evidence.",
            "d": 1
        },
        {
            "q": "Which Filter Serves The Target?",
            "s": "Your Review Target Is Finding Profitable Hands That Contained Errors.",
            "o": [
                "Losses With Failed Checks",
                "Wins With All Checks Completed",
                "Losses With Complete Checks",
                "Wins With A Failed Process Check"
            ],
            "c": 3,
            "e": "Both A Win And A Failed Check Are Required. Filtering On Just One Misses The Target.",
            "d": 2
        },
        {
            "q": "What Is The Honest Entry For The Result?",
            "s": "The Outcome Field Is Empty After A Replay Stops At The Turn.",
            "o": [
                "Outcome Unknown",
                "A Recorded Win",
                "A Recorded Loss",
                "A Split Pot"
            ],
            "c": 0,
            "e": "Missing Outcome Data Do Not Identify A Winner. Leave The Result Unknown.",
            "d": 2
        },
        {
            "q": "Which Amount Belongs In The Reconstruction?",
            "s": "Your Original Notes Correctly List A Bet Of 30. After Losing You Remember It As 50. The Official Log Confirms 30.",
            "o": [
                "40 Chips",
                "30 Chips",
                "50 Chips",
                "80 Chips"
            ],
            "c": 1,
            "e": "The Contemporaneous Note Agrees With The Log. Later Recollection Conflicts With Both.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-008: CONFIDENCE BUILDER — Trust your reads
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-008': [
        {
            "q": "How Should You Label That Evidence?",
            "s": "A Rival Folded The First Time You Saw A River Raise Against Them.",
            "o": [
                "One Observed Fold",
                "A Verified Leak",
                "A Reliable Forecast",
                "A Settled Tendency"
            ],
            "c": 0,
            "e": "One Opportunity Yields One Result. Record It Without Assigning A Stable Pattern.",
            "d": 1
        },
        {
            "q": "What Is The Updated Fold Rate?",
            "s": "You Logged Six Folds In Ten Opportunities, Then Saw Two More Calls.",
            "o": [
                "Seventy Percent",
                "Forty Percent",
                "Sixty Percent",
                "Fifty Percent"
            ],
            "c": 3,
            "e": "The Fold Count Stays Six. Six Divided By Twelve Is Half.",
            "d": 2
        },
        {
            "q": "How Many Qualifying Examples Are Missing?",
            "s": "A Study Rule Requires Five Comparable Spots. You Have Four From This Format And Six From Another.",
            "o": [
                "Two Examples",
                "Six Examples",
                "One Example",
                "Four Examples"
            ],
            "c": 2,
            "e": "Only Four Match The Format. One More Would Reach The Study Threshold.",
            "d": 1
        },
        {
            "q": "How Many Bets Can You Link To Known Holdings?",
            "s": "An Opponent Bet Small Three Times But Showed Cards Once.",
            "o": [
                "Three Bets",
                "One Bet",
                "Two Bets",
                "Zero Bets"
            ],
            "c": 1,
            "e": "Only One Hand Was Shown. Bet Sizes Alone Do Not Identify The Other Cards.",
            "d": 2
        },
        {
            "q": "Which Filter Targets The Claim?",
            "s": "You Suspect Frequent Folds Against Opening Raises From The Button. The Database Mixes All Opening Positions.",
            "o": [
                "Hands Won At Showdown",
                "Raises From The Button",
                "Pots Above Average Size",
                "Raises From Any Seat"
            ],
            "c": 1,
            "e": "The Claim Specifies The Opener's Position. Match That Condition In The Sample.",
            "d": 2
        },
        {
            "q": "How Should The Sample Be Corrected?",
            "s": "One Record Says The Rival Called While A Verified Hand History Shows A Fold.",
            "o": [
                "Assign Half To Each Action",
                "Keep The More Recent Note",
                "Replace The Call With A Fold",
                "Count Both Observations"
            ],
            "c": 2,
            "e": "The Records Describe One Decision. Use The Verified Action Once.",
            "d": 2
        },
        {
            "q": "Which Set Avoids Testing On The Same Examples?",
            "s": "You Want A Separate Test Of A Read Developed From Twenty Hands.",
            "o": [
                "The Best Five Original Hands",
                "The Original Hands Twice",
                "A Fresh Matched Sample",
                "All Twenty In Reverse Order"
            ],
            "c": 2,
            "e": "Reordering Or Repeating The Original Data Adds No New Examples. Test On Unseen Spots.",
            "d": 2
        },
        {
            "q": "What Response Should Enter Your Notes?",
            "s": "You Saw A Large Bet But Missed The Response.",
            "o": [
                "Unknown Response",
                "Likely Call",
                "Assumed Fold",
                "Confirmed Raise"
            ],
            "c": 0,
            "e": "The Bet Is Known And The Reaction Is Missing. Keep Them Distinct.",
            "d": 2
        },
        {
            "q": "How Many Meet The Filter?",
            "s": "A Confidence Exercise Counts Only Heads-Up Flops. You Have Three Heads-Up And Five Multiway Flops.",
            "o": [
                "Two Flops",
                "Three Flops",
                "Five Flops",
                "Eight Flops"
            ],
            "c": 1,
            "e": "Only The Three Heads-Up Boards Qualify. Multiway Hands Have Different Conditions.",
            "d": 1
        },
        {
            "q": "How Many Independent Examples Does That Supply?",
            "s": "You Recorded The Same Hand From A Stream And Its Replay.",
            "o": [
                "One Example",
                "Zero Examples",
                "Three Examples",
                "Two Examples"
            ],
            "c": 0,
            "e": "A Replay Repeats One Event. Deduplicate By Hand ID.",
            "d": 2
        },
        {
            "q": "How Does That Affect The Claim?",
            "s": "You Propose That A Player Checks Every Turn. A Verified Turn Bet Appears.",
            "o": [
                "It Disproves The Absolute Claim",
                "It Confirms Every Turn Is Checked",
                "It Proves Frequent Bluffing",
                "It Establishes A New Long-Run Rate"
            ],
            "c": 0,
            "e": "One Counterexample Is Enough To Refute Every Turn. It Does Not Estimate A Stable Rate.",
            "d": 1
        },
        {
            "q": "What Do You Need For A Fold Rate?",
            "s": "A Rival Folded Seven Times But Your Notes Omit The Number Of Chances.",
            "o": [
                "Total Chips At Risk",
                "Number Of Winning Pots",
                "Length Of The Session",
                "Total Opportunities To Fold"
            ],
            "c": 3,
            "e": "A Rate Needs A Denominator. Seven Folds Alone Do Not Give One.",
            "d": 2
        },
        {
            "q": "Which Has More Observations Behind The Same Rate?",
            "s": "One Sample Shows Nine Folds In Ten And Another Shows Ninety In One Hundred.",
            "o": [
                "Neither Has A Measurable Rate",
                "The Hundred-Opportunity Sample",
                "The Ten-Opportunity Sample",
                "Both Have Equal Sample Size"
            ],
            "c": 1,
            "e": "Both Rates Are Ninety Percent. The Second Uses Ten Times As Many Observations.",
            "d": 2
        },
        {
            "q": "Which Variable Changes By Design?",
            "s": "You Compare Defense Against A Small Raise With Defense Against A Large Raise.",
            "o": [
                "The Player's Identity",
                "The Final Payout",
                "The Deal Number",
                "The Raise Size"
            ],
            "c": 3,
            "e": "The Comparison Explicitly Varies The Price. Keep Other Conditions Comparable Where Possible.",
            "d": 1
        },
        {
            "q": "What Would Establish The Actual Cards?",
            "s": "A Hand Was Tagged As A Bluff Solely Because The Bettor Spoke.",
            "o": [
                "A Long Pause Afterward",
                "A Second Spoken Comment",
                "A Verified Card Reveal",
                "A Larger Bet Next Time"
            ],
            "c": 2,
            "e": "A Reveal Identifies The Cards. Speech Alone Does Not Confirm A Bluff.",
            "d": 2
        },
        {
            "q": "What Is The Combined Accuracy?",
            "s": "You Counted Three Correct Predictions In Five And Two Correct In Five More.",
            "o": [
                "Five Of Five",
                "Five Of Ten",
                "Seven Of Ten",
                "Three Of Ten"
            ],
            "c": 1,
            "e": "Add Correct Predictions Across Both Batches. Five Of Ten Were Right.",
            "d": 1
        },
        {
            "q": "Which Mismatch Prevents A Player-Specific Conclusion?",
            "s": "You Compare One Player's Live Tells With A Different Player's Online Timing.",
            "o": [
                "The Subjects Are Different",
                "Both Settings Show Actions",
                "The Hands Have Timestamps",
                "Both Samples Contain Wagers"
            ],
            "c": 0,
            "e": "The Observations Describe Different People. A Personal Baseline Needs The Same Subject.",
            "d": 2
        },
        {
            "q": "How Many Of Twelve Support The Read?",
            "s": "The First Six Examples Support Your Read And The Next Six Contradict It.",
            "o": [
                "Three Examples",
                "Six Examples",
                "Twelve Examples",
                "Zero Examples"
            ],
            "c": 1,
            "e": "Retain Both Groups. Half The Observations Support The Proposal.",
            "d": 2
        },
        {
            "q": "Which Requirement Remains Unmet?",
            "s": "Your Study Policy Marks A Read Provisional Until Two Sessions Contain Matching Observations. All Five Observations Came From One Session.",
            "o": [
                "Evidence From Another Session",
                "A Written Hypothesis",
                "A Fifth Observation Today",
                "A Matching Example Today"
            ],
            "c": 0,
            "e": "More Examples From One Session Do Not Satisfy A Two-Session Rule. The Rule Is A Study Convention.",
            "d": 2
        },
        {
            "q": "How Should That Report Be Classified?",
            "s": "Your Friend Says A Rival Overfolds But Gives No Examples.",
            "o": [
                "An Observed Frequency",
                "A Counted Hand History",
                "An Unverified Report",
                "A Confirmed Personal Read"
            ],
            "c": 2,
            "e": "The Statement Is Secondhand. No Observations Were Supplied To Verify It.",
            "d": 2
        },
        {
            "q": "Which Comparison Tests Whether Behavior Changed With Depth?",
            "s": "An Opponent Changes From Short Stacks To Deep Stacks Midway Through The Log.",
            "o": [
                "A Single Rate Across All Hands",
                "The Final Number Of Chips",
                "Only The Largest Pot",
                "Separate Rates By Stack Depth"
            ],
            "c": 3,
            "e": "Grouping By Depth Makes The Two Conditions Visible. A Pooled Rate Can Conceal Differences.",
            "d": 2
        },
        {
            "q": "Which Forecast Has An Observable Outcome?",
            "s": "You Want A Prediction That Can Be Scored From A Public Hand History.",
            "o": [
                "They Regret The Flop",
                "They Fear The Next Card",
                "They Will Check This Turn",
                "They Feel Nervous Now"
            ],
            "c": 2,
            "e": "A Check Appears In The Action Record. Private Feelings Do Not.",
            "d": 2
        },
        {
            "q": "What Weakness Affects The Record?",
            "s": "You Call A Read Strong Because You Recall Several Successes And Kept No Misses.",
            "o": [
                "Selective Retention Of Hits",
                "A Verified Complete Sample",
                "A Known Error Percentage",
                "A Controlled Comparison"
            ],
            "c": 0,
            "e": "Missing Failures Can Inflate Apparent Success. Log Predictions Before Results.",
            "d": 2
        },
        {
            "q": "Which Part Falls Short?",
            "s": "A Drill Requires At Least Eight Comparable Decisions And At Least Six Matches. Your Log Has Ten Decisions And Five Matches.",
            "o": [
                "The Match Count",
                "Neither Threshold",
                "Both Thresholds",
                "The Decision Count"
            ],
            "c": 0,
            "e": "Ten Exceeds Eight. Five Is Below The Required Six Matches.",
            "d": 2
        },
        {
            "q": "Which Records Belong In The Denominator?",
            "s": "The Action Log Records Checks, Bets And Folds. You Want To Estimate Checks When Checking Was Legal.",
            "o": [
                "All Deals Including Skipped Hands",
                "Only Bets Faced On The River",
                "Decisions With A Check Available",
                "Only Decisions Ending In Checks"
            ],
            "c": 2,
            "e": "Checking Must Be An Available Choice. Facing A Bet Removes That Option.",
            "d": 1
        },
        {
            "q": "How Should This Prediction Be Scored?",
            "s": "A Read Predicts A Fold. The Rival Raises And Wins The Pot.",
            "o": [
                "A Hit Because Action Ended",
                "Unscored Because They Won",
                "A Hit Because They Won",
                "A Miss Because They Raised"
            ],
            "c": 3,
            "e": "The Predicted Action Was A Fold. A Raise Contradicts It Regardless Of The Outcome.",
            "d": 2
        },
        {
            "q": "Which Sample Matches The Question?",
            "s": "Three Observations Come From One Tournament And Three From Cash Games. Your Question Concerns Tournaments Alone.",
            "o": [
                "The Three Largest Bets",
                "Three Tournament Decisions",
                "All Six Decisions",
                "Three Cash Decisions"
            ],
            "c": 1,
            "e": "The Format Filter Selects The Tournament Hands. The Other Three Belong Elsewhere.",
            "d": 2
        },
        {
            "q": "What Is The Increase In Percentage Points?",
            "s": "A Player's Call Rate Rises From Two In Ten To Four In Ten.",
            "o": [
                "One Hundred Points",
                "Two Points",
                "Forty Points",
                "Twenty Points"
            ],
            "c": 3,
            "e": "The Two Rates Are Twenty And Forty Percent. Subtract Them To Find The Point Change.",
            "d": 2
        },
        {
            "q": "Why Exclude It From A Prospective Accuracy Test?",
            "s": "You Recorded A Prediction After Seeing The Result.",
            "o": [
                "The Prediction Was Too Short",
                "The Outcome Was Already Known",
                "The Action Was Public",
                "The Pot Was Too Small"
            ],
            "c": 1,
            "e": "A Prospective Test Requires Advance Predictions. Mark This As Retrospective.",
            "d": 2
        },
        {
            "q": "Which Choice Follows Your Rule?",
            "s": "Your Log Has Mixed Evidence And Your Rule Permits An Adjustment Only After A Specified Threshold Is Met. It Is Unmet.",
            "o": [
                "Discard All Opposing Examples",
                "Treat The Read As Established",
                "Lower The Threshold Afterward",
                "Keep The Read Provisional"
            ],
            "c": 3,
            "e": "The Defined Condition Has Not Occurred. Preserve The Evidence For Further Review.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-009: FEAR ERASER — Bold decision making
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-009': [
        {
            "q": "Which Concern Drove The Choice?",
            "s": "You Write That You Folded Solely Because You Feared Being Laughed At.",
            "o": [
                "Stack Depth",
                "Position",
                "Embarrassment",
                "Bet Sizing"
            ],
            "c": 2,
            "e": "Your Note Names Ridicule As The Reason. It Gives No Strategic Evaluation.",
            "d": 2
        },
        {
            "q": "What Kind Of Boundary Is Present?",
            "s": "A Bet Exceeds Your Personal Spending Limit.",
            "o": [
                "A Test Of Bravery",
                "A Reliable Bluff Tell",
                "A Prediction Of Loss",
                "A Stated Financial Limit"
            ],
            "c": 3,
            "e": "The Decision Involves A Defined Limit. Respecting It Does Not Require Proving Courage.",
            "d": 2
        },
        {
            "q": "What Evidence Supports The Planned Stop?",
            "s": "A Player Calls Your Caution Fear. You Had Already Scheduled A Stop At This Time.",
            "o": [
                "Your Earlier Written Schedule",
                "Your Last Showdown Cards",
                "The Size Of The Last Pot",
                "The Player's Description"
            ],
            "c": 0,
            "e": "The Schedule Existed Before The Comment. Another Player's Label Does Not Override It.",
            "d": 1
        },
        {
            "q": "Which Statement Stays Within The Evidence?",
            "s": "Your Heart Races Before A Decision But You Have Not Identified A Cause.",
            "o": [
                "My Heart Is Racing",
                "I Am Certain To Lose",
                "My Opponent Is Bluffing",
                "I Must Be Afraid"
            ],
            "c": 0,
            "e": "The Sensation Is Observed. Its Cause Remains Uncertain.",
            "d": 1
        },
        {
            "q": "Which Option Meets That Constraint?",
            "s": "You Want To Practice A Decision That Makes You Anxious Without Financial Exposure.",
            "o": [
                "Use A Free Replay",
                "Play For Smaller Stakes",
                "Enter A Paid Event",
                "Borrow A Buy-In"
            ],
            "c": 0,
            "e": "A Free Replay Allows Practice Without Wagering. A Smaller Wager Is Still Exposure.",
            "d": 2
        },
        {
            "q": "Which Part Is A Prediction?",
            "s": "You Assume That One Expensive Mistake Means The Next Hand Will Also Go Badly.",
            "o": [
                "A Previous Decision Occurred",
                "The Earlier Mistake Happened",
                "The Next Hand Will Go Badly",
                "An Earlier Hand Was Costly"
            ],
            "c": 2,
            "e": "The Next Hand Is Unresolved. An Earlier Error Does Not Determine It.",
            "d": 2
        },
        {
            "q": "Which Missing Fact Is Needed For A Price Calculation?",
            "s": "You Face A Large River Wager. Your Note Mentions Fear But Omits The Call Amount.",
            "o": [
                "A Spectator's Opinion",
                "The Amount To Call",
                "Your Confidence Rating",
                "The Last Pot You Lost"
            ],
            "c": 1,
            "e": "Price Depends On What You Must Pay. A Feeling Cannot Supply That Number.",
            "d": 2
        },
        {
            "q": "Which Action Preserves That Boundary?",
            "s": "You Stop When Rent Money Would Be Needed To Continue.",
            "o": [
                "Replace The Reserve After A Win",
                "Use Part Of The Reserve Briefly",
                "Leave The Money Reserved For Rent",
                "Borrow Against The Rent Budget"
            ],
            "c": 2,
            "e": "The Money Is Already Committed. Ending Play Protects That Commitment.",
            "d": 1
        },
        {
            "q": "Which Note Directly Links Worry To A Change?",
            "s": "Your Coach Asks Whether Worry Changed Your Plan.",
            "o": [
                "I Skipped My Check Because I Feared Criticism",
                "I Followed The Plan And Lost The Hand",
                "The Opponent Made A Large Bet On The River",
                "I Felt Uneasy And Followed Every Planned Step"
            ],
            "c": 0,
            "e": "The Skipped Step And Stated Reason Are Both Present. Feeling Uneasy Alone Does Not Show A Change.",
            "d": 2
        },
        {
            "q": "Which Private Task Addresses The Avoided Review?",
            "s": "You Avoided Reviewing A Losing Hand Because You Dread Seeing An Error.",
            "o": [
                "Replay One Decision Offline",
                "Read A Different Success Story",
                "Review A Winning Hand Instead",
                "Delete The Marked Hand"
            ],
            "c": 0,
            "e": "One Private Replay Revisits The Decision. It Does Not Require Returning To Live Play.",
            "d": 1
        },
        {
            "q": "Which Description Is Accurate?",
            "s": "A Drill Distinguishes A Possible Loss From A Certain Loss. Both Winning And Losing Outcomes Have Positive Probability.",
            "o": [
                "A Win Is Certain",
                "Only A Tie Can Occur",
                "A Loss Is Certain",
                "A Loss Is Possible"
            ],
            "c": 3,
            "e": "Both Outcomes Remain Possible. Neither Is Established In Advance.",
            "d": 2
        },
        {
            "q": "How Many New Chips Would A Call Commit?",
            "s": "The Pot Shows 80 After A Bet. You Fear That Calling Risks All 80, But The Full Call Costs 20.",
            "o": [
                "100 Chips",
                "80 Chips",
                "20 Chips",
                "60 Chips"
            ],
            "c": 2,
            "e": "The Price Is The Incremental Commitment. The Existing Pot Is Already In The Middle.",
            "d": 2
        },
        {
            "q": "What Evidence Would Actually Help Assess The Decision?",
            "s": "A Teammate Says A Bold Decision Proves Good Strategy.",
            "o": [
                "The Strength Of The Applause",
                "The Player's Willingness To Risk",
                "The Confidence In Their Voice",
                "The Situation And Alternatives"
            ],
            "c": 3,
            "e": "Strategy Depends On The Spot And Available Actions. Boldness Alone Is Not An Evaluation.",
            "d": 1
        },
        {
            "q": "What Response Honors The Plan?",
            "s": "Your Plan Requires Stepping Away When You Can No Longer Read The Action Accurately. You Misread It Repeatedly.",
            "o": [
                "Stop And Step Away",
                "Increase The Stakes To Focus",
                "Play Faster To Avoid Worry",
                "Continue To Prove Composure"
            ],
            "c": 0,
            "e": "The Stated Accuracy Condition Has Failed. Stepping Away Follows Your Rule.",
            "d": 2
        },
        {
            "q": "What Changed In Your Wording?",
            "s": "You Wrote That An Opponent Might Have A Flush. Later You Describe It As A Known Flush Without Seeing The Cards.",
            "o": [
                "A Possibility Became A Certainty",
                "The Board Acquired Another Suit",
                "A Bet Became A Confirmed Call",
                "A Revealed Hand Became Hidden"
            ],
            "c": 0,
            "e": "No New Cards Were Revealed. The Certainty Is Unsupported.",
            "d": 2
        },
        {
            "q": "Which Pair Fills Both Fields?",
            "s": "Your Study Sheet Asks For A Feared Outcome And A Known Fact.",
            "o": [
                "They May Bluff, They May Fold",
                "The Turn Is Dealt, The Pot Is 70",
                "I Might Lose, I Might Regret It",
                "I Might Lose, The Bet Is 30"
            ],
            "c": 3,
            "e": "The Loss Is A Feared Possibility. The Bet Amount Is A Stated Fact.",
            "d": 1
        },
        {
            "q": "What Would Reduce That Specific Uncertainty?",
            "s": "You Hesitate Because You Cannot Tell Whether A Wager Is A Raise Or A Call.",
            "o": [
                "Recall Earlier Losses",
                "Clarify The Recorded Action",
                "Make A Confidence Rating",
                "Predict The Next Card"
            ],
            "c": 1,
            "e": "The Uncertainty Concerns The Action Itself. Check The Log Or Ask The Dealer.",
            "d": 2
        },
        {
            "q": "Which Choice Fits?",
            "s": "An Online Opponent Sends Threats After A Hand. You Want To Report Them Without Further Contact.",
            "o": [
                "Use The Reporting Tool Without Replying",
                "Send A Warning In Private Chat",
                "Ask For An Explanation In Chat",
                "Continue The Argument In Public"
            ],
            "c": 0,
            "e": "A Report Can Document The Issue Without Engaging. You May Also Leave Or Block Contact.",
            "d": 2
        },
        {
            "q": "What Should Be Tracked Separately From The Feeling?",
            "s": "You Compare Two Free Practice Sets. In Each You Note Worry Before Acting, But Skip Checks In Only One.",
            "o": [
                "The Wording Used For Worry",
                "The Name Given To The Feeling",
                "Whether Checks Were Completed",
                "A Second Description Of Fear"
            ],
            "c": 2,
            "e": "The Feeling Appears In Both Sets. Completion Distinguishes Their Behavior.",
            "d": 2
        },
        {
            "q": "What Keeps Your Rule Intact?",
            "s": "A Friend Offers A Loan To Cover Losses So You Can Prove You Are Fearless. Your Rule Forbids Borrowed Funds.",
            "o": [
                "Borrow Only For One Hand",
                "Repay After A Future Win",
                "Accept A Smaller Advance",
                "Decline The Loan And Stop"
            ],
            "c": 3,
            "e": "Each Advance Creates Borrowing. Declining Avoids That Commitment.",
            "d": 2
        },
        {
            "q": "Which Choice Preserves The Stop Time?",
            "s": "You Fear Missing Out After Leaving A Game. Your Stop Time Has Passed.",
            "o": [
                "Reset The Session Clock",
                "Stay Out Of The Game",
                "Join A Second Table",
                "Return Until One Win"
            ],
            "c": 1,
            "e": "The Deadline Has Already Passed. Returning Would Extend Play.",
            "d": 2
        },
        {
            "q": "What Proportion Followed The Plan?",
            "s": "Your Fear Log Records Four Worried Decisions. Two Followed The Plan.",
            "o": [
                "All Four",
                "One Half",
                "Three Quarters",
                "One Quarter"
            ],
            "c": 1,
            "e": "Two Of Four Equals One Half. The Feeling Did Not Coincide With A Deviation Every Time.",
            "d": 2
        },
        {
            "q": "Which Observation Can You Defend?",
            "s": "You Worry That A Rival Knows Your Cards Because They Stared. No Cards Were Exposed.",
            "o": [
                "They Saw Both Suits",
                "They Knew Your Plan",
                "They Knew Your Cards",
                "They Looked Toward You"
            ],
            "c": 3,
            "e": "You Observed A Gaze. You Have No Direct Evidence Of What The Rival Knew.",
            "d": 2
        },
        {
            "q": "Which Setting Gives That Control?",
            "s": "Your Instructor Asks For A Small Practice Step You Can Stop At Any Point.",
            "o": [
                "A Live Table Under A Clock",
                "A Timed Event With A Fee",
                "A Pausable Solo Replay",
                "A Mandatory Full-Length Exam"
            ],
            "c": 2,
            "e": "A Solo Replay Can Be Paused Or Ended. The Other Formats Introduce External Demands.",
            "d": 2
        },
        {
            "q": "How Many Checks Should Receive Credit?",
            "s": "You Lost Confidence After A Difficult Decision. The History Shows You Followed Each Of Four Required Checks.",
            "o": [
                "Three Checks",
                "Zero Checks",
                "Two Checks",
                "Four Checks"
            ],
            "c": 3,
            "e": "The History Verifies All Four. A Confidence Rating Is A Separate Measure.",
            "d": 2
        },
        {
            "q": "How Can You Ask Without Speaking Publicly?",
            "s": "A Fear Of Public Mistakes Stops You From Asking A Question In Class. A Private Form Is Available.",
            "o": [
                "Post It To The Public Board",
                "Send The Question Privately",
                "Announce It At The Table",
                "Ask During The Group Call"
            ],
            "c": 1,
            "e": "The Private Form Meets The Stated Privacy Preference. Group Channels Do Not.",
            "d": 2
        },
        {
            "q": "Which Comparison Is Unavailable?",
            "s": "A Rival Bets Quickly. You Worry That Speed Means Strength, But Have No Prior Timing Records.",
            "o": [
                "Seat Position Versus The Button",
                "Speed Versus Their Usual Pace",
                "Board Cards Versus Your Hand",
                "Current Bet Versus Pot Size"
            ],
            "c": 1,
            "e": "No Personal Timing Baseline Was Collected. The Quick Bet Alone Cannot Supply It.",
            "d": 2
        },
        {
            "q": "What Would An Average Calculation Require?",
            "s": "You Catch Yourself Imagining The Worst Case As The Average Result.",
            "o": [
                "Only The Largest Possible Loss",
                "The Most Memorable Result",
                "Possible Outcomes And Their Weights",
                "Only The Best Possible Gain"
            ],
            "c": 2,
            "e": "An Expectation Combines Outcomes With Weights. A Single Extreme Need Not Represent The Average.",
            "d": 2
        },
        {
            "q": "What Explanation Is Documented?",
            "s": "Your Review Separates Deliberate Caution From Avoidance. A Note Says You Declined An Event Because Its Entry Exceeded A Written Cap.",
            "o": [
                "Lack Of Confidence",
                "Adherence To A Limit",
                "Fear Of The Field",
                "A Read On The Opponents"
            ],
            "c": 1,
            "e": "The Note Gives A Concrete Financial Boundary. Other Motives Are Speculative.",
            "d": 2
        },
        {
            "q": "Which Action Ends The Exercise Immediately?",
            "s": "A Practice Replay Makes You Uncomfortable And You Want To Stop Now.",
            "o": [
                "Increase The Speed",
                "Close The Replay",
                "Repeat The Decision",
                "Start A New Hand"
            ],
            "c": 1,
            "e": "Closing Ends The Exercise. You Do Not Have To Finish It To Stop.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-010: EGO KILLER — Humble learning
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-010': [
        {
            "q": "What Is Driving The Proposed Change?",
            "s": "A Rival Calls You Timid. You Plan To Raise Solely To Prove Them Wrong.",
            "o": [
                "Defending Your Reputation",
                "A Revised Pot Price",
                "A New Stack Count",
                "A Change In The Board"
            ],
            "c": 0,
            "e": "The Stated Goal Is Changing Their Opinion. No New Hand Information Is Supplied.",
            "d": 2
        },
        {
            "q": "Which Comparison Tests That Motive?",
            "s": "You Want To Know Whether Audience Approval Influenced Your Choice.",
            "o": [
                "Did My Bet Win The Pot",
                "Did I Have The Largest Stack",
                "Was The Dealer Watching",
                "Would I Choose This In Private"
            ],
            "c": 3,
            "e": "Removing The Audience Tests The Desire To Impress. The Outcome Cannot Identify That Motive.",
            "d": 2
        },
        {
            "q": "Which Response Repairs The Record?",
            "s": "A Teammate Finds A Counting Error In Your Hand Review. The Log Confirms It.",
            "o": [
                "Correct The Count And Revisit The Decision",
                "Keep The Estimate To Avoid Embarrassment",
                "Remove The Hand From The Sample",
                "Change The Outcome In Your Notes"
            ],
            "c": 0,
            "e": "A Verified Error Affects The Inputs. Correct It Before Defending A Conclusion.",
            "d": 2
        },
        {
            "q": "What Would Settle The Factual Dispute?",
            "s": "You Disagree With A Coach About The Size Of A Raise.",
            "o": [
                "Your Years Of Experience",
                "The Coach's Public Following",
                "The Verified Action History",
                "Your Best Session Result"
            ],
            "c": 2,
            "e": "The History Records The Wager. Reputation Is Not A Measurement.",
            "d": 2
        },
        {
            "q": "Which Detail Suggests A Personal Contest?",
            "s": "A Player Wins Three Pots Against You. You Want To Recover The Chips Specifically From That Person.",
            "o": [
                "Targeting One Person For Repayment",
                "Counting Three Previous Pots",
                "Reviewing Public Action",
                "Recording Their Bet Sizes"
            ],
            "c": 0,
            "e": "The Goal Singles Out A Person To Recover Losses. Observations Alone Do Not Require Retaliation.",
            "d": 2
        },
        {
            "q": "What Should You Ask A Partner To Find?",
            "s": "You Want A Review That Can Challenge Your Favorite Explanation.",
            "o": [
                "A Memorable Win With That Line",
                "Evidence Against Your Reasoning",
                "A Compliment About The Result",
                "A Reason To Ignore Objections"
            ],
            "c": 1,
            "e": "Counterevidence Tests Your View. Praise Alone Does Not Probe Its Limits.",
            "d": 2
        },
        {
            "q": "What Follows The Cap?",
            "s": "A Friend Proposes A Higher-Stakes Match To Settle Who Is Better. It Exceeds Your Cap.",
            "o": [
                "Decline The Match",
                "Raise The Limit For Them",
                "Borrow The Difference",
                "Accept For One Orbit"
            ],
            "c": 0,
            "e": "A Challenge Does Not Change The Boundary. Declining Avoids Exceeding It.",
            "d": 2
        },
        {
            "q": "What Might Be Missing From The Sample?",
            "s": "Your Log Excludes Every Hand In Which Someone Criticized You.",
            "o": [
                "Decisions Others Questioned",
                "Verified Tournament Payouts",
                "Additional Blind Levels",
                "A Record Of Every Success"
            ],
            "c": 0,
            "e": "The Selection Removes Criticized Decisions. That Can Hide Examples Worth Examining.",
            "d": 2
        },
        {
            "q": "What Did You Judge In Place Of The Reasoning?",
            "s": "You Tell A Beginner Their Reasoning Must Be Wrong Because They Are New.",
            "o": [
                "The Effective Stack",
                "The Speaker's Experience",
                "The Number Of Callers",
                "The Board Texture"
            ],
            "c": 1,
            "e": "Experience Describes The Speaker. Evaluate The Argument Using The Hand Itself.",
            "d": 2
        },
        {
            "q": "What Would Make The Bluff Count Complete?",
            "s": "You Keep A Public Record Of Winning Bluffs And Omit The Failed Attempts.",
            "o": [
                "Remove The Smallest Win",
                "Count Only Shown Successes",
                "Add The Largest Win Twice",
                "Restore The Failed Attempts"
            ],
            "c": 3,
            "e": "Both Successful And Failed Attempts Belong In The Count. Visibility Is A Separate Issue.",
            "d": 2
        },
        {
            "q": "Which Concern Is Explicit?",
            "s": "You Say That Admitting A Mistake Would Make You Look Weak.",
            "o": [
                "Whether The Board Paired",
                "How The Pot Was Counted",
                "How Others Perceive You",
                "Whether A Raise Was Legal"
            ],
            "c": 2,
            "e": "The Statement Concerns Appearances. It Does Not Resolve Any Hand Detail.",
            "d": 1
        },
        {
            "q": "Which Comment Fits That Standard?",
            "s": "A Review Group Wants Criticism Directed At The Decision.",
            "o": [
                "You Are Trying To Show Off",
                "The Call Used The Old Bet Size",
                "You Lack The Right Mindset",
                "You Are A Careless Player"
            ],
            "c": 1,
            "e": "The Bet-Size Claim Can Be Checked Against The Record. The Other Remarks Judge The Person.",
            "d": 2
        },
        {
            "q": "Which Input Did You Abandon?",
            "s": "A Rival Shows A Bluff After You Fold. You Decide To Call Their Next Bet Regardless Of The Spot.",
            "o": [
                "The Identity Of The Rival",
                "The Next Hand's Context",
                "The Memory Of The Fold",
                "The Earlier Bluff Reveal"
            ],
            "c": 1,
            "e": "A Decision Made In Advance Ignores The Next Price And Board. One Bluff Cannot Supply Those Inputs.",
            "d": 2
        },
        {
            "q": "Which Action Preserves Your Original Decision?",
            "s": "You Plan To Stop At Six. A Challenger Says Leaving Means Defeat.",
            "o": [
                "Play The Challenger",
                "Leave At Six",
                "Wait For Their Exit",
                "Stay Until Ahead"
            ],
            "c": 1,
            "e": "The Agreed Time Is Six. A Challenge Adds No Exception.",
            "d": 2
        },
        {
            "q": "Which Standard Would Treat Both Outcomes Consistently?",
            "s": "Your Note Credits Every Win To Skill And Every Loss To Luck Without Reviewing Any Hand.",
            "o": [
                "Assign Wins A Higher Starting Grade",
                "Apply One Rubric To Wins And Losses",
                "Review Losses Only After A Streak",
                "Exclude Wins From Decision Review"
            ],
            "c": 1,
            "e": "A Common Rubric Tests The Same Criteria. The Initial Labels Assumed The Cause.",
            "d": 1
        },
        {
            "q": "What Would Let You Evaluate The Idea On Its Merits?",
            "s": "You Rejected A Suggestion Before Hearing The Supporting Hand History.",
            "o": [
                "Compare Bankroll Sizes",
                "Count Recent Trophies",
                "Ask Who Has More Followers",
                "Examine The Cited Hand"
            ],
            "c": 3,
            "e": "The Hand Can Test The Suggestion. Status Does Not Establish Its Accuracy.",
            "d": 2
        },
        {
            "q": "What Total Follows The Ledger?",
            "s": "A Practice Partner And You Independently Count A Pot As 70 And 80. The Ledger Shows 30 Plus 20 Plus 20.",
            "o": [
                "90 Chips",
                "75 Chips",
                "70 Chips",
                "80 Chips"
            ],
            "c": 2,
            "e": "The Three Entries Add To 70. Agreement Or Seniority Cannot Change The Sum.",
            "d": 2
        },
        {
            "q": "Which Evidence Would Broaden The Review?",
            "s": "You Notice That You Defend A Failed Plan By Citing One Spectacular Success.",
            "o": [
                "A Second Copy Of The Win",
                "Only Attempts With Applause",
                "A Longer Clip Of The Win",
                "Every Comparable Attempt"
            ],
            "c": 3,
            "e": "Comparable Failures And Successes Both Matter. A Single Highlight Is Selective.",
            "d": 2
        },
        {
            "q": "What Should You Conceal To Test That Concern?",
            "s": "You Worry Your Screen Name Influences Reviewers. You Can Share A Redacted Replay.",
            "o": [
                "The Current Street",
                "The Displayed Bet Size",
                "The Effective Stacks",
                "Your Player Identity"
            ],
            "c": 3,
            "e": "Conceal Identity While Retaining The Decision Facts. That Limits Reputation Cues.",
            "d": 2
        },
        {
            "q": "Which Control Targets The Distraction?",
            "s": "An Opponent Criticizes You In Chat. You Want To Stop Reading Messages While Keeping The Action Visible.",
            "o": [
                "Hide The Current Board",
                "Turn Off Action History",
                "Mute Or Hide Chat",
                "Cover The Wager Buttons"
            ],
            "c": 2,
            "e": "Chat Is The Source Of The Comments. Keep The Hand Information Available.",
            "d": 1
        },
        {
            "q": "What Rate Should You Report?",
            "s": "You Brag About A Ninety Percent Prediction Rate. You Later Find Nine Hits And Six Misses.",
            "o": [
                "Ninety Percent",
                "Forty Percent",
                "Fifteen Percent",
                "Sixty Percent"
            ],
            "c": 3,
            "e": "Nine Hits In Fifteen Predictions Gives Sixty Percent. Include The Misses.",
            "d": 1
        },
        {
            "q": "Which Entry Demonstrates A Revision?",
            "s": "A Partner Asks For A Concrete Instance Of Changing Your Mind.",
            "o": [
                "I Explained Why I Deserve Credit",
                "I Corrected My Estimate After The Recount",
                "I Asked Who Had Won More Lately",
                "I Repeated My Original Conclusion"
            ],
            "c": 1,
            "e": "The Recount Produced An Actual Update. Defending An Opinion Does Not Show A Revision.",
            "d": 2
        },
        {
            "q": "Which Material Should You Send First?",
            "s": "You Want Your Coach To Inspect Your Reasoning Before Learning Your Result.",
            "o": [
                "The Decision Point With Your Reasoning",
                "The Showdown With The Result",
                "The Payout Photo And Celebration",
                "The Final Balance And Winner"
            ],
            "c": 0,
            "e": "The Decision Point Shows The Available Information. Later Evidence Would Reveal The Outcome.",
            "d": 2
        },
        {
            "q": "What Behavior Earns The Point?",
            "s": "Your Practice Rule Treats Revising A Mistaken Count As A Success. A Public Correction Feels Uncomfortable.",
            "o": [
                "Keeping The Original Estimate",
                "Repeating Your Credentials",
                "Updating The Incorrect Total",
                "Changing The Subject"
            ],
            "c": 2,
            "e": "The Task Rewards Correction. Discomfort Does Not Alter The Criterion.",
            "d": 2
        },
        {
            "q": "What Changed When They Left?",
            "s": "A Rival Leaves Before You Can Win A Rematch. Your Only Reason For Staying Was The Rivalry.",
            "o": [
                "Your Past Losses Were Recovered",
                "The Stated Reason To Stay Ended",
                "A Profitable Seat Became Certain",
                "Your Next Hand Improved"
            ],
            "c": 1,
            "e": "The Intended Opponent Is Gone. Their Exit Says Nothing About The Next Hand.",
            "d": 1
        },
        {
            "q": "Which Fact Is Relevant To Checking The Calculation?",
            "s": "You Dismiss A Correct Calculation Because The Person Presenting It Lost The Pot.",
            "o": [
                "The Audience's Reaction",
                "The Winner's Reputation",
                "The Numbers And Arithmetic",
                "The Presenter's Result"
            ],
            "c": 2,
            "e": "Recompute From The Inputs. A Lost Pot Cannot Invalidate Arithmetic.",
            "d": 2
        },
        {
            "q": "What Timestamps Should You Add?",
            "s": "You Want To Measure How Often Comments Precede A Plan Deviation. Your Notes Contain Only The Times Of The Deviations.",
            "o": [
                "When The Venue Closed",
                "When The Dealer Arrived",
                "When The Comments Occurred",
                "When Each Pot Was Paid"
            ],
            "c": 2,
            "e": "Testing Order Requires Both Event Times. Add The Comment Times To The Deviation Log.",
            "d": 2
        },
        {
            "q": "What Proportion Changed For That Reason?",
            "s": "Three Of Twelve Practice Decisions Were Changed Solely To Impress Observers.",
            "o": [
                "One Half",
                "One Third",
                "Three Quarters",
                "One Quarter"
            ],
            "c": 3,
            "e": "Three Out Of Twelve Reduces To One Quarter. The Count Refers To The Stated Motive.",
            "d": 2
        },
        {
            "q": "Which Choice Matches That Goal When Showing Is Optional?",
            "s": "You Write That You Must Show A Bluff To Earn Respect. Your Goal Is To Keep Hidden Cards Private.",
            "o": [
                "Reveal The Bluff In Chat",
                "Display One Hole Card",
                "Keep The Cards Concealed",
                "Show Both Cards"
            ],
            "c": 2,
            "e": "Optional Disclosure Would Expose Information. Keeping Both Cards Private Preserves The Goal.",
            "d": 1
        },
        {
            "q": "Which Question Can The Hand Log Resolve?",
            "s": "After A Disagreement You Want One Testable Study Question.",
            "o": [
                "Who Raised First On The Flop",
                "Who Wanted More Respect",
                "Who Deserved To Win",
                "Who Felt Intimidated"
            ],
            "c": 0,
            "e": "The Action Order Is Recorded. Motives And Judgments Are Not.",
            "d": 2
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
            "q": "What Does The Timestamp Establish?",
            "s": "A Call Took One Second. The Replay Shows The Click But No Reasoning.",
            "o": [
                "A Fast Response",
                "A Trained Instinct",
                "A Profitable Decision",
                "An Emotional Impulse"
            ],
            "c": 0,
            "e": "The Timestamp Measures Speed. It Cannot Identify The Reasoning.",
            "d": 1
        },
        {
            "q": "Which Condition Fails?",
            "s": "Your Study Rule Applies To Heads-Up River Bets Of Half The Pot. The New Hand Has Three Players.",
            "o": [
                "The River Card Rank",
                "The Button Color",
                "The Player Count",
                "The Bet Direction"
            ],
            "c": 2,
            "e": "The Rule Assumes Two Players. Three Remain In The Current Hand.",
            "d": 2
        },
        {
            "q": "What Supports A Practiced Response?",
            "s": "You Instantly Recognize A Drill And Can Name Its Exact Price And Positions.",
            "o": [
                "Seeing A Familiar Avatar",
                "Matching The Relevant Inputs",
                "Clicking Before The Clock Starts",
                "Recalling A Recent Win"
            ],
            "c": 1,
            "e": "The Named Inputs Can Be Checked Against The Drill. Speed Alone Is Inconclusive.",
            "d": 2
        },
        {
            "q": "Which Detail Identifies An Impulsive Shortcut?",
            "s": "You Admit You Called Before Reading The Bet Because You Were Angry.",
            "o": [
                "The Opponent Acted First",
                "The Hand Reached The River",
                "The Clock Was Visible",
                "Anger Displaced The Price Check"
            ],
            "c": 3,
            "e": "The Stated Emotion Interrupted The Decision Process. The Other Facts Are Ordinary Context.",
            "d": 2
        },
        {
            "q": "What Should You Revisit?",
            "s": "A Turn Plan Assumes A Blank River. The River Pairs The Board.",
            "o": [
                "The Time Of The Last Break",
                "The Blank-Card Assumption",
                "The First Seat You Occupied",
                "Your Previous Session Score"
            ],
            "c": 1,
            "e": "The New Card Changes The Board. Confirm Whether The Old Plan Still Applies.",
            "d": 2
        },
        {
            "q": "What Is The Updated Price If You Have Put Nothing In This Round?",
            "s": "You Preselected A Call For Ten. The Amount Rises To Thirty Before Your Turn.",
            "o": [
                "Forty Chips",
                "Ten Chips",
                "Twenty Chips",
                "Thirty Chips"
            ],
            "c": 3,
            "e": "The Current Amount Is Thirty. The Earlier Selection Did Not Commit Chips.",
            "d": 2
        },
        {
            "q": "Which Example Challenges That Claim In A Scored Drill?",
            "s": "A Friend Calls Any Rapid Decision A Mistake.",
            "o": [
                "A Fast Answer Marked Wrong",
                "A Slow Answer Marked Wrong",
                "A Fast Answer Verified Correct",
                "A Slow Answer Verified Correct"
            ],
            "c": 2,
            "e": "One Correct Fast Response Is A Counterexample. It Does Not Validate Every Rapid Choice.",
            "d": 2
        },
        {
            "q": "What Has Changed From Rehearsal?",
            "s": "You Rehearsed An Unopened Button Spot. An Early Player Raises In The New Hand.",
            "o": [
                "The Number Of Buttons",
                "The Blind Names",
                "The Preceding Action",
                "The Deck Size"
            ],
            "c": 2,
            "e": "A Prior Raise Removes The Unopened Condition. Recognizing Your Seat Is Insufficient.",
            "d": 2
        },
        {
            "q": "Which Part Of The Requirement Failed?",
            "s": "The Drill Requires Naming A Reason Before Clicking. You Explain Only After The Result.",
            "o": [
                "Accuracy Of The Result",
                "Length Of The Hand",
                "Timing Of The Explanation",
                "Size Of The Payout"
            ],
            "c": 2,
            "e": "The Reason Came After The Decision. The Drill Tests Reasoning In Advance.",
            "d": 2
        },
        {
            "q": "What Must Be Restored For A Board-Based Read?",
            "s": "You Have A Strong Urge To Click While The Board Is Obscured.",
            "o": [
                "The Session Leaderboard",
                "The Previous Chat Messages",
                "The Current Community Cards",
                "The Last Winning Amount"
            ],
            "c": 2,
            "e": "A Board-Based Decision Depends On The Actual Board. Reveal The Missing Information.",
            "d": 2
        },
        {
            "q": "Which Street Is It In Hold'em?",
            "s": "Your Checklist Says To Confirm The Street Before Applying A Memorized Line. The Screen Shows Four Community Cards.",
            "o": [
                "The Flop",
                "The Turn",
                "The River",
                "Preflop"
            ],
            "c": 1,
            "e": "The Fourth Community Card Is The Turn. A River Line Assumes Five.",
            "d": 2
        },
        {
            "q": "How Many Fast Responses Skipped That Step?",
            "s": "In Six Fast Exercises You Checked The Price Four Times.",
            "o": [
                "Three Responses",
                "Two Responses",
                "Six Responses",
                "Four Responses"
            ],
            "c": 1,
            "e": "Four Checks Leave Two Omissions. Score The Individual Behavior.",
            "d": 2
        },
        {
            "q": "What Remains Unverified?",
            "s": "A Quick Answer Follows The Study Guide But The Guide Covers Different Stack Depths.",
            "o": [
                "The Answer's Speed",
                "The Guide's Applicability",
                "The Guide's Existence",
                "The Text Of The Answer"
            ],
            "c": 1,
            "e": "The Depth Mismatch Matters. Matching An Answer Does Not Establish That The Reference Applies.",
            "d": 2
        },
        {
            "q": "Which Information Would Test The Read?",
            "s": "Your Note Says The Rival Bet Quickly So A Bluff Is Certain.",
            "o": [
                "The Speed Of Your Own Response",
                "Comparable Bets With Known Cards",
                "The Number Of Active Tables",
                "The Color Of The Check Button"
            ],
            "c": 1,
            "e": "Known Examples Allow Comparison With This Player's Pattern. Timing Alone Gives No Certainty.",
            "d": 2
        },
        {
            "q": "What Reason Did The Player Report?",
            "s": "A Player Called To End An Uncomfortable Wait And Later Won.",
            "o": [
                "Confirming The Price",
                "Ending Discomfort",
                "Following A Range",
                "Applying A Tell"
            ],
            "c": 1,
            "e": "The Player Named Relief As The Motive. The Later Win Does Not Change It.",
            "d": 1
        },
        {
            "q": "When Should You Lock The First Response To Test Recall?",
            "s": "A Replay Lets You Lock An Intended Action And Then Reveal The Answer.",
            "o": [
                "After Reading The Key",
                "After Viewing The Grade",
                "After Hearing The Explanation",
                "Before Seeing The Key"
            ],
            "c": 3,
            "e": "Testing Recall Requires An Unaided Response. Seeing The Answer Changes The Task.",
            "d": 2
        },
        {
            "q": "Which Feature Is Unchanged?",
            "s": "A Familiar Spot Used A Pot Of 100 And Bet Of 50. Today The Pot Is 200 Before A Bet Of 100.",
            "o": [
                "The Pot Before The Bet",
                "The Number Of Chips Bet",
                "The Combined Total After The Bet",
                "The Bet As A Share Of The Pot"
            ],
            "c": 3,
            "e": "Each Bet Is Half Its Own Pre-Bet Pot. The Absolute Amounts Doubled.",
            "d": 2
        },
        {
            "q": "Which Option Disappears When Facing That Bet?",
            "s": "A Saved Line Assumes A Check Before Your Action. Instead The Opponent Bets.",
            "o": [
                "Calling The Bet",
                "Considering The Price",
                "Folding The Hand",
                "Checking Behind"
            ],
            "c": 3,
            "e": "A Check Requires No Outstanding Wager. The Bet Changes The Legal Choices.",
            "d": 1
        },
        {
            "q": "Which Suit Should The Corrected Note Show?",
            "s": "You Feel Certain You Saw A Club But The Recorded River Is A Spade.",
            "o": [
                "Hearts",
                "Clubs",
                "Diamonds",
                "Spades"
            ],
            "c": 3,
            "e": "The Verified Card Is A Spade. Confidence Does Not Alter Its Suit.",
            "d": 1
        },
        {
            "q": "How Many More Misses Occurred Under The Clock?",
            "s": "You Answered Ten Timed Questions And Missed Three. You Answered Ten Untimed Questions And Missed One.",
            "o": [
                "Four More",
                "Two More",
                "Three More",
                "One More"
            ],
            "c": 1,
            "e": "Subtract One From Three. The Observed Difference Alone Does Not Prove A Cause.",
            "d": 2
        },
        {
            "q": "Which Test Is More Informative?",
            "s": "You Are Testing Whether A Shortcut Transfers Beyond Memorized Examples.",
            "o": [
                "Read The Answer Before Clicking",
                "Copy A Completed Worksheet",
                "New Hands Matching The Rule",
                "Repeat The Same Revealed Hand"
            ],
            "c": 2,
            "e": "Unseen Examples Test Application. Repeating A Known Key Can Measure Memory Alone.",
            "d": 2
        },
        {
            "q": "Which Note Identifies A Relevant Condition?",
            "s": "Your First Thought Is A Call. The Exercise Asks For One Fact That Could Change It.",
            "o": [
                "The Price Exceeds My Estimate",
                "I Have Already Moved My Hand",
                "I Liked The Previous Result",
                "I Want The Decision To Be Over"
            ],
            "c": 0,
            "e": "A Different Price Changes The Inputs. Physical Momentum Supplies No Price Information.",
            "d": 2
        },
        {
            "q": "What Kind Of Execution Was Recorded?",
            "s": "The Screen Records An Automatic Call From A Setting Enabled Before The Bet.",
            "o": [
                "A Preselected Action",
                "A New Verbal Declaration",
                "A Fresh Manual Response",
                "A Dealer Correction"
            ],
            "c": 0,
            "e": "The Setting Executed The Action. Do Not Infer A New Thought Process From Its Speed.",
            "d": 1
        },
        {
            "q": "What Should You Verify In The Reference?",
            "s": "You Can Explain A Remembered Rule But Cannot Recall Which Position It Covers.",
            "o": [
                "The Applicable Seat",
                "The Last Session Result",
                "The File Creation Date",
                "The Number Of Examples"
            ],
            "c": 0,
            "e": "The Missing Scope Is Position. Locate That Condition Before Using The Rule.",
            "d": 2
        },
        {
            "q": "Which Conclusion Is Justified?",
            "s": "A Player Says They Acted On Instinct. The Notes Contain No Details About Prior Practice.",
            "o": [
                "The Choice Was Impulsive",
                "The Answer Was Correct",
                "The Response Was Trained",
                "The Basis Is Unverified"
            ],
            "c": 3,
            "e": "A Label Alone Supplies No Evidence Of Preparation. Ask For The Specific Cues Used.",
            "d": 2
        },
        {
            "q": "What Total Should The Replay Show Before Deductions?",
            "s": "You Need To Check A Rapid Chip Count. Three Contributions Of Ten And One Of Five Are Listed.",
            "o": [
                "35 Chips",
                "40 Chips",
                "25 Chips",
                "30 Chips"
            ],
            "c": 0,
            "e": "Three Tens Give Thirty. Add The Five Once.",
            "d": 2
        },
        {
            "q": "What Should Happen Now?",
            "s": "A Free Practice Rule Pauses The Drill After A Second Misclick. You Just Selected The Wrong Button Twice.",
            "o": [
                "Pause The Drill",
                "Speed Up The Clock",
                "Wait For A Third Error",
                "Count Both As Intended"
            ],
            "c": 0,
            "e": "The Second Misclick Meets The Condition. Review The Control Before Resuming.",
            "d": 2
        },
        {
            "q": "Which Two Fields Do You Need?",
            "s": "You Want To Distinguish Fast Correct Responses From Fast Incorrect Ones.",
            "o": [
                "Player Name And Final Payout",
                "Response Time And Player Name",
                "Response Time And Verified Grade",
                "Pot Size And Starting Seat"
            ],
            "c": 2,
            "e": "Speed And Correctness Are Separate Dimensions. Record Both.",
            "d": 1
        },
        {
            "q": "What Assumption Is Invalid?",
            "s": "You Rehearsed Calling When Last To Act. Another Player Still Has A Decision Behind You.",
            "o": [
                "The Cards Were Dealt",
                "You Occupy A Seat",
                "Your Call Closes The Action",
                "The Bet Has An Amount"
            ],
            "c": 2,
            "e": "The Remaining Player Can Act After You. A Closing-Action Example Does Not Match.",
            "d": 1
        },
        {
            "q": "What Makes That Revision Evidence-Based?",
            "s": "You Changed A Rapid Answer After Noticing A Missing Caller In Your Count.",
            "o": [
                "A Newly Verified Active Player",
                "A Wish To Avoid Looking Slow",
                "A Dislike Of The First Answer",
                "A Feeling About The Next Card"
            ],
            "c": 0,
            "e": "An Omitted Caller Changes The State. Correcting The Count Gives A Specific Reason To Reconsider.",
            "d": 1
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-013: TELL BLINDNESS — Ignoring false reads
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-013': [
        {
            "q": "Which Comparison Is Missing?",
            "s": "A New Opponent Looks Away While Betting. You Have Seen Exactly One Hand.",
            "o": [
                "The Size Of This Wager",
                "The Current Seating Order",
                "Their Usual Gaze While Betting",
                "The Visible Board Cards"
            ],
            "c": 2,
            "e": "One Observation Does Not Establish A Personal Baseline. Compare Similar Situations Over Time.",
            "d": 1
        },
        {
            "q": "What Does Tapping Distinguish Here?",
            "s": "A Player Taps A Finger During Every Observed Hand, Both Strong And Weak.",
            "o": [
                "Only Strong Hands",
                "Neither Strength Group",
                "Only Winning Hands",
                "Only Weak Hands"
            ],
            "c": 1,
            "e": "Both Groups Contain The Behavior Throughout. Its Presence Does Not Separate Them.",
            "d": 2
        },
        {
            "q": "How Much Longer Was This Response?",
            "s": "You Notice A Player Usually Takes Four Seconds And Now Takes Twelve.",
            "o": [
                "Eight Seconds",
                "Four Seconds",
                "Sixteen Seconds",
                "Twelve Seconds"
            ],
            "c": 0,
            "e": "Twelve Minus Four Gives Eight. The Difference Does Not Establish A Motive.",
            "d": 1
        },
        {
            "q": "What Could Explain The Speed Without A Fresh Decision?",
            "s": "A Quick Check Occurs While The Automatic Check Feature Is Active.",
            "o": [
                "A Planned River Bluff",
                "An Unusually Strong Hand",
                "The Enabled Preselection",
                "A Weak Starting Range"
            ],
            "c": 2,
            "e": "Preselection Can Execute Immediately. Separate Automatic Actions From Manual Timing.",
            "d": 2
        },
        {
            "q": "What Fact Is Directly Available?",
            "s": "A Rival Loudly Claims Weakness But Keeps Their Cards Hidden.",
            "o": [
                "The Statement Was Deceptive",
                "The Hand Was Strong",
                "The Statement Was Made",
                "The Hand Was Weak"
            ],
            "c": 2,
            "e": "You Heard The Claim. Without A Reveal Its Accuracy Is Unknown.",
            "d": 2
        },
        {
            "q": "What Is The Main Mismatch?",
            "s": "You Study Pauses Before River Calls. Your Baseline Consists Of Preflop Folds.",
            "o": [
                "Both Samples Use Chips",
                "Different Actions And Streets",
                "The Same Player Is Tracked",
                "The Records Contain Times"
            ],
            "c": 1,
            "e": "Timing Can Vary With The Task. Compare River Calls With Similar River Calls.",
            "d": 1
        },
        {
            "q": "Where Is Smiling More Frequent In The Sample?",
            "s": "A Player Smiles Eight Times In Ten Small Pots And Twice In Ten Large Pots.",
            "o": [
                "Large Pots",
                "Small Pots",
                "Neither Group",
                "Equal Shares"
            ],
            "c": 1,
            "e": "Eight Of Ten Exceeds Two Of Ten. The Sample Concerns Pot Size Rather Than Hand Strength.",
            "d": 2
        },
        {
            "q": "What Would Supply Behavioral Evidence?",
            "s": "You Assumed A Player Was Loose From Their Appearance. You Have No Hands Logged.",
            "o": [
                "A Second Impression Of Their Clothing",
                "An Estimate Of Their Age",
                "Their Actions In Comparable Hands",
                "The Color Of Their Card Protector"
            ],
            "c": 2,
            "e": "Actions Provide Direct Observations Of Play. Appearance Does Not Supply A Betting Sample.",
            "d": 1
        },
        {
            "q": "Which Action Has The Higher Speaking Rate?",
            "s": "A Rival Speaks During Five Of Ten Bets And Five Of Twenty Checks.",
            "o": [
                "Bets At Half",
                "Equal At One Quarter",
                "Checks At Half",
                "Equal At Half"
            ],
            "c": 0,
            "e": "Five Divided By Ten Exceeds Five Divided By Twenty. Counts Alone Hide The Difference.",
            "d": 2
        },
        {
            "q": "Which Shared Factor Complicates A Posture Read?",
            "s": "The Same Loud Room Makes Everyone Lean Closer To Hear The Dealer.",
            "o": [
                "A Single Player's Range",
                "The Value Of One Draw",
                "A Hidden Hole Card",
                "Background Noise"
            ],
            "c": 3,
            "e": "The Posture Occurs Across The Room. Account For The Hearing Conditions.",
            "d": 2
        },
        {
            "q": "What Happened Immediately Before The Change?",
            "s": "A Player Stops Shuffling Chips When The Dealer Asks For A Count.",
            "o": [
                "A Verified Weak Reveal",
                "A Request For A Count",
                "A Confirmed Bluff",
                "A Disclosed Strong Hand"
            ],
            "c": 1,
            "e": "The Request Is In The Observed Sequence. Card Strength Is Unknown.",
            "d": 2
        },
        {
            "q": "Which Description Avoids Guessing Its Cause?",
            "s": "A Video Shows A Hand Shaking During A Bet. You Have No Comparison Footage.",
            "o": [
                "The Hand Shook During The Bet",
                "The Player Feared A Call",
                "The Bettor Was Excited By A Set",
                "The Player Wanted A Raise"
            ],
            "c": 0,
            "e": "Motion Is Visible. The Emotional Explanations Are Unverified.",
            "d": 2
        },
        {
            "q": "Which Sample Best Matches The Read?",
            "s": "Your Read Concerns A Particular Player's River Overbets.",
            "o": [
                "Everyone's Small Flop Bets",
                "Another Player's River Calls",
                "That Player's Preflop Folds",
                "That Player's Other River Overbets"
            ],
            "c": 3,
            "e": "Match The Person, Action And Street. A Different Sample Changes The Question.",
            "d": 1
        },
        {
            "q": "What Is The Difference In Eye-Contact Rates?",
            "s": "A Player Holds Eye Contact On All Ten Known Value Bets And All Ten Known Bluffs.",
            "o": [
                "Zero Percentage Points",
                "Ten Percentage Points",
                "One Hundred Percentage Points",
                "Fifty Percentage Points"
            ],
            "c": 0,
            "e": "Both Groups Show Eye Contact At One Hundred Percent. Subtraction Gives Zero.",
            "d": 2
        },
        {
            "q": "How Many Separate Bluff Events Occurred?",
            "s": "You Count The Same Televised Bluff Three Times Because It Appears In Three Highlight Reels.",
            "o": [
                "Two Events",
                "Four Events",
                "One Event",
                "Three Events"
            ],
            "c": 2,
            "e": "The Clips Replay One Hand. Count That Event Once.",
            "d": 2
        },
        {
            "q": "Which Variable Deserves A Separate Note?",
            "s": "An Opponent's Timing Changes After A Verified Connection Slowdown.",
            "o": [
                "Predicted Hand Strength",
                "Connection Conditions",
                "Estimated Willingness To Bluff",
                "Assumed Confidence Level"
            ],
            "c": 1,
            "e": "Network Delay Can Affect Observed Timing. Log It Before Interpreting The Change.",
            "d": 2
        },
        {
            "q": "How Many Of Those Bets Lack A Known Holding?",
            "s": "Your Notebook Lists Five Sighs Followed By Bets, With Cards Shown Twice.",
            "o": [
                "Five Bets",
                "Two Bets",
                "Seven Bets",
                "Three Bets"
            ],
            "c": 3,
            "e": "Subtract The Two Reveals From Five. Three Holdings Remain Unknown.",
            "d": 1
        },
        {
            "q": "Which Baseline Is Appropriate For Interpreting Silence During A Hand?",
            "s": "A Player Talks Frequently On Breaks But Stays Quiet In Hands.",
            "o": [
                "Their Usual In-Hand Speech",
                "The Dealer's Speaking Rate",
                "Their Break Conversation",
                "Your Own Conversation Habits"
            ],
            "c": 0,
            "e": "The Current Situation Is An Active Hand. Break Behavior Belongs To A Different Setting.",
            "d": 2
        },
        {
            "q": "What Else Varies With Strength?",
            "s": "You Are Comparing A Gesture With And Without A Strong Hand. Every Strong Hand Comes From One Player And Every Weak Hand From Another.",
            "o": [
                "The Number Of Suits",
                "Player Identity",
                "The Game Name",
                "The Deck Size"
            ],
            "c": 1,
            "e": "Different People Can Have Different Habits. The Design Cannot Separate Those Habits From Strength.",
            "d": 2
        },
        {
            "q": "Which Item Can You Log Without A Strength Inference?",
            "s": "A Familiar Opponent Uses A Card Protector For The First Time Today.",
            "o": [
                "They Expect A Difficult Game",
                "Their Betting Range Narrowed",
                "Their Strong Hands Are Marked",
                "A New Card Protector Appeared"
            ],
            "c": 3,
            "e": "The Object Is Visible. Its Appearance Does Not Establish A Change In Strategy.",
            "d": 2
        },
        {
            "q": "How Many Belong In A Manual-Only Comparison?",
            "s": "Your Baseline Contains Nine Manual Checks. A Tenth Check Was Automatic.",
            "o": [
                "Nine Checks",
                "Ten Checks",
                "Eight Checks",
                "One Check"
            ],
            "c": 0,
            "e": "The Automated Action Falls Outside The Specified Group. Keep Nine Manual Records.",
            "d": 1
        },
        {
            "q": "What Can You Verify From The Reveal?",
            "s": "A Player Says They Are Bluffing And Shows A Made Hand That Wins.",
            "o": [
                "Why The Opponent Called",
                "The Actual Cards At Showdown",
                "Their Intent When Speaking",
                "The Purpose Of The Bet"
            ],
            "c": 1,
            "e": "Cards Identify The Holding. A Win Does Not Establish The Bettor's Private Intention.",
            "d": 2
        },
        {
            "q": "What Comparison Would Help Test That Claim?",
            "s": "You Suspect A Delay Predicts Strength. All You Saved Were Delayed Actions.",
            "o": [
                "A List Of Each Table's Stakes",
                "The Largest Payout In The Room",
                "More Copies Of The Delayed Hands",
                "Matched Actions Without The Delay"
            ],
            "c": 3,
            "e": "The Proposed Cue Needs A Comparison Group. Include Known Holdings With And Without The Delay.",
            "d": 2
        },
        {
            "q": "Which Proposed Tell Cannot Be Measured From That File?",
            "s": "A Hand History Lists Bet Sizes But Contains No Timestamps.",
            "o": [
                "Bet Size In Chips",
                "Wager Amount",
                "Response Speed",
                "Changes In Bet Size"
            ],
            "c": 2,
            "e": "Elapsed Time Needs Timing Data. Amounts Alone Do Not Supply It.",
            "d": 1
        },
        {
            "q": "Which Label Fits The Rule?",
            "s": "Your Study Rule Labels An Observation Unusual Only Above Ten Seconds. A Decision Takes Exactly Ten.",
            "o": [
                "Below The Cutoff By One",
                "Twice The Cutoff",
                "Above The Cutoff By One",
                "At The Cutoff, Not Above"
            ],
            "c": 3,
            "e": "The Rule Uses Strict Inequality. Equality Does Not Qualify.",
            "d": 2
        },
        {
            "q": "Why Is The Clip Unreliable For Response Timing?",
            "s": "A Stream Editor Removes Long Pauses For Pace.",
            "o": [
                "Elapsed Time Was Edited",
                "The Board Is Visible",
                "The Players Are Named",
                "The Hand Reached Showdown"
            ],
            "c": 0,
            "e": "Removed Pauses Shorten The Footage. Use An Uncut Record For Timing.",
            "d": 2
        },
        {
            "q": "Which Field Should Separate Their Records?",
            "s": "Your Notes Include Actions From Two Different Players Using Similar Screen Names.",
            "o": [
                "The Common Table Limit",
                "Their Shared Initials",
                "Their Favorite Bet Size",
                "A Verified Player ID"
            ],
            "c": 3,
            "e": "Similar Labels Can Merge Distinct People. Use A Reliable Identity Field.",
            "d": 2
        },
        {
            "q": "What Does The Glance Predict Uniquely In This Sample?",
            "s": "You See A Player Glance At Chips After Each Flop Regardless Of What They Do Next.",
            "o": [
                "A Fold To The Next Wager",
                "A Bet On The Next Street",
                "Nothing About The Next Action",
                "A Check On The Current Street"
            ],
            "c": 2,
            "e": "Several Actions Follow The Same Glance. The Observation Does Not Isolate One Response.",
            "d": 2
        },
        {
            "q": "How Does This Time Compare With The Observed Range?",
            "s": "A Caller Takes Nine Seconds. Their Previous Comparable Calls Took Eight, Nine And Ten.",
            "o": [
                "Outside Both Endpoints",
                "Above The Prior Maximum",
                "Below The Prior Minimum",
                "Inside The Prior Range"
            ],
            "c": 3,
            "e": "Nine Falls Between Eight And Ten. This Timing Is Not New For The Sample.",
            "d": 1
        },
        {
            "q": "When Should You Timestamp The Prediction?",
            "s": "You Want To Record A Tell Before Learning The Result To Avoid Rewriting Your Prediction.",
            "o": [
                "After Reading The Commentary",
                "Before The Cards Are Shown",
                "After The Winner Is Announced",
                "After Watching The Replay"
            ],
            "c": 1,
            "e": "An Advance Record Protects The Original Prediction. Later Information Could Influence A Reconstruction.",
            "d": 2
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
            "q": "What Is The Chance Of Heads Next?",
            "s": "A Fair Practice Coin Lands Tails Five Times. Tosses Are Independent.",
            "o": [
                "Ninety Percent",
                "Five Percent",
                "Sixty Percent",
                "Fifty Percent"
            ],
            "c": 3,
            "e": "Independence Leaves The Next Toss Unchanged. A Fair Coin Gives Each Side Half.",
            "d": 2
        },
        {
            "q": "Which Conclusion Is Supported By The Outcomes Alone?",
            "s": "You Lose Three Simulated Favorites In A Row, Each With A Positive Chance Of Losing.",
            "o": [
                "A Win Is Now Owed",
                "The Model Is Disproved",
                "Three Losses Occurred",
                "All Three Decisions Were Errors"
            ],
            "c": 2,
            "e": "An Unfavorable Run Is Possible. Outcomes Alone Do Not Establish Decision Quality.",
            "d": 2
        },
        {
            "q": "What Is The Chance Both Fail?",
            "s": "Two Independent Trials Each Have A One-Half Chance Of Failure.",
            "o": [
                "One Quarter",
                "One Eighth",
                "One Half",
                "Three Quarters"
            ],
            "c": 0,
            "e": "Multiply One Half By One Half. Independence Makes This Product Valid.",
            "d": 2
        },
        {
            "q": "Which Record Shows More Spread?",
            "s": "Two Simulated Players Average Zero Over Two Hands. One Scores Plus Ten Then Minus Ten, The Other Zero Twice.",
            "o": [
                "The Plus And Minus Ten Record",
                "Neither Has Measurable Outcomes",
                "Both Have Identical Spread",
                "The Two Zero Results"
            ],
            "c": 0,
            "e": "The First Set Spans Twenty Points. The Second Has No Variation.",
            "d": 2
        },
        {
            "q": "What Is The Expected Count Over Ten Trials?",
            "s": "A Drill Gives An Event Probability Of Twenty Percent Per Trial.",
            "o": [
                "One Event",
                "Five Events",
                "Two Events",
                "Ten Events"
            ],
            "c": 2,
            "e": "Ten Times One Fifth Is Two. The Actual Count Need Not Equal The Expectation.",
            "d": 2
        },
        {
            "q": "What Is The Combined Net?",
            "s": "Two Sessions End At Plus Ten And Minus Six Chips.",
            "o": [
                "Plus Four Chips",
                "Plus Two Chips",
                "Minus Four Chips",
                "Plus Sixteen Chips"
            ],
            "c": 0,
            "e": "Add The Signed Results. Ten Minus Six Is Four.",
            "d": 2
        },
        {
            "q": "How Far Did The Score Fall From Twelve To Seven?",
            "s": "You Track Cumulative Scores Of Zero, Twelve, Seven And Nine.",
            "o": [
                "Three Points",
                "Five Points",
                "Twelve Points",
                "Seven Points"
            ],
            "c": 1,
            "e": "The Peak Was Twelve. Subtract Seven To Get The Five-Point Drop.",
            "d": 2
        },
        {
            "q": "What Is The Final Cumulative Score?",
            "s": "Your Practice Tracker Starts At Zero, Falls Eight And Then Gains Eight.",
            "o": [
                "Minus Eight Points",
                "Zero Points",
                "Eight Points",
                "Sixteen Points"
            ],
            "c": 1,
            "e": "The Equal Changes Have Opposite Signs. They Cancel Despite The Swing.",
            "d": 2
        },
        {
            "q": "What Is The Observed Win Rate?",
            "s": "You See Two Wins In Four Independent Hands. The Known Win Probability For Each Is One Quarter.",
            "o": [
                "Fifty Percent",
                "Seventy-Five Percent",
                "Four Percent",
                "Twenty-Five Percent"
            ],
            "c": 0,
            "e": "Two Divided By Four Is Half. A Sample Rate Can Differ From Its Model.",
            "d": 1
        },
        {
            "q": "What Part Lacks Support?",
            "s": "A Friend Predicts Your Losses Must Reverse By Friday Because Results Tend To Average Out.",
            "o": [
                "The Calendar Date Of Friday",
                "The Existence Of Past Losses",
                "The Promised Deadline",
                "The Possibility Of A Future Win"
            ],
            "c": 2,
            "e": "A Tendency In Averages Supplies No Recovery Date. Losses Can Persist.",
            "d": 2
        },
        {
            "q": "What Is The Average Per Trial?",
            "s": "A Simulation Yields Plus 30, Minus 20 And Plus 5.",
            "o": [
                "Minus Five",
                "Plus Ten",
                "Plus Five",
                "Plus Fifteen"
            ],
            "c": 2,
            "e": "The Sum Is Fifteen. Divide By Three To Get Five.",
            "d": 2
        },
        {
            "q": "What Loss Probability Did The Model Allow If There Are No Ties?",
            "s": "In A Practice Model A 90 Percent Favorite Loses.",
            "o": [
                "Zero Percent",
                "Ten Percent",
                "Ninety Percent",
                "Fifty Percent"
            ],
            "c": 1,
            "e": "Win And Loss Exhaust The Outcomes. Subtract Ninety From One Hundred.",
            "d": 2
        },
        {
            "q": "What Rate Accounts For Different Hand Counts?",
            "s": "You Compare Total Losses Across Sessions Of Ten And One Hundred Hands.",
            "o": [
                "Largest Pot Lost",
                "Net Chips Per Hand",
                "Final Stack Alone",
                "Total Chips Lost"
            ],
            "c": 1,
            "e": "Dividing By Hands Accounts For Exposure. Comparable Stakes Still Matter.",
            "d": 2
        },
        {
            "q": "What Is The Probability Of Three Tails?",
            "s": "Three Independent Fair Tosses Are Recorded.",
            "o": [
                "One Third",
                "One Sixth",
                "One Half",
                "One Eighth"
            ],
            "c": 3,
            "e": "Multiply One Half Three Times. The Result Is One Of Eight Equally Likely Sequences.",
            "d": 2
        },
        {
            "q": "What Is Its Expected Net?",
            "s": "A Practice Hand Has Equal Chances Of Plus Six And Minus Two.",
            "o": [
                "Plus Two",
                "Plus Four",
                "Zero Net",
                "Minus Two"
            ],
            "c": 0,
            "e": "Add Six And Negative Two, Then Halve The Sum. The Expected Net Is Two.",
            "d": 2
        },
        {
            "q": "What Should You Divide Each Chip Result By?",
            "s": "One Simulation Uses Larger Swings After The Stakes Double. You Want To Compare Results In Blind Units.",
            "o": [
                "The Final Blind Of Both Games",
                "The Session Count",
                "The Total Number Of Wins",
                "Its Own Big Blind Size"
            ],
            "c": 3,
            "e": "Convert Each Result At The Matching Stakes. A Shared Divisor Would Misstate One Session.",
            "d": 2
        },
        {
            "q": "What Can The Chart Alone Establish?",
            "s": "Your Weekly Chart Shows A Downswing. The Underlying Hands Have Not Been Reviewed.",
            "o": [
                "A Confirmed Strategy Defect",
                "A Decline In Recorded Results",
                "A Future Return To Profit",
                "A Decline Caused Solely By Luck"
            ],
            "c": 1,
            "e": "The Graph Describes The Movement. Its Cause Requires Separate Evidence.",
            "d": 2
        },
        {
            "q": "What Is The Chance Of Success?",
            "s": "A Six-Sided Fair Die Represents A Random Event That Succeeds On Rolls One Or Two.",
            "o": [
                "One Half",
                "One Sixth",
                "Two Thirds",
                "One Third"
            ],
            "c": 3,
            "e": "Two Faces Out Of Six Qualify. Reduce The Fraction To One Third.",
            "d": 1
        },
        {
            "q": "Which Selection Avoids Choosing By Result?",
            "s": "You Want A Sample That Includes Quiet Stretches And Dramatic Swings.",
            "o": [
                "Only The Largest Wins",
                "Hands Ending In Big Raises",
                "Only The Deepest Losses",
                "A Fixed Block Of Consecutive Hands"
            ],
            "c": 3,
            "e": "A Block Chosen In Advance Does Not Depend On Outcomes. Selecting Extremes Changes The Sample.",
            "d": 1
        },
        {
            "q": "What Is The Net Despite The Low Win Rate?",
            "s": "You Log One Win And Nine Losses. The Win Gains Twenty Chips And Each Loss Costs One.",
            "o": [
                "Minus Eleven Chips",
                "Plus Nine Chips",
                "Plus Eleven Chips",
                "Minus Eight Chips"
            ],
            "c": 2,
            "e": "The Nine Losses Cost Nine In Total. Twenty Minus Nine Is Eleven.",
            "d": 2
        },
        {
            "q": "What Is Its Sample Success Percentage?",
            "s": "A Ten-Trial Practice Run Has Exactly Three Successes.",
            "o": [
                "Thirty Percent",
                "Seventy Percent",
                "Three Percent",
                "Ten Percent"
            ],
            "c": 0,
            "e": "Three Successes Divided By Ten Gives Thirty Percent. This Measures The Observed Run.",
            "d": 1
        },
        {
            "q": "Which Action Respects The Original Rule?",
            "s": "A Player Extends A Session Past A Written Cutoff To Let Variance Settle.",
            "o": [
                "Double The Planned Duration",
                "Restart The Clock After A Loss",
                "Wait For The Next Win",
                "Stop At The Cutoff"
            ],
            "c": 3,
            "e": "The Cutoff Is Time-Based. A Longer Session Cannot Ensure Recovery.",
            "d": 2
        },
        {
            "q": "What Is The Distance Between Them?",
            "s": "Two Equally Likely Outcomes Are Plus Four And Minus Four.",
            "o": [
                "Eight Points",
                "Zero Points",
                "Four Points",
                "Two Points"
            ],
            "c": 0,
            "e": "Subtract Negative Four From Positive Four. The Distance Is Eight.",
            "d": 2
        },
        {
            "q": "What Should You Do Before Assessing The Combined Trend?",
            "s": "Your Chart Excludes A Losing Session That Was Recorded Under A Second Profile.",
            "o": [
                "Replace It With An Average",
                "Count The Best Session Twice",
                "Include That Session Once",
                "Ignore The Second Profile"
            ],
            "c": 2,
            "e": "The Combined Record Needs Both Profiles. Deduplicate Each Session.",
            "d": 1
        },
        {
            "q": "How Many Aces Are Available On The Next Draw?",
            "s": "An Independent Draw From A Fresh Deck Produced An Ace. The Next Draw Also Uses A Fresh Shuffled Deck.",
            "o": [
                "Four Aces",
                "Two Aces",
                "One Ace",
                "Three Aces"
            ],
            "c": 0,
            "e": "The Deck Is Restored Before The Draw. The Earlier Ace Has Not Been Removed From This Deck.",
            "d": 2
        },
        {
            "q": "Which Claim Is Defensible For A Finite Sample?",
            "s": "A Study Partner Says A Longer Sample Guarantees The Exact Expected Average.",
            "o": [
                "The Next Trial Must Compensate",
                "Exact Agreement Is Required",
                "The Average Can Still Differ",
                "Earlier Losses Must Disappear"
            ],
            "c": 2,
            "e": "A Finite Sample Can Deviate From Expectation. There Is No Forced Balancing Outcome.",
            "d": 2
        },
        {
            "q": "How Far Below Expectation Is The Count?",
            "s": "You Expect Five Wins In Ten Practice Trials But Observe Three.",
            "o": [
                "Five Wins",
                "Eight Wins",
                "Three Wins",
                "Two Wins"
            ],
            "c": 3,
            "e": "The Expected Count Exceeds The Observation By Two. This Alone Does Not Identify The Cause.",
            "d": 2
        },
        {
            "q": "What Is The Average Session Result?",
            "s": "Four Sessions Earn Plus Five, Plus Five, Minus Five And Minus Five.",
            "o": [
                "Minus Five Chips",
                "Zero Chips",
                "Twenty Chips",
                "Plus Five Chips"
            ],
            "c": 1,
            "e": "The Four Results Sum To Zero. Dividing By Four Leaves Zero.",
            "d": 2
        },
        {
            "q": "What Should Accompany The Reported Sample?",
            "s": "A Player Records Ten Wins Out Of Ten Then Stops Collecting Data Only Because The Record Looks Impressive.",
            "o": [
                "A Prediction Of Ten More Wins",
                "The Result-Based Stopping Rule",
                "A Promise Of Future Consistency",
                "A Claim Of Proven Superiority"
            ],
            "c": 1,
            "e": "The Stopping Rule Affected The Selected Record. Readers Need That Context.",
            "d": 1
        },
        {
            "q": "What Is The Expected Total Over Forty Plays?",
            "s": "A Practice Game Awards One Point With Probability One Quarter And Zero Otherwise.",
            "o": [
                "Twenty Points",
                "Ten Points",
                "Five Points",
                "Thirty Points"
            ],
            "c": 1,
            "e": "Multiply Forty By One Quarter. The Expected Total Is Ten, Not A Promised Score.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-017: STUDY HABITS — Effective learning
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-017': [
        {
            "q": "What Event Cues The Review?",
            "s": "Your Study Plan Begins Immediately After Breakfast With One Marked Hand.",
            "o": [
                "A Change In Stakes",
                "Finishing Breakfast",
                "Winning A Session",
                "Receiving A Reminder From A Friend"
            ],
            "c": 1,
            "e": "Breakfast Is The Chosen Cue. A Result Is Not Required.",
            "d": 1
        },
        {
            "q": "How Many Full Reviews Fit?",
            "s": "You Have Twenty Minutes And Each Review Takes Five.",
            "o": [
                "Three Reviews",
                "Five Reviews",
                "Four Reviews",
                "Ten Reviews"
            ],
            "c": 2,
            "e": "Divide Twenty By Five. Four Complete Reviews Fit Without A Break.",
            "d": 2
        },
        {
            "q": "Which Field Identifies The Exact Deal In This Room?",
            "s": "You Need To Locate A Saved Hand Later. Several Hands Involved The Same Players.",
            "o": [
                "The Table Nickname",
                "The Unique Hand Number",
                "The Blind Level",
                "The Opponent's Seat"
            ],
            "c": 1,
            "e": "A Unique Hand Number Singles Out The Deal. Other Details Can Repeat.",
            "d": 1
        },
        {
            "q": "What Should You Do First?",
            "s": "You Want To Test Recall Of A Range Before Seeing The Chart.",
            "o": [
                "Trace The Chart Outline",
                "Read The Answer Notes",
                "Write Your Remembered Range",
                "Copy The Displayed Chart"
            ],
            "c": 2,
            "e": "Recording Recall Before Opening The Chart Preserves An Unaided Attempt. Compare Afterward.",
            "d": 1
        },
        {
            "q": "How Many Remain?",
            "s": "Your Review Queue Contains Eight Hands. Three Are Complete And Two New Hands Are Added.",
            "o": [
                "Five Hands",
                "Three Hands",
                "Ten Hands",
                "Seven Hands"
            ],
            "c": 3,
            "e": "Remove Three From Eight And Add Two. Seven Remain.",
            "d": 1
        },
        {
            "q": "Which Objective Is Measurable In A Single Session?",
            "s": "A Workbook Asks For One Narrowly Defined Study Objective.",
            "o": [
                "Reconstruct Five Flop Pot Sizes",
                "Understand Poker More Deeply",
                "Become A Stronger Competitor",
                "Feel Comfortable At The Table"
            ],
            "c": 0,
            "e": "Five Reconstructions Can Be Counted. Broader Ambitions Need Specific Criteria.",
            "d": 1
        },
        {
            "q": "Which Request Invites Independent Analysis?",
            "s": "You Want A Peer To Test Your Explanation Rather Than Repeat It.",
            "o": [
                "Repeat The Conclusion I Sent",
                "Copy My Line Into Your Notes",
                "Give Your Reasoning Before Reading Mine",
                "Tell Me My Answer Sounds Right"
            ],
            "c": 2,
            "e": "An Independent First Pass Can Reveal Disagreements. Compare Reasons Once Both Are Recorded.",
            "d": 2
        },
        {
            "q": "When Is The Scheduled Retest?",
            "s": "Your Goal Is To Return To An Error A Week Later. Today Is Monday.",
            "o": [
                "Next Monday",
                "This Thursday",
                "Tomorrow",
                "Next Friday"
            ],
            "c": 0,
            "e": "Seven Days After Monday Is Monday. A Calendar Reminder Can Mark The Retest.",
            "d": 2
        },
        {
            "q": "Which Addition Makes The Review Target Specific?",
            "s": "You Marked A Hand As Confusing But Left No Question.",
            "o": [
                "That Hand Felt Difficult",
                "I Want More Confidence",
                "The Session Was Long",
                "Was My Call Amount Correct"
            ],
            "c": 3,
            "e": "The Call Amount Can Be Checked Against The Log. The Other Notes Do Not Name A Decision To Test.",
            "d": 2
        },
        {
            "q": "What Mismatch Should You Flag?",
            "s": "A Reference Assumes No Rake. Your Example Includes Rake.",
            "o": [
                "The Font Of The Chart",
                "The Rake Assumption",
                "The Number Of Tabs",
                "The Title Of The Video"
            ],
            "c": 1,
            "e": "The Costs Differ. Verify That The Model Fits Before Transferring The Result.",
            "d": 2
        },
        {
            "q": "What Was Your Practice Accuracy?",
            "s": "You Answered Twelve Problems, Nine Correctly.",
            "o": [
                "Twenty-Five Percent",
                "Nine Percent",
                "Ninety Percent",
                "Seventy-Five Percent"
            ],
            "c": 3,
            "e": "Nine Divided By Twelve Is Three Quarters. That Equals Seventy-Five Percent.",
            "d": 2
        },
        {
            "q": "How Many Full Reviews Leave Room For Notes?",
            "s": "You Have Ten Minutes. Your Plan Requires Two Minutes For Notes And Four Per Review.",
            "o": [
                "Five Reviews",
                "Three Reviews",
                "Four Reviews",
                "Two Reviews"
            ],
            "c": 3,
            "e": "Reserve Two Minutes First. Eight Minutes Allow Two Reviews.",
            "d": 2
        },
        {
            "q": "Where Should You Look Before Filling The Blanks?",
            "s": "Your Saved Screenshot Omits The Stack Sizes Needed For A Replay.",
            "o": [
                "A Different Day's Screenshot",
                "The Average Stack In Another Game",
                "The Final Session Result",
                "The Original Hand History"
            ],
            "c": 3,
            "e": "The Original Record Can Supply The Missing Starting Values. Do Not Substitute Unrelated Averages.",
            "d": 2
        },
        {
            "q": "Which Task Comes Next?",
            "s": "Your Study Plan Says To Review Errors Before Starting Fresh Exercises. Two Errors Remain.",
            "o": [
                "Increase The New-Hand Target",
                "Open A New Problem Set",
                "Review The Two Errors",
                "Clear The Queue Without Review"
            ],
            "c": 2,
            "e": "The Plan Gives Unresolved Errors Priority. A New Set Would Bypass Them.",
            "d": 2
        },
        {
            "q": "What Should Be Distinguished In The Score?",
            "s": "You Are Comparing Performance Across Weeks. One Week Includes Repeated Views Of Answer Keys.",
            "o": [
                "First Attempts And Assisted Retries",
                "Long And Short Hand Histories",
                "Early And Late Start Times",
                "Live And Online Room Names"
            ],
            "c": 0,
            "e": "Answer Exposure Changes The Task. Report Unaided Attempts Separately.",
            "d": 2
        },
        {
            "q": "What Should Be Removed From The Copy?",
            "s": "You Want To Share A Hand While Withholding Other Players' Identities.",
            "o": [
                "The Order Of Public Actions",
                "Names And Identifying Handles",
                "Street Names And Card Ranks",
                "Stack Depths And Bet Amounts"
            ],
            "c": 1,
            "e": "Remove Identifying Information. Preserve The Details Needed For Analysis.",
            "d": 2
        },
        {
            "q": "How Should A Count Of Distinct Decisions Treat Them?",
            "s": "Your Notebook Has Two Entries For The Same Hand And Target Decision.",
            "o": [
                "Count Once And Link Both Notes",
                "Count Twice Because Both Exist",
                "Count Once Per Street Shown",
                "Delete The Hand From The Count"
            ],
            "c": 0,
            "e": "The Target Decision Is The Same. Keep Helpful Comments Without Duplicating The Event.",
            "d": 2
        },
        {
            "q": "What End Time Fits The Plan If You Start On Time?",
            "s": "A Reminder Is Set For Seven In The Evening. You Can Reserve Fifteen Minutes.",
            "o": [
                "Half Past Seven",
                "Quarter To Eight",
                "Quarter Past Seven",
                "Eight In The Evening"
            ],
            "c": 2,
            "e": "Add Fifteen Minutes To Seven. That Ends The Block At Quarter Past.",
            "d": 1
        },
        {
            "q": "Which Task Checks Application?",
            "s": "You Finished A Video And Want To Test Whether You Can Apply Its Idea Independently.",
            "o": [
                "Bookmark The Instructor's Channel",
                "Replay The Introduction Twice",
                "Solve An Unseen Matching Example",
                "Count The Slides In The Video"
            ],
            "c": 2,
            "e": "A New Example Requires Use Of The Idea. Watching Again Measures Exposure.",
            "d": 2
        },
        {
            "q": "What Should Each Member Provide For Comparison?",
            "s": "Your Study Group Disagrees About A Calculation And Has The Original Inputs.",
            "o": [
                "Their Most Recent Tournament Rank",
                "The Formula And Intermediate Values",
                "The Final Number Without Steps",
                "Their Longest Study Streak"
            ],
            "c": 1,
            "e": "Showing Intermediate Values Locates The First Disagreement. A Final Number Alone Can Hide The Error.",
            "d": 1
        },
        {
            "q": "How Should That Attempt Appear In Your Accuracy Report?",
            "s": "A Practice Tool Says An Answer Is Unavailable For The Current Setup.",
            "o": [
                "A Perfect Score For The Exercise",
                "Ungraded, Tracked Separately",
                "A Confirmed Wrong Response",
                "A Confirmed Correct Response"
            ],
            "c": 1,
            "e": "Without An Answer Key The Response Cannot Be Verified. Count It Separately From Graded Work.",
            "d": 1
        },
        {
            "q": "Which Cases Fall Outside The Target?",
            "s": "Your Study Block Covers Only River Decisions. Three Examples End On The Turn.",
            "o": [
                "River Bets Followed By Folds",
                "River Checks Ending In Showdown",
                "The Three Ending On The Turn",
                "Hands Reaching The River"
            ],
            "c": 2,
            "e": "A Turn Ending Provides No River Decision. The Other Examples Reach The Target Street.",
            "d": 2
        },
        {
            "q": "What Entry Matches The Day?",
            "s": "You Missed The Planned Study Block. Your Tracking Rule Logs What Actually Happened.",
            "o": [
                "Double Credit Tomorrow",
                "Completed Session",
                "An Extra Review Today",
                "Missed Session"
            ],
            "c": 3,
            "e": "A Missed Block Did Not Occur. A Later Review Belongs On Its Own Date.",
            "d": 1
        },
        {
            "q": "Which Sequence Fits?",
            "s": "A Learner Wants A Repeatable Review Order That Avoids Seeing Results Too Early.",
            "o": [
                "Decide, Explain, Then Reveal",
                "Read The Key, Then Decide",
                "Watch Showdown, Then Predict",
                "Reveal, Explain, Then Decide"
            ],
            "c": 0,
            "e": "A Decision And Reason Can Be Recorded Before The Reveal. That Keeps Later Information Out.",
            "d": 2
        },
        {
            "q": "Which Setting Should Be Matched Before Comparing Recommendations?",
            "s": "Your Review Compares Two Strategy References With Different Table Sizes.",
            "o": [
                "Number Of Seats",
                "Page Color",
                "Video Length",
                "Filename Length"
            ],
            "c": 0,
            "e": "Table Size Affects The Setup. Cosmetic Differences Do Not Resolve The Mismatch.",
            "d": 2
        },
        {
            "q": "What Was The Average Duration?",
            "s": "Three Planned Sessions Lasted Ten, Fifteen And Twenty Minutes.",
            "o": [
                "Twenty Minutes",
                "Ten Minutes",
                "Fifteen Minutes",
                "Forty-Five Minutes"
            ],
            "c": 2,
            "e": "The Total Is Forty-Five Minutes. Divide By Three Sessions.",
            "d": 2
        },
        {
            "q": "Which Result Tests Retention?",
            "s": "You Corrected A Pot Count Yesterday And Want Evidence That The Correction Stuck.",
            "o": [
                "Reading Yesterday's Answer Aloud",
                "Copying The Corrected Total Again",
                "Saving A Second Copy Of The Hand",
                "A Correct Unassisted Recount Today"
            ],
            "c": 3,
            "e": "A Fresh Recount Tests Recall And Method. Copying Does Not Test Independent Performance.",
            "d": 2
        },
        {
            "q": "How Can The Note Preserve That Uncertainty?",
            "s": "The Hand Record Includes A Disputed Amount You Cannot Verify.",
            "o": [
                "Label The Value Confirmed",
                "Mark The Amount Unresolved",
                "Use The Biggest Possible Amount",
                "Enter Your Favorite Estimate As Fact"
            ],
            "c": 1,
            "e": "An Unresolved Label Distinguishes Uncertainty From A Confirmed Fact. Revisit If Reliable Evidence Appears.",
            "d": 2
        },
        {
            "q": "What Summary Addresses The Goal?",
            "s": "You Aim To Identify The Most Frequent Error In A Log Of Missed Checks, Wrong Counts And Seat Mistakes.",
            "o": [
                "A Count By Error Category",
                "A List Of Winning Hands",
                "The Longest Review Time",
                "The Total Chips Won"
            ],
            "c": 0,
            "e": "Category Counts Reveal Which Error Occurs Most Often. Profit Totals Do Not Classify Errors.",
            "d": 2
        },
        {
            "q": "Which Note Supplies A Concrete Next Step?",
            "s": "Your Final Study Step Is Choosing One Action For The Next Review.",
            "o": [
                "Today Was Productive Overall",
                "Recount Hand 42 Unaided",
                "I Would Like Fewer Mistakes",
                "Poker Decisions Can Be Difficult"
            ],
            "c": 1,
            "e": "A Specific Hand And Task Make The Plan Executable. A General Wish Lacks A Next Action.",
            "d": 2
        },
    ],

    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    // psy-018: TABLE IMAGE — Perception awareness
    // ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
    'psy-018': [
        {
            "q": "Which Bluffs Did They See Live?",
            "s": "A New Opponent Joins After You Showed Two Bluffs. They Have No Earlier History Or Replay.",
            "o": [
                "Neither Earlier Bluff",
                "The Latest Bluff Only",
                "Both Earlier Bluffs",
                "The First Bluff Only"
            ],
            "c": 0,
            "e": "They Arrived After Both Reveals. Earlier Spectators Had Different Information.",
            "d": 2
        },
        {
            "q": "How Many Folds Could The Newcomer Observe Directly?",
            "s": "You Folded Eight Times Before A Newcomer Arrived And Twice Afterward.",
            "o": [
                "Two Folds",
                "Eight Folds",
                "Ten Folds",
                "Six Folds"
            ],
            "c": 0,
            "e": "Only The Last Two Occurred While They Were Present. Do Not Assign Them The Earlier Sample.",
            "d": 2
        },
        {
            "q": "What Did Opponents See For Certain?",
            "s": "You Won A Pot Without Showing Your Cards.",
            "o": [
                "You Received The Pot",
                "You Made A Bluff",
                "You Held The Nuts",
                "You Held Top Pair"
            ],
            "c": 0,
            "e": "The Award Is Public. The Hidden Cards Are Not Established By Winning.",
            "d": 2
        },
        {
            "q": "What Does The Comment Establish?",
            "s": "A Player Describes You As Aggressive After You Raised Three Hands In A Row.",
            "o": [
                "Your Exact Opening Range",
                "Your Lifetime Raise Rate",
                "Their Stated Impression",
                "The Next Action They Will Take"
            ],
            "c": 2,
            "e": "A Comment Records What They Said. Their Longer-Term Behavior Remains Unknown.",
            "d": 2
        },
        {
            "q": "What Opening Rate Did That Sample Show?",
            "s": "You Opened Six Times In Twenty Observed Opportunities.",
            "o": [
                "Sixty Percent",
                "Thirty Percent",
                "Twenty Percent",
                "Six Percent"
            ],
            "c": 1,
            "e": "Six Divided By Twenty Is Thirty Percent. This Is A Sample Proportion.",
            "d": 2
        },
        {
            "q": "Why Could Their Impressions Differ?",
            "s": "Two Players Watched Different Parts Of A Session. One Saw Several Raises And The Other Saw Mostly Folds.",
            "o": [
                "Both Knew Every Hidden Holding",
                "They Observed Different Hands",
                "Your Private Cards Were Identical",
                "They Shared A Complete History"
            ],
            "c": 1,
            "e": "Different Samples Can Support Different Impressions. Neither Observer Saw The Full Session.",
            "d": 2
        },
        {
            "q": "What Is Still Unknown About That Call?",
            "s": "An Opponent Called Once After Seeing You Bluff.",
            "o": [
                "Whether The Bluff Caused It",
                "Whether A Hand Was Played",
                "Whether The Bluff Came Earlier",
                "Whether They Called"
            ],
            "c": 0,
            "e": "The Order Is Known. One Sequence Does Not Identify The Reason For Calling.",
            "d": 2
        },
        {
            "q": "Which Evidence Was Available?",
            "s": "You Want To Know What A Spectator Could Infer From A Live Replay With Hidden Hole Cards.",
            "o": [
                "Your Unshown Folded Cards",
                "Your Public Bet Sizes",
                "Your Intended Next Action",
                "Your Private Study Notes"
            ],
            "c": 1,
            "e": "Bet Sizes Are Public Actions. Hidden Information Is Unavailable In That Replay.",
            "d": 2
        },
        {
            "q": "How Should You Label The Belief?",
            "s": "You Believe The Table Sees You As Tight. Nobody Has Commented And You Have Not Checked What They Observed.",
            "o": [
                "A Verified Table Consensus",
                "A Hypothesis About Perception",
                "A Recorded Defense Statistic",
                "A Confirmed Opponent Strategy"
            ],
            "c": 1,
            "e": "The Belief Describes A Possible Impression. It Needs Evidence Before Being Treated As Shared.",
            "d": 2
        },
        {
            "q": "What Should You Avoid Assuming?",
            "s": "You Switch To A New Table With No Familiar Players Or Shared History.",
            "o": [
                "That New Players Are Present",
                "That Your Old Image Carried Over",
                "That The Hand History Changed",
                "That You Changed Tables"
            ],
            "c": 1,
            "e": "The New Group Lacked Access To The Earlier Sample. Prior Impressions May Not Transfer.",
            "d": 1
        },
        {
            "q": "How Many Hands Were Publicly Revealed To The Table?",
            "s": "A Hand Was Shown To The Whole Table And A Second Was Shared Privately With One Friend Afterward.",
            "o": [
                "Three Hands",
                "Zero Hands",
                "One Hand",
                "Two Hands"
            ],
            "c": 2,
            "e": "The Private Message Reached A Different Audience. Only The First Hand Was Public.",
            "d": 2
        },
        {
            "q": "Which Example Is Directly Supported As Memorable To Them?",
            "s": "Your Opponent Says They Remember A Big Bluff. You Also Made Several Unshown Value Bets.",
            "o": [
                "The Bluff They Mentioned",
                "The First Unseen Holding",
                "Every Hidden Value Bet",
                "Your Private Range Notes"
            ],
            "c": 0,
            "e": "They Specifically Mentioned The Bluff. You Cannot Infer Memory Of Hidden Cards.",
            "d": 2
        },
        {
            "q": "What Raise Rate Could Pat Observe While Seated?",
            "s": "You Raised Four Times In Ten Opportunities While Pat Was Present And Twice In Ten After Pat Left.",
            "o": [
                "Thirty Percent",
                "Twenty Percent",
                "Sixty Percent",
                "Forty Percent"
            ],
            "c": 3,
            "e": "Use Your Four Raises In The Ten Opportunities Pat Observed. The Later Hands Belong Outside That Window.",
            "d": 1
        },
        {
            "q": "What Information Did The Face-Down Folds Conceal?",
            "s": "A Rival Sees You Show Two Strong Hands. You Folded Several Weak Hands Face Down.",
            "o": [
                "The Order Of Your Actions",
                "The Exact Folded Cards",
                "The Fact That You Folded",
                "Your Seat At The Table"
            ],
            "c": 1,
            "e": "Folding Is Public. The Card Identities Remained Hidden.",
            "d": 1
        },
        {
            "q": "Which Task Meets That Goal?",
            "s": "A Friend Suggests A Conspicuous Bet Solely To Change How Strangers See You. You Want To Study Image Without Risking Chips.",
            "o": [
                "Make The Suggested Bet",
                "Pay To Enter Another Game",
                "Analyze A Saved Public Replay",
                "Call To Force A Showdown"
            ],
            "c": 2,
            "e": "A Replay Lets You Examine Visible Actions. It Requires No Additional Wager.",
            "d": 1
        },
        {
            "q": "Which Comparison Addresses The Question?",
            "s": "You Want To Test Whether Calls Against Your River Bets Increased After A Reveal.",
            "o": [
                "The Largest Pot Before The Reveal",
                "Your Win Count After The Reveal",
                "Matched Call Rates Before And After",
                "Total Session Length After Dinner"
            ],
            "c": 2,
            "e": "Use Comparable River Bets In Both Periods. A Difference Alone Cannot Prove The Reveal Caused It.",
            "d": 1
        },
        {
            "q": "What Changed In Observed Call Rate?",
            "s": "You Recorded Two Calls In Five Comparable Spots Before A Reveal And Three In Five Afterward.",
            "o": [
                "Up Twenty Percentage Points",
                "Unchanged At Forty Percent",
                "Up Ten Percentage Points",
                "Down Twenty Percentage Points"
            ],
            "c": 0,
            "e": "Two Of Five Is Forty Percent. Three Of Five Is Sixty Percent.",
            "d": 2
        },
        {
            "q": "Which Fact Should Challenge Your Impression?",
            "s": "You Think A Blind Folds Often Because You Look Tight, But Their Observed Defense Rate Is High.",
            "o": [
                "You Hoped For Folds",
                "Your Avatar Looked Calm",
                "You Felt Selective",
                "They Defended Frequently"
            ],
            "c": 3,
            "e": "Frequent Defense Conflicts With The Expectation Of Frequent Folds. Their Reason Is Still Unknown.",
            "d": 2
        },
        {
            "q": "How Many Hole Cards Did That Reveal Establish?",
            "s": "You Show One Hole Card After A Hand. The Other Stays Concealed.",
            "o": [
                "Two Cards",
                "Three Cards",
                "Zero Cards",
                "One Card"
            ],
            "c": 3,
            "e": "Only The Displayed Card Became Public. The Other Card Remains Uncertain.",
            "d": 2
        },
        {
            "q": "How Should That Example Count Toward Voluntary Entries?",
            "s": "You Want To Measure How Often You Voluntarily Entered Pots. Your Sample Includes A Forced Blind Followed By A Fold Without Extra Chips.",
            "o": [
                "Two Voluntary Entries",
                "One Voluntary Entry",
                "Zero Voluntary Entries",
                "A Voluntary Raise"
            ],
            "c": 2,
            "e": "The Blind Was Compulsory. The Player Added Nothing Voluntarily.",
            "d": 2
        },
        {
            "q": "What Information Is Missing From That Conclusion?",
            "s": "A Player Saw You Open Three Consecutive Times And Assumes The Fourth Hand Must Be Weak.",
            "o": [
                "The Fact That Raises Occurred",
                "The Fourth Hand's Cards",
                "The Order Of The First Three Hands",
                "The Earlier Open Count"
            ],
            "c": 1,
            "e": "A Streak Describes Earlier Actions. It Cannot Identify The Next Holding.",
            "d": 2
        },
        {
            "q": "Which Pair Of Records Supports That Comparison?",
            "s": "You Want To Compare Your Self-Image With Observable Behavior.",
            "o": [
                "Two Copies Of Your Estimate",
                "Two Unrelated Payout Totals",
                "Your Estimate And Logged Action Rate",
                "A Nickname And Profile Photo"
            ],
            "c": 2,
            "e": "Self-Assessment And Measured Actions Supply Two Distinct Views. Use A Common Period.",
            "d": 1
        },
        {
            "q": "What Limitation Should Accompany Their Impression?",
            "s": "A Spectator Saw A Highlight Reel Containing Only Bluffs.",
            "o": [
                "The Sample Excluded Other Lines",
                "The Cards Were Independently Dealt",
                "The Clip Included Every Decision",
                "The Session Contained Only Bluffs"
            ],
            "c": 0,
            "e": "The Editing Selected Bluffs. It Cannot Establish Their Share Of All Hands.",
            "d": 2
        },
        {
            "q": "Which Statement Stays Factual?",
            "s": "You Saw A Replay In Which An Opponent Folded To You Three Times. Their Thoughts Were Not Recorded.",
            "o": [
                "They Feared A Large Pot",
                "They Respected My Image",
                "They Folded Three Times",
                "They Regretted An Earlier Call"
            ],
            "c": 2,
            "e": "The Action Count Is Visible. The Motives Remain Hypotheses.",
            "d": 1
        },
        {
            "q": "How Should You Estimate What That Tablemate Saw?",
            "s": "A Tablemate Missed The First Half Of The Session. Your Notes Combine Both Halves.",
            "o": [
                "Replace Actions With Final Profit",
                "Use Only Hands Before Arrival",
                "Use The Entire Session Unchanged",
                "Restrict The Log To Their Attendance"
            ],
            "c": 3,
            "e": "Attendance Defines The Available Observations. Earlier Actions Were Outside That Window.",
            "d": 2
        },
        {
            "q": "What Share Of These Shown Hands Were Bluffs?",
            "s": "You Have Two Shown Bluffs And Six Shown Value Hands In A Sample.",
            "o": [
                "Three Quarters",
                "One Half",
                "One Third",
                "One Quarter"
            ],
            "c": 3,
            "e": "Two Out Of Eight Is One Quarter. Hidden Hands Are Outside This Calculation.",
            "d": 2
        },
        {
            "q": "Whose Stated Impression Is Known?",
            "s": "An Opponent Describes You As Passive But Then Leaves. Their Replacement Says Nothing.",
            "o": [
                "The Replacement's",
                "The Whole Table's",
                "Both Players'",
                "The Departing Player's"
            ],
            "c": 3,
            "e": "Only The Departing Player Commented. Do Not Transfer Their Opinion To The Replacement.",
            "d": 2
        },
        {
            "q": "What Should You Use For Each Observer?",
            "s": "You Compare How Frequently Two Rivals Saw You Raise. One Watched Forty Opportunities And Another Ten.",
            "o": [
                "Total Raises At Every Table",
                "Your Entire Lifetime Hand Count",
                "The Number Of Showdowns Won",
                "Raises Divided By Opportunities Seen"
            ],
            "c": 3,
            "e": "The Denominator Must Match Each Observer's Window. Raw Totals Ignore Exposure.",
            "d": 2
        },
        {
            "q": "Which Revision Reflects The Evidence?",
            "s": "You Want To Correct An Exaggerated Note Saying Everyone Thinks You Bluff. One Person Made That Claim.",
            "o": [
                "The Table Expects A Bluff",
                "My Bluff Rate Is Known",
                "One Player Said I Bluff",
                "All Opponents Agree"
            ],
            "c": 2,
            "e": "One Comment Supports One Attributed Statement. It Cannot Establish Consensus.",
            "d": 2
        },
        {
            "q": "Which Category Fits The Note?",
            "s": "Your Worksheet Separates Public Action, Private Intention And Inferred Image. You Write That You Hoped To Look Strong.",
            "o": [
                "Published Action Count",
                "Confirmed Table Opinion",
                "Observed Response",
                "Private Intention"
            ],
            "c": 3,
            "e": "The Hope Is Yours. It Does Not Establish What Others Perceived.",
            "d": 1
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
    const correctIndex = Object.hasOwn(BANK, gameId) && !['psy-001', 'psy-003', 'cash-020'].includes(gameId)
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
