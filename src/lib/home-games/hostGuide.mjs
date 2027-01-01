// The public Home Games host guide (/hub/home-games/host-guide), 2026-12-18.
// Plain answers to the questions hosts ask before their first game, kept in
// one place so the page, its FAQ structured data and the test read the same
// words. Nothing here is legal advice; the law section says so.
export const HOST_GUIDE_PATH = '/hub/home-games/host-guide';
export const HOST_GUIDE_TITLE = 'Home Game Host Guide';
export const HOST_GUIDE_DESCRIPTION = 'How To Host A Home Poker Game On Smarter.Poker: Setting Up Your Group, Seats And Alerts, House Rules, The No-Rake Rule, Verified Host And Game-Night Safety.';

export const HOST_GUIDE_SECTIONS = Object.freeze([
  { id: 'start', heading: 'Start Your Group', points: [
    'Create Your Group, Choose Your Usual Game And Stakes, And Accept The Home Game Host Terms.',
    'Keep It Private And Invite Players With A Link, Or List It In Poker Near Me So Nearby Players Can Ask To Join.',
    'Public Listings Need A Verified Phone Number. Players Then See A Verified Host Badge. Your Number Is Never Shown.',
  ] },
  { id: 'seats', heading: 'Seats, Replies And The Waiting List', points: [
    'Schedule A Game And Players Reply Coming, Maybe Or Not Coming, Then Lock Up A Numbered Seat.',
    'When The Table Is Full, New Players Join The Waiting List And Are Offered A Seat In Order When One Opens.',
    'On Game Night You Mark Players Here, Move Seats And Open A Second Table From The Game Desk. It Keeps Working Without A Signal And Sends Your Changes When You Reconnect.',
  ] },
  { id: 'alerts', heading: 'Alerts', points: [
    'Players Get Push Alerts For Confirmations, Seat Offers, Changes And Cancellations.',
    'A Player With No Working Device Gets An Email For Urgent Changes Only, Such As A Cancellation.',
    'Each Player Gets At Most Six Non-Urgent Alerts A Day Across All Their Groups, So They Keep Alerts On.',
  ] },
  { id: 'rules', heading: 'House Rules', points: [
    'Write Your House Rules Once. They Are Pinned On Your Schedule And Shown When A Player Reserves A Seat.',
    'Cover Buy-Ins, Rebuys, Start Time, Late Arrivals, Guests And Conduct. Clear Rules Prevent Most Disputes.',
  ] },
  { id: 'money', heading: 'The No-Rake Rule', points: [
    'You May Not Take A Rake, House Cut, Seat Fee, Time Charge Or Any Other Payment For Hosting.',
    'Every Chip In Play Belongs To The Players. Smarter.Poker Never Holds, Collects Or Settles Money For Home Games.',
    'Listings That Offer A Rake Or Fee Are Refused Automatically.',
  ] },
  { id: 'law', heading: 'Follow Local Law', points: [
    'Home Game Laws Differ By State And City. You Are Responsible For Knowing The Law Where You Host.',
    'Every Player Must Be At Least 21, Or The Legal Age For Poker Where You Play, Whichever Is Higher.',
    'This Guide Is General Information, Not Legal Advice.',
  ] },
  { id: 'safety', heading: 'Game-Night Safety', points: [
    'Maps Show Only A General Location. Players Contact You Directly For The Address, Even After Approval.',
    'Players Can Share The Game Time And General Area With Someone They Trust, And Can Report A Problem During The Night Straight To Our Safety Team.',
    'If Someone Looks Underage, Flag Them From Your Member List. They Cannot Join Other Games Until Our Team Reviews It.',
    'In An Emergency, Call 911 First.',
  ] },
  { id: 'after', heading: 'After The Game', points: [
    'Your First Finished Game Earns You 500 Diamonds When At Least 4 Other Players With Verified Phones Check In. Once Per Host.',
    'Publish A Recap, Rate Your Players And Let Them Rate The Night. Only Hosts See The Totals.',
    'If You Step Away, Transfer The Group To A Co-Host So Your Regular Game Keeps Running.',
    'Export Your Roster At Any Time. Players Can Download Their Own Home Games Data.',
  ] },
]);

export const HOST_GUIDE_FAQ = Object.freeze([
  ['Do I Earn Anything For Hosting?', 'Yes. 500 Diamonds, Once, For Your First Finished Game With At Least 4 Other Players Who Have Verified Phones And Check In. They Arrive Within About An Hour Of The Game Being Finished.'],
  ['Can I Charge Players To Host?', 'No. Hosts May Not Take A Rake, House Cut, Seat Fee Or Any Other Payment For Hosting.'],
  ['Do Players See My Address?', 'Maps Show Only A General Location. Players Contact You Directly For The Address, Even After Approval.'],
  ['Why Do I Need To Verify My Phone?', 'A Verified Phone Is Required To List A Game Publicly. Players See A Verified Host Badge; Your Number Is Never Shown.'],
  ['What If I Lose Signal During The Game?', 'The Game Desk Keeps Working From Your Phone And Sends Your Changes When You Reconnect.'],
]);
