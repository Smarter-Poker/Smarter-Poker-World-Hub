/**
 * Long form discovery guides for Poker Near Me, Home Games and Club Commander.
 * Each guide is a public /guides/<slug> page with a Quick Answer, steps, FAQ
 * and Article schema. Titles stay at or under 44 characters.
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

export const DISCOVERY_GUIDES = {
  'how-to-find-poker-rooms-near-you': guide({
    slug: 'how-to-find-poker-rooms-near-you',
    canonical: '/guides/how-to-find-poker-rooms-near-you',
    parentLabel: 'Poker Near Me',
    parentHref: '/features/poker-near-me',
    eyebrow: 'Poker Near Me Guide',
    title: 'How To Find Poker Rooms Near You',
    heading: 'How To Find Poker Rooms Near You',
    description:
      'Find Live Poker Rooms Near You By State And City, Read Published Stakes And Hours, Then Call The Room Before You Travel.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Find%20Poker%20Rooms%20Near%20You',
    quickAnswer:
      'To Find Poker Rooms Near You, Open The Smarter.Poker Poker Near Me Directory, Choose Your State And City, And Read Each Real Venue Listing For Games, Stakes, Hours And A Phone Number. City Pages List Only Rooms The Directory Actually Holds. A Listing Is Not Proof A Table Is Running Tonight, So Call The Room Before You Drive.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Poker Near Me',
        bestFor: 'Best Free Directory Of Real US Poker Rooms',
        verdict:
          'Server Rendered State And City Pages List Real Card Rooms From The Live Directory, With Venue Profiles, Published Stakes And Tournament Times.',
        pros: [
          'City Pages Appear Only When The Directory Holds A Real Venue',
          'Directory, Schedules And Map Are Free To Browse',
          'Links Straight Into Venue Profiles And Club Commander Waitlists Where A Room Uses Them',
        ],
        cons: ['A Published Listing Is Not A Live Table Count Unless The Room Reports One'],
      },
      {
        rank: 2,
        name: 'Call The Room',
        bestFor: 'Confirming Tonight Before You Travel',
        verdict:
          'Ask How Many Tables Of Your Game Are Open, How Many Names Are Ahead Of You, And Whether A Must Move Game Is Running.',
        pros: ['The Floor Knows What Is Running Now', 'Most Rooms Can Add You To The List On The Same Call'],
        cons: ['You Still Need The Phone Number From A Directory First'],
      },
      {
        rank: 3,
        name: 'A Single Room App',
        bestFor: 'Rooms That Already Use That App',
        verdict:
          'Some Apps List Only The Rooms On Their Own System. A Room Missing From One App May Still Be Open.',
        pros: ['Useful If Your Local Room Publishes There'],
        cons: ['Incomplete National Coverage', 'You Can Miss Nearby Rooms That Use Another System'],
      },
    ],
    matrixColumns: ['Step', 'What To Check', 'Where To Do It'],
    matrixRows: [
      ['Pick A Place', 'State And City With Real Listings', 'Poker Near Me State And City Directory'],
      ['Open A Room', 'Games, Stakes, Hours, Phone', 'Venue Profile'],
      ['Confirm Tonight', 'Open Tables And Waitlist Length', 'Call The Room'],
      ['Get There', 'Directions And Arrival Notes', 'Venue Profile And Maps'],
    ],
    howToVet: [
      'Start With The State And City Directory So You See Every Listed Room, Not Only Rooms That Bought An Ad.',
      'Open Each Venue Profile And Read The Games And Stakes The Room Published. Dollar Stakes Such As $1/$3 Or $2/$5 Are The Ones To Compare.',
      'Treat Hours And Tournament Times As Published Facts That Can Change. Call Before You Travel.',
      'If You Need A Live Waitlist, Check Whether The Room Runs Club Commander And Join From Your Phone.',
    ],
    faqs: [
      {
        q: 'How Do I Find Poker Games Near Me?',
        a: 'Open Poker Near Me, Browse By State And City, Then Open A Venue Profile. Call The Room To Confirm What Is Running Tonight.',
      },
      {
        q: 'Are The City Pages Made From Real Rooms?',
        a: 'Yes. A City Page Lists Only Venues The Live Directory Holds For That City. Smarter.Poker Does Not Invent Rooms.',
      },
      {
        q: 'Is Poker Near Me Free?',
        a: 'Yes. The Directory, Schedules And Map Are Free. Trip Tools Need VIP Or A 24 Hour Pass For 25 Diamonds.',
      },
      {
        q: 'What If A Room Has No Stake List?',
        a: 'The Listing Says The Stakes Are Not On File. Call The Room. The Directory Does Not Guess.',
      },
      {
        q: 'Can I Find Tournaments Near Me The Same Way?',
        a: 'Yes. Daily Tournament Pages And Venue Profiles Show Published Start Times And Buy Ins Where The Room Or Series Lists Them.',
      },
      {
        q: 'Where Do I Start If I Do Not Know The City Slug?',
        a: 'Open https://smarter.poker/hub/poker-near-me/in And Choose The State, Then The City.',
      },
    ],
    primaryCta: { label: 'Browse Rooms By State And City', href: '/hub/poker-near-me/in' },
    secondaryCta: { label: 'Open Poker Near Me', href: '/features/poker-near-me' },
    relatedLinks: [
      { label: 'Best Ways To Find Poker Rooms', href: '/guides/best-ways-to-find-poker-rooms' },
      { label: 'How To Find Cash Games Near Me', href: '/guides/how-to-find-cash-games-near-me' },
      { label: 'Is A Poker Room Open Tonight', href: '/guides/is-a-poker-room-open-tonight' },
      { label: 'Poker Near Me Feature Page', href: '/features/poker-near-me' },
    ],
  }),

  'best-ways-to-find-poker-rooms': guide({
    slug: 'best-ways-to-find-poker-rooms',
    canonical: '/guides/best-ways-to-find-poker-rooms',
    parentLabel: 'Poker Near Me',
    parentHref: '/features/poker-near-me',
    eyebrow: 'Poker Near Me Guide',
    title: 'Best Ways To Find Poker Rooms',
    heading: 'Best Ways To Find Poker Rooms Near You',
    description:
      'Compare The Best Ways To Find Poker Rooms Near You: A Full Directory, A Phone Call, And Single Room Apps.',
    ogImage: 'https://smarter.poker/api/og/compare?title=Best%20Ways%20To%20Find%20Poker%20Rooms',
    quickAnswer:
      'The Best Way To Find Poker Rooms Near You Is To Start With A Directory That Lists Real Venues By State And City, Then Confirm Tonight By Phone. Smarter.Poker Poker Near Me Publishes Those City Pages From The Live Directory. A Single Room App Helps Only If Your Local Room Uses It. Never Treat A Missing Listing As Proof The Room Is Closed.',
    rankedOptions: [
      {
        rank: 1,
        name: 'State And City Directory',
        bestFor: 'Seeing Every Listed Room Near You',
        verdict:
          'Smarter.Poker Publishes Crawlable State And City Pages From Real Venue Rows, So You Can Compare Nearby Rooms Before You Leave.',
        pros: ['National Coverage From One Directory', 'Venue Profiles With Published Facts'],
        cons: ['Live Table Counts Appear Only When A Room Reports Them'],
      },
      {
        rank: 2,
        name: 'Phone The Floor',
        bestFor: 'A Same Night Answer',
        verdict: 'The Floor Can Tell You Open Tables, Waitlist Length And Must Move Games.',
        pros: ['Current As Of The Call'],
        cons: ['You Need The Number First'],
      },
      {
        rank: 3,
        name: 'Ask Local Players',
        bestFor: 'Room Culture And Peak Hours',
        verdict: 'Players Know Which Games Run On Which Nights, But Memory Is Not A Schedule.',
        pros: ['Useful Color On The Room'],
        cons: ['Not A Substitute For The Published Listing And A Call'],
      },
    ],
    matrixColumns: ['Method', 'Best Use', 'Limit'],
    matrixRows: [
      ['Poker Near Me Directory', 'Find Real Rooms By City', 'Not A Live Count Unless Reported'],
      ['Call The Room', 'Confirm Tonight', 'Needs The Phone Number'],
      ['Single Room App', 'Rooms On That System', 'Misses Other Rooms'],
    ],
    howToVet: [
      'Prefer A Directory That Shows Its Venue Count And Last Check Date.',
      'Open More Than One Nearby Room Before You Choose, Especially For $2/$5 And Higher.',
      'Call The Room You Plan To Visit.',
      'Save The Venue Page So You Can Recheck Hours Later.',
    ],
    faqs: [
      { q: 'What Is The Best Way To Find Poker Rooms Near Me?', a: 'Use A Directory Of Real Venues By State And City, Then Call The Room You Choose.' },
      { q: 'Does Smarter.Poker Invent City Pages?', a: 'No. City Pages Come From Real Directory Rows Only.' },
      { q: 'Should I Trust A Map Pin Alone?', a: 'Use The Pin To Get There, Then Confirm Hours And Games On The Venue Page And By Phone.' },
      { q: 'Can I Compare Two Rooms?', a: 'Yes. Open Both Venue Profiles And Compare Published Games, Stakes And Hours.' },
      { q: 'Are Home Games Listed In Poker Near Me?', a: 'Home Games Have Their Own Directory At /hub/home-games. Poker Near Me Focuses On Public Poker Rooms.' },
      { q: 'Where Is The Feature Overview?', a: 'Read https://smarter.poker/features/poker-near-me.' },
    ],
    primaryCta: { label: 'Open The City Directory', href: '/hub/poker-near-me/in' },
    secondaryCta: { label: 'Poker Near Me Overview', href: '/features/poker-near-me' },
    relatedLinks: [
      { label: 'How To Find Poker Rooms Near You', href: '/guides/how-to-find-poker-rooms-near-you' },
      { label: 'How To Find Cash Games Near Me', href: '/guides/how-to-find-cash-games-near-me' },
      { label: 'Venue Directory', href: '/hub/poker-near-me/venues' },
    ],
  }),

  'how-to-find-cash-games-near-me': guide({
    slug: 'how-to-find-cash-games-near-me',
    canonical: '/guides/how-to-find-cash-games-near-me',
    parentLabel: 'Poker Near Me',
    parentHref: '/features/poker-near-me',
    eyebrow: 'Poker Near Me Guide',
    title: 'How To Find Cash Games Near Me',
    heading: 'How To Find Cash Games Near Me',
    description:
      'Find Live Cash Games Near You By Reading Published Stakes Such As $1/$3 And $2/$5, Then Calling The Room.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Find%20Cash%20Games%20Near%20Me',
    quickAnswer:
      'To Find Cash Games Near You, Open Poker Near Me, Choose Your City, And Read The Cash Stakes Each Room Publishes In Dollars, Such As $1/$2, $1/$3 Or $2/$5. A Stake List Means The Room Spreads That Game. It Does Not Mean A Table Is Open This Minute. Call And Ask How Many Tables Of Your Game Are Running And How Long The List Is.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Venue Profiles With Published Stakes',
        bestFor: 'Comparing Nearby Cash Games',
        verdict: 'Smarter.Poker Venue Pages Show The Cash Stakes On File For Each Real Room.',
        pros: ['Dollar Stakes Are Easy To Compare', 'City Pages Group Nearby Rooms'],
        cons: ['Some Rooms Do Not Publish Stakes'],
      },
      {
        rank: 2,
        name: 'Cash Games Tab',
        bestFor: 'Seeing Listed Cash Games In One Place',
        verdict: 'The Live Games Surface Collects Cash Games Rooms Have Published.',
        pros: ['Faster Scan Across Rooms'],
        cons: ['Still Needs A Call For Tonight'],
      },
      {
        rank: 3,
        name: 'Walk In Without Checking',
        bestFor: 'Never',
        verdict: 'A Closed Game Or A Long List Wastes The Trip.',
        pros: [],
        cons: ['No Stake Check', 'No Waitlist Check'],
      },
    ],
    matrixColumns: ['Question', 'Where To Look', 'What To Do Next'],
    matrixRows: [
      ['Which Rooms Spread My Game?', 'City Page And Venue Profile', 'Shortlist Two Rooms'],
      ['What Are The Stakes?', 'Published Dollar Stakes', 'Pick The Game You Want'],
      ['Is A Table Open Now?', 'Call The Room', 'Join The List If Needed'],
    ],
    howToVet: [
      'Filter Nearby Rooms By The Game You Play, Such As No Limit Holdem Or Pot Limit Omaha.',
      'Compare Dollar Stakes, Not Guesswork.',
      'Ask The Floor For Open Tables And Names Ahead Of You.',
      'If The Room Runs Club Commander, Join The Waitlist From Your Phone.',
    ],
    faqs: [
      { q: 'How Do I Find Cash Games Near Me?', a: 'Open Your City Page In Poker Near Me, Read Published Stakes, Then Call The Room.' },
      { q: 'What Do $1/$3 And $2/$5 Mean?', a: 'They Are The Small Blind And Big Blind In Dollars For That Cash Game.' },
      { q: 'Does A Stake List Mean A Table Is Open?', a: 'No. It Means The Room Spreads That Game. Call For Tonight.' },
      { q: 'Can I Join A Waitlist Before I Arrive?', a: 'Where A Room Runs Club Commander, Players Can Join The List From A Phone.' },
      { q: 'What If Stakes Are Missing?', a: 'Call The Room. The Directory Does Not Invent Stakes.' },
      { q: 'Where Do I Browse Rooms?', a: 'Start At https://smarter.poker/hub/poker-near-me/in.' },
    ],
    primaryCta: { label: 'See Cash Games Near Me', href: '/hub/poker-near-me/live-games' },
    secondaryCta: { label: 'Poker Near Me Overview', href: '/features/poker-near-me' },
    relatedLinks: [
      { label: 'How To Find Poker Rooms Near You', href: '/guides/how-to-find-poker-rooms-near-you' },
      { label: 'Is A Poker Room Open Tonight', href: '/guides/is-a-poker-room-open-tonight' },
      { label: 'Live Games', href: '/hub/poker-near-me/live-games' },
    ],
  }),

  'is-a-poker-room-open-tonight': guide({
    slug: 'is-a-poker-room-open-tonight',
    canonical: '/guides/is-a-poker-room-open-tonight',
    parentLabel: 'Poker Near Me',
    parentHref: '/features/poker-near-me',
    eyebrow: 'Poker Near Me Guide',
    title: 'Is A Poker Room Open Tonight',
    heading: 'How To Tell If A Poker Room Is Open Tonight',
    description:
      'Check Published Hours, Then Call The Poker Room Before You Travel. A Directory Listing Is Not A Live Open Sign.',
    ogImage: 'https://smarter.poker/api/og/compare?title=Is%20A%20Poker%20Room%20Open%20Tonight',
    quickAnswer:
      'To Tell If A Poker Room Is Open Tonight, Read The Hours On The Smarter.Poker Venue Page, Then Call The Room. A Listing Means The Room Is In The Directory. It Does Not Mean A Cash Table Is Running Right Now. Ask How Many Tables Of Your Game Are Open And How Many Names Are Ahead Of You.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Venue Hours Plus A Phone Call',
        bestFor: 'A Same Night Decision',
        verdict: 'Published Hours Tell You The Planned Window. The Floor Tells You What Is Running Now.',
        pros: ['Uses Real Listing Data', 'Confirms Tonight'],
        cons: ['Hours Can Change On Holidays'],
      },
      {
        rank: 2,
        name: 'Club Commander Waitlist',
        bestFor: 'Rooms That Publish A Live List',
        verdict: 'If The Room Runs Club Commander, The Waitlist Shows Current Demand.',
        pros: ['You Can Join Before You Arrive'],
        cons: ['Only Rooms That Use Club Commander'],
      },
      {
        rank: 3,
        name: 'Guessing From A Map',
        bestFor: 'Never',
        verdict: 'A Pin Does Not Say Whether The Room Is Open.',
        pros: [],
        cons: ['Wastes The Trip'],
      },
    ],
    matrixColumns: ['Signal', 'What It Means', 'What It Does Not Mean'],
    matrixRows: [
      ['Venue Listing', 'The Room Is In The Directory', 'A Table Is Open Now'],
      ['Published Hours', 'The Planned Open Window', 'A Guarantee For Tonight'],
      ['Phone Call', 'What The Floor Sees Now', 'Tomorrow Night'],
    ],
    howToVet: [
      'Open The Venue Profile And Read Hours.',
      'Read Published Games And Stakes.',
      'Call And Ask About Your Game.',
      'If The List Is Long, Ask About Nearby Rooms On The Same City Page.',
    ],
    faqs: [
      { q: 'Is A Listed Poker Room Open Tonight?', a: 'Not Necessarily. Read The Hours, Then Call The Room.' },
      { q: 'Why Does The Directory Not Show A Live Count?', a: 'A Live Count Needs A Qualified Report From That Room. Without One, The Count Stays Unavailable.' },
      { q: 'What Should I Ask On The Call?', a: 'Ask How Many Tables Of Your Game Are Open, How Many Names Are Ahead Of You, And Whether A Must Move Game Is Running.' },
      { q: 'Can I Check More Than One Room?', a: 'Yes. Open The City Page And Compare Nearby Venue Profiles.' },
      { q: 'Do Tournament Times Work The Same Way?', a: 'Yes. Published Start Times Can Change. Confirm With The Room Or Series.' },
      { q: 'Where Is The Directory?', a: 'https://smarter.poker/features/poker-near-me And https://smarter.poker/hub/poker-near-me/in.' },
    ],
    primaryCta: { label: 'Find Rooms By City', href: '/hub/poker-near-me/in' },
    secondaryCta: { label: 'Poker Near Me Overview', href: '/features/poker-near-me' },
    relatedLinks: [
      { label: 'How To Find Poker Rooms Near You', href: '/guides/how-to-find-poker-rooms-near-you' },
      { label: 'How To Find Cash Games Near Me', href: '/guides/how-to-find-cash-games-near-me' },
    ],
  }),

  'how-to-host-a-home-poker-game': guide({
    slug: 'how-to-host-a-home-poker-game',
    canonical: '/guides/how-to-host-a-home-poker-game',
    parentLabel: 'Home Games',
    parentHref: '/features/home-poker-games',
    eyebrow: 'Home Games Guide',
    title: 'How To Host A Home Poker Game',
    heading: 'How To Host A Home Poker Game',
    description:
      'Host A Home Poker Game With A Public Listing, Clear House Rules, A Seat List And A Clock. Exact Addresses Stay Private Until A Seat Is Confirmed.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Host%20A%20Home%20Poker%20Game',
    quickAnswer:
      'To Host A Home Poker Game On Smarter.Poker, Publish A Listing With The Stakes, Schedule And House Rules, Review Seat Requests, And Share The Exact Address Only After You Confirm A Player. Use The Roster, Waitlist And Tournament Clock On Game Night. Listing A Game Costs The Host $1 A Month For 3 Months, Then $29 A Month. No Buy-In Necessary.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Home Games',
        bestFor: 'A Public Listing And Host Tools',
        verdict: 'Players Find The Game By City And State. Hosts Manage Seats, The Waitlist And The Clock In A Browser.',
        pros: ['Free For Players To Join', 'Address Stays Private Until A Seat Is Confirmed'],
        cons: ['A Recurring Multi Table Club May Later Want Club Commander'],
      },
      {
        rank: 2,
        name: 'Group Text Only',
        bestFor: 'A Closed Friend Game',
        verdict: 'Works For A Fixed Group, But Seat Changes And Waitlists Get Messy.',
        pros: ['No New Listing'],
        cons: ['Hard For New Players To Find', 'No Public House Rules Page'],
      },
      {
        rank: 3,
        name: 'Club Commander Home Game Plan',
        bestFor: 'A Recurring Club With More Tables',
        verdict: 'Paid Room Software After A $1 First Month, With Waitlists And Displays.',
        pros: ['Floor Tools For A Growing Club'],
        cons: ['More Than A Casual Home Game Needs'],
      },
    ],
    matrixColumns: ['Host Task', 'What Good Looks Like', 'Smarter.Poker Tool'],
    matrixRows: [
      ['Publish The Game', 'Stakes, Time, House Rules', 'Home Games Listing'],
      ['Fill Seats', 'Requests And A Waitlist', 'Host Roster'],
      ['Run The Night', 'Clock And Check In', 'Tournament Clock'],
    ],
    howToVet: [
      'Write House Rules Before Card One: Late Arrival, Rebuys And Showdown Order.',
      'Set A Reply Deadline And Keep A Waitlist In Order.',
      'Keep The Exact Address Private Until You Confirm The Player.',
      'Do Not Take A Rake Or Seat Fee. Read Local Law. This Is Not Legal Advice.',
    ],
    faqs: [
      { q: 'How Do I Host A Home Poker Game?', a: 'Publish A Listing, Review Seat Requests, And Run The Night With The Roster And Clock.' },
      { q: 'What Does Hosting Cost?', a: 'Joining Is Free. Hosts Pay $1 A Month For 3 Months, Then $29 A Month To List A Game. No Buy-In Necessary.' },
      { q: 'Do Players See My Address?', a: 'Exact Addresses Stay Private. The Host Shares The Location After A Seat Request Is Confirmed.' },
      { q: 'What Does The Verified Host Badge Mean?', a: 'The Host Confirmed A Phone Number. It Is Not An Identity Check.' },
      { q: 'When Should I Use Club Commander?', a: 'When A Recurring Club Needs Paid Room Software, Waitlists And TV Displays Across More Tables.' },
      { q: 'Where Is The Host Guide?', a: 'https://smarter.poker/hub/home-games/host-guide And https://smarter.poker/features/home-poker-games.' },
    ],
    primaryCta: { label: 'Open Home Games', href: '/hub/home-games' },
    secondaryCta: { label: 'Home Game Host Guide', href: '/hub/home-games/host-guide' },
    relatedLinks: [
      { label: 'How To Find Home Poker Games', href: '/guides/how-to-find-home-poker-games' },
      { label: 'How To Run A Poker Home Game League', href: '/guides/how-to-run-a-poker-home-game-league' },
      { label: 'Home Games Feature Page', href: '/features/home-poker-games' },
    ],
  }),

  'how-to-find-home-poker-games': guide({
    slug: 'how-to-find-home-poker-games',
    canonical: '/guides/how-to-find-home-poker-games',
    parentLabel: 'Home Games',
    parentHref: '/features/home-poker-games',
    eyebrow: 'Home Games Guide',
    title: 'How To Find Home Poker Games',
    heading: 'How To Find Home Poker Games Near You',
    description:
      'Find Home Poker Games By City And State, Read Stakes And House Rules, And Ask For A Seat.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Find%20Home%20Poker%20Games',
    quickAnswer:
      'To Find Home Poker Games Near You, Open The Smarter.Poker Home Games Directory, Search By City Or State, And Read Each Listing For Stakes, Format, Schedule And House Rules. Ask For A Seat And Wait For The Host. Exact Addresses Stay Private Until The Host Confirms You. Joining Is Free. No Buy-In Necessary.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Smarter.Poker Home Games Directory',
        bestFor: 'Finding A Published Local Game',
        verdict: 'Listings Are Searchable By State And City, With Host Details And Seat Requests.',
        pros: ['Free To Browse And Join', 'House Rules Are On The Listing'],
        cons: ['A New City May Have Few Published Games'],
      },
      {
        rank: 2,
        name: 'Ask Players You Already Know',
        bestFor: 'A Private Invite',
        verdict: 'A Personal Invite Is Fine. Still Read The House Rules Before You Go.',
        pros: ['You Know The Host'],
        cons: ['Harder For New Players In Town'],
      },
      {
        rank: 3,
        name: 'Walk Into An Unknown Game',
        bestFor: 'Never',
        verdict: 'Meet In A Way You Are Comfortable With And Talk To The Host First.',
        pros: [],
        cons: ['No Listing, No Rules, No Seat Confirmation'],
      },
    ],
    matrixColumns: ['Step', 'What To Read', 'Why'],
    matrixRows: [
      ['Search', 'City And State', 'Find Published Games'],
      ['Read', 'Stakes, Rules, Schedule', 'Know The Game Before You Ask'],
      ['Ask', 'Seat Request', 'The Host Confirms You'],
    ],
    howToVet: [
      'Read The Full Listing Before You Request A Seat.',
      'Look For The Verified Host Badge, Then Still Talk To The Host.',
      'Bring A Friend To A New Game If You Want Company.',
      'Confirm The Start Time On The Day Of The Game.',
    ],
    faqs: [
      { q: 'How Do I Find Home Poker Games Near Me?', a: 'Open The Home Games Directory And Search By City Or State.' },
      { q: 'Is Joining Free?', a: 'Yes. Joining Is Free. No Buy-In Necessary On Smarter.Poker.' },
      { q: 'When Do I Get The Address?', a: 'After The Host Confirms Your Seat.' },
      { q: 'What If No Game Is Listed In My City?', a: 'Check Nearby Cities, Save A Search, Or Host Your Own Game.' },
      { q: 'Are Home Games The Same As Casino Rooms?', a: 'No. Public Rooms Are In Poker Near Me. Private Hosted Games Are In Home Games.' },
      { q: 'Where Is The Feature Page?', a: 'https://smarter.poker/features/home-poker-games.' },
    ],
    primaryCta: { label: 'Find Home Games', href: '/hub/home-games' },
    secondaryCta: { label: 'Home Games By State', href: '/hub/home-games/in' },
    relatedLinks: [
      { label: 'How To Host A Home Poker Game', href: '/guides/how-to-host-a-home-poker-game' },
      { label: 'Home Games Feature Page', href: '/features/home-poker-games' },
    ],
  }),

  'how-to-manage-a-poker-club': guide({
    slug: 'how-to-manage-a-poker-club',
    canonical: '/guides/how-to-manage-a-poker-club',
    parentLabel: 'Club Commander',
    parentHref: '/features/club-commander',
    eyebrow: 'Club Commander Guide',
    title: 'How To Manage A Poker Club',
    heading: 'How To Manage A Poker Club',
    description:
      'Manage A Poker Club With Waitlists, Tournament Clocks, TV Displays And Seat Texts In A Browser.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Manage%20A%20Poker%20Club',
    quickAnswer:
      'To Manage A Poker Club, Put The Waitlist, Tables And Tournament Clock In One System The Floor Can Run From A Tablet. Club Commander Is Smarter.Poker Room Software For That Job. Players Join Free From A Phone. Rooms Pay Home Game $29, Charity $199 Or Club $299 A Month After A $1 First Month.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Club Commander',
        bestFor: 'A Browser Based Club Floor',
        verdict: 'Waitlists, Clocks, Displays And Seat Texts Run In A Browser With No Proprietary Server.',
        pros: ['Players Join Free', 'First Month $1'],
        cons: ['TV Displays Come With Charity And Club Plans'],
      },
      {
        rank: 2,
        name: 'Paper List And A Standalone Clock',
        bestFor: 'A One Night Charity Event',
        verdict: 'Works Once. Recurring Clubs Lose Names, Seats And Clock Sync.',
        pros: ['No Setup'],
        cons: ['No Remote Join', 'No Shared Floor View'],
      },
      {
        rank: 3,
        name: 'A Quoted Legacy System',
        bestFor: 'Rooms Already Locked Into That Vendor',
        verdict: 'Compare Price, Hardware And Whether Players Can See The List.',
        pros: ['Familiar To Some Floors'],
        cons: ['Quote Based Pricing', 'Hardware Lock In On Some Systems'],
      },
    ],
    matrixColumns: ['Club Job', 'Floor Need', 'Club Commander'],
    matrixRows: [
      ['Waitlist', 'Players Join And Get Called', 'Phone, Kiosk Or Desk'],
      ['Cash Tables', 'Open And Close Tables', 'Floor Map'],
      ['Tournaments', 'Clock, Levels, Payouts', 'Tournament Clock'],
    ],
    howToVet: [
      'Write Down How Players Join The List Today.',
      'Count Tables And Whether You Need A TV Display.',
      'Start The $1 First Month And Add Games, Stakes And Tables.',
      'Publish The Live List To Your Venue Page So Players Can Find You.',
    ],
    faqs: [
      { q: 'How Do I Manage A Poker Club?', a: 'Run The Waitlist, Tables And Clock In One Browser System. Club Commander Is Built For That Floor.' },
      { q: 'How Much Does Club Commander Cost?', a: 'Home Game $29, Charity $199, Club $299 A Month. First Month $1. Players Use It Free.' },
      { q: 'Do Players Pay To Join A List?', a: 'No. Players Use Club Commander Free.' },
      { q: 'Can I Run Tournaments?', a: 'Yes. Set Blind Levels, Breaks And Payouts, With Sound When The Level Changes.' },
      { q: 'Do I Need Special Hardware?', a: 'No. A Browser On A Tablet Or Smart TV Is Enough. Displays Come With Charity And Club Plans.' },
      { q: 'Where Is The Software Hub?', a: 'https://smarter.poker/club-commander And https://smarter.poker/features/club-commander.' },
    ],
    primaryCta: { label: 'Open Club Commander', href: '/club-commander' },
    secondaryCta: { label: 'Club Commander Feature Page', href: '/features/club-commander' },
    relatedLinks: [
      { label: 'How To Run A Private Poker Club', href: '/guides/how-to-run-a-private-poker-club' },
      { label: 'Waitlist Software', href: '/club-commander/waitlist-software' },
    ],
  }),

  'how-to-run-a-private-poker-club': guide({
    slug: 'how-to-run-a-private-poker-club',
    canonical: '/guides/how-to-run-a-private-poker-club',
    parentLabel: 'Club Commander',
    parentHref: '/features/club-commander',
    eyebrow: 'Club Commander Guide',
    title: 'How To Run A Private Poker Club',
    heading: 'How To Run A Private Poker Club',
    description:
      'Run A Private Poker Club With Member Waitlists, Recurring Games, A Clock And Clear House Rules.',
    ogImage: 'https://smarter.poker/api/og/compare?title=How%20To%20Run%20A%20Private%20Poker%20Club',
    quickAnswer:
      'To Run A Private Poker Club, Publish How Members Join, Keep A Waitlist, Seat Players In Order, And Run Recurring Games On A Clock. A Small Hosted Game Can Start In Home Games. A Club That Needs Waitlists, Texts And Displays Uses Club Commander, Starting At $1 For The First Month.',
    rankedOptions: [
      {
        rank: 1,
        name: 'Home Games For A Small Hosted Club',
        bestFor: 'A Free Recurring Home Game',
        verdict: 'Publish The Listing, Manage Seats And Use The Clock At No Listing Fee.',
        pros: ['Free', 'Players Can Find The Game'],
        cons: ['Not A Full Card Room Floor'],
      },
      {
        rank: 2,
        name: 'Club Commander',
        bestFor: 'A Private Club With A Floor',
        verdict: 'Waitlists, Texts, Clocks And Displays For A Room Or Growing Club.',
        pros: ['Players Join Free', 'Browser Based'],
        cons: ['Paid After The $1 First Month'],
      },
      {
        rank: 3,
        name: 'Chat Thread Only',
        bestFor: 'A Closed Friend Group',
        verdict: 'Fine Until The Club Grows Past One Table.',
        pros: ['Simple'],
        cons: ['No Public Listing', 'No Ordered Waitlist'],
      },
    ],
    matrixColumns: ['Club Size', 'Start Here', 'Upgrade When'],
    matrixRows: [
      ['One Home Table', 'Home Games Listing', 'You Need Floor Displays'],
      ['Private Club', 'Club Commander Home Game Plan', 'You Add Charity Or Club Features'],
      ['Card Room', 'Club Commander Club Plan', 'You Need Full Floor Tools'],
    ],
    howToVet: [
      'Decide Whether The Club Is A Hosted Home Game Or A Room With A Floor.',
      'Publish House Rules And How Members Join.',
      'Use A Waitlist Instead Of A Chat Scramble.',
      'Read Local Law Before You Charge Any Fee. This Is Not Legal Advice.',
    ],
    faqs: [
      { q: 'How Do I Run A Private Poker Club?', a: 'Publish How Members Join, Keep A Waitlist, And Run Games On A Clock. Start In Home Games Or Use Club Commander For A Floor.' },
      { q: 'Is A Private Club The Same As Poker Arena?', a: 'No. Poker Arena Is Online Club Play. Club Commander And Home Games Are For Live Games And Rooms.' },
      { q: 'Can Members Join From A Phone?', a: 'Yes. Home Games Seat Requests And Club Commander Waitlists Both Work From A Phone.' },
      { q: 'What Does Club Commander Cost?', a: 'Home Game $29, Charity $199, Club $299 A Month After A $1 First Month.' },
      { q: 'What Does It Cost To Start?', a: 'A Home Game Listing Is $1 A Month For 3 Months, Then $29 A Month. Players Join Free. No Buy-In Necessary.' },
      { q: 'Where Do I Read More?', a: 'https://smarter.poker/features/club-commander And https://smarter.poker/features/home-poker-games.' },
    ],
    primaryCta: { label: 'Open Club Commander', href: '/club-commander' },
    secondaryCta: { label: 'Open Home Games', href: '/hub/home-games' },
    relatedLinks: [
      { label: 'How To Manage A Poker Club', href: '/guides/how-to-manage-a-poker-club' },
      { label: 'How To Host A Home Poker Game', href: '/guides/how-to-host-a-home-poker-game' },
    ],
  }),
};

export const DISCOVERY_GUIDE_LIST = Object.values(DISCOVERY_GUIDES);

export function getDiscoveryGuide(slug) {
  return DISCOVERY_GUIDES[slug] || null;
}
