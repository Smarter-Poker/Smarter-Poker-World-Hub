/**
 * Player FAQ Page
 * Reference: IMPLEMENTATION_PHASES.md - Phase 6, Step 6.4
 *
 * Frequently asked questions for players using Club Commander
 */
import { useState } from 'react';
import SEOHead from '../../../src/components/seo/SEOHead';
import { commanderBreadcrumbs } from '../../../src/lib/seo/commanderBreadcrumbs';
import Link from 'next/link';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import {
  ChevronLeft,
  ChevronDown,
  HelpCircle,
  Users,
  Bell,
  Trophy,
  Home,
  CreditCard,
  Shield,
  Smartphone,
  Search,
} from 'lucide-react';

const FAQ_CATEGORIES = [
  {
    id: 'waitlist',
    title: 'Waitlist',
    icon: Users,
    faqs: [
      {
        question: 'How Do I Join A Waitlist?',
        answer: `You Can Join A Waitlist In Several Ways:

1. Through The App: Navigate To A Venue Page And Tap "Join Waitlist" For Your Desired Game
2. Via QR Code: Scan The QR Code At The Poker Room To Join Instantly
3. Walk-Up: Ask The Brush To Add You Manually

Your Position Is Determined By When You Sign Up, So Joining Early Gets You A Better Spot.`,
      },
      {
        question: 'Can I Be On Multiple Waitlists At Once?',
        answer: `Yes! You Can Join Waitlists For Multiple Games At The Same Venue. For Example, You Can Be On Both The 1/3 NLH And 2/5 NLH Waitlists Simultaneously.

When You Get Seated In One Game, You Will Automatically Be Removed From Other Waitlists At That Venue Unless You Choose To Stay On Them.`,
      },
      {
        question: 'How Accurate Are The Wait Time Predictions?',
        answer: `Our AI-Powered Predictions Are Based On Historical Data Including:
- Time Of Day And Day Of Week
- Current Table Turnover Rate
- Typical Session Lengths For That Game

Predictions Are Typically Accurate Within 10-15 Minutes. They Update In Real-Time As Conditions Change.`,
      },
      {
        question: 'What Happens If I Miss My Call?',
        answer: `When It Is Your Turn, You Will Receive A Notification. You Have 5 Minutes To Respond Or Check In With The Floor.

If You Miss The Call:
- First Miss: You May Be Moved To The Bottom Of The List Or Removed (Depends On Venue Policy)
- Some Venues Give A Second Call If You Respond Within A Few Minutes

Tip: Make Sure Your Phone Notifications Are Enabled To Avoid Missing Your Call!`,
      },
      {
        question: 'Can I Leave The Casino While On The Waitlist?',
        answer: `Absolutely! That Is One Of The Best Features. You Can:
- Grab Food At A Nearby Restaurant
- Play In The Tournament Room
- Run Errands
- Wait At Home If You Live Nearby

Just Make Sure Your Notifications Are Enabled And You Can Get Back To The Poker Room Within 5-10 Minutes Of Being Called.`,
      },
    ],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    icon: Bell,
    faqs: [
      {
        question: 'What Notifications Will I Receive?',
        answer: `You Will Be Notified For:
- Seat Available: When It Is Your Turn To Be Seated
- Position Updates: When Your Waitlist Position Changes Significantly
- Tournament Reminders: 30 Minutes And 5 Minutes Before Start
- Promotions: High Hand Wins And Jackpots (If You Have Opted In)

You Can Customize Which Notifications You Receive In Settings.`,
      },
      {
        question: 'Why Did I Not Receive My Notification?',
        answer: `Common Reasons:
1. Phone Settings: Ensure App Notifications Are Enabled In Your Phone Settings
2. Do Not Disturb: Check That DND Is Not Blocking Notifications
3. SMS Issues: Verify Your Phone Number Is Correct
4. Opt-Out: You May Have Previously Disabled Notifications

To Fix: Go To Profile > Settings > Notifications And Verify Your Preferences.`,
      },
      {
        question: 'How Do I Change My Phone Number?',
        answer: `To Update Your Phone Number:
1. Go To Profile > Edit Profile
2. Update Your Phone Number
3. You Will Receive A Verification Code Via SMS
4. Enter The Code To Confirm

All Future Notifications Will Go To Your New Number.`,
      },
      {
        question: 'Can I Receive Notifications Via Text Instead Of Push?',
        answer: `Yes! You Can Choose Your Notification Method:
- Push Notifications: Fastest, Requires App To Be Installed
- SMS (Text): Works Without The App, May Have Carrier Delays
- Both: Get Notifications Through Both Channels

Configure Your Preference In Settings > Notifications.`,
      },
    ],
  },
  {
    id: 'tournaments',
    title: 'Tournaments',
    icon: Trophy,
    faqs: [
      {
        question: 'How Do I Register For A Tournament?',
        answer: `To Register:
1. Find The Tournament In The App (Browse > Tournaments Or At A Venue Page)
2. Tap "Register"
3. Confirm Your Registration
4. Pay The Buy-In (At The Cage Or Online If Available)

You Will Receive Confirmation And Reminders Before The Tournament Starts.`,
      },
      {
        question: 'Can I Unregister From A Tournament?',
        answer: `Cancellation Policies Vary By Venue:
- Before Registration Closes: Usually Free Cancellation
- After Registration Closes: May Forfeit Buy-In Or Incur A Fee

Check The Specific Tournament Details For The Cancellation Policy, Or Contact The Poker Room Directly.`,
      },
      {
        question: 'How Do I View The Tournament Clock?',
        answer: `Once A Tournament Starts, You Can View The Live Clock At:
- In The App: Tournament Details > Live Clock
- In The Room: Display Screens Showing Current Level

The Clock Shows:
- Current Blinds And Antes
- Time Remaining In Level
- Next Level Preview
- Players Remaining
- Average Stack`,
      },
      {
        question: 'How Are Payouts Calculated?',
        answer: `Payouts Are Determined By:
1. Prize Pool: Total Buy-Ins Minus House Fee
2. Payout Structure: Percentage Or Fixed Amounts Per Place
3. Players Remaining: Who Finishes In The Money

Final Results And Your Payout (If You Cashed) Will Be Shown In Your Tournament History.`,
      },
    ],
  },
  {
    id: 'home-games',
    title: 'Home Games',
    icon: Home,
    faqs: [
      {
        question: 'How Do I Find Home Games Near Me?',
        answer: `To Discover Home Games:
1. Go To Home Games In The App
2. Allow Location Access Or Enter Your City
3. Browse Public Games Or Use An Invite Code For Private Games
4. Filter By Game Type, Stakes, And Date

Note: Some Games Are Friends-Only Or Require An Invite Code For Privacy.`,
      },
      {
        question: 'How Do I Join A Private Home Game?',
        answer: `For Private Games, You Need An Invite Code Or Club Code From The Host:
1. Get The Code Or Invite Link From The Host
2. Go To Home Games > Join By Code
3. Enter The Code And Confirm You Meet The Adult Age Requirement
4. Submit Your Membership Request
5. Wait For Host Approval (If Approval Is Required)

Once Approved, You Can RSVP To Upcoming Games And View Private Arrival Instructions.`,
      },
      {
        question: 'Is My Address Visible To Everyone?',
        answer: `Only The General Area Appears On The Map. Players Must Contact You Directly For The Address. Seat Approval Never Sends It. You Control Who Attends Through The Approval Process.`,
      },
      {
        question: 'What If A Player No-Shows At My Game?',
        answer: `To Prevent No-Shows:
1. Reviews: Leave Honest Feedback That Affects Their Reputation Score
2. Blocking: Block Problematic Players From Future Games

Smarter.Poker Does Not Hold Or Process Money For Home Games. Buy-Ins And Any Deposit Are Strictly Between The Host And The Players.

Players With Low Reliability Scores Are Flagged For Hosts.`,
      },
    ],
  },
  {
    id: 'rewards',
    title: 'Rewards & Comps',
    icon: CreditCard,
    faqs: [
      {
        question: 'How Do I Earn Comp Dollars?',
        answer: `Comp Dollars Are Earned Automatically:
- Cash Games: Based On Time Played (Rate Set By Venue)
- Tournaments: Based On Buy-In Amount
- Promotions: Bonus Comps For High Hands, Jackpots, Etc.

Your Current Balance Is Shown In The App Under Rewards.`,
      },
      {
        question: 'How Do I Redeem My Comps?',
        answer: `To Redeem:
1. Go To My Rewards (/hub/commander/rewards)
2. Select A Reward Category (Food & Beverage, Merchandise, Free Play, Or Tournament Entry)
3. Choose The Venue Where You Hold A Comp Balance And Enter Your Redemption Amount
4. Submit Your Redemption And Confirm With The Poker Room Staff

Redemption Options And Earn Rates Are Set By Each Participating Venue.`,
      },
      {
        question: 'Do Comps Expire?',
        answer: `Expiration Policies Vary:
- Some Venues Have No Expiration
- Others Expire Comps After 6-12 Months Of Inactivity
- Check The Venue Comp Policy In Their Settings Page

Using Your Account Regularly Keeps Your Comps Active.`,
      },
      {
        question: 'Can I Transfer Comps To Another Player?',
        answer: `Generally, Comps Are Non-Transferable And Tied To Your Account. However, Some Venues May Allow Exceptions For Special Circumstances. Contact The Poker Room Directly To Inquire.`,
      },
    ],
  },
  {
    id: 'responsible-gaming',
    title: 'Responsible Gaming',
    icon: Shield,
    faqs: [
      {
        question: 'How Do I Set Spending Or Time Limits?',
        answer: `To Set Limits:
1. Go To Profile > Responsible Gaming
2. Set Your Desired Limits:
   - Daily/Weekly/Monthly Spending
   - Session Time Limits
   - Loss Limits
3. You Will Receive Alerts When Approaching Limits

These Limits Help You Stay In Control Of Your Play.`,
      },
      {
        question: 'How Does Self-Exclusion Work?',
        answer: `Self-Exclusion Prevents You From Playing Across Club Commander Venues:
1. Go To Responsible Gaming (/hub/commander/responsible-gaming)
2. Choose A Cool-Off Or Exclusion Duration (24-Hour, 7-Day, 30-Day, 90-Day, Or Permanent Self-Exclusion)
3. Review The Terms And Confirm Your Decision

Once Active, You Cannot:
- Join Waitlists
- Register For Tournaments
- Check In At Participating Club Commander Venues

This Cannot Be Undone Early - Take It Seriously.`,
      },
      {
        question: 'Where Can I Get Help For Problem Gambling?',
        answer: `Resources Are Available:
- National Problem Gambling Helpline: Call Or Text 1-800-MY-RESET (1-800-697-3738), 24/7, Or Chat At www.1800myreset.org. The Older Number, 1-800-522-4700, Still Reaches The Same Helpline.
- Gamblers Anonymous: www.gamblersanonymous.org
- Local Resources: Check Your State Gaming Commission Website

You Can Access These Resources Anytime From The App Under Profile > Responsible Gaming > Get Help.`,
      },
    ],
  },
  {
    id: 'account',
    title: 'Account & App',
    icon: Smartphone,
    faqs: [
      {
        question: 'How Do I Create An Account?',
        answer: `To Sign Up:
1. Download The Smarter.Poker App Or Visit smarter.poker
2. Click "Sign Up"
3. Enter Your Email And Create A Password
4. Verify Your Email
5. Complete Your Profile With Name And Phone Number

Your Account Works Across All Club Commander Venues.`,
      },
      {
        question: 'I Forgot My Password. How Do I Reset It?',
        answer: `To Reset Your Password:
1. On The Login Page, Tap "Forgot Password"
2. Enter Your Email Address
3. Check Your Email For A Reset Link
4. Click The Link And Create A New Password

If You Do Not Receive The Email, Check Your Spam Folder.`,
      },
      {
        question: 'How Do I Update My Profile Picture?',
        answer: `Your Club Commander Avatar Is Synced Directly From Your Main Smarter.Poker World Hub Profile:
1. Open Your Main Smarter.Poker Profile (/hub/profile)
2. Update Or Upload Your Profile Photo There
3. Save Your Changes

Your Updated Photo Automatically Appears Across Your Digital Player Card, Squads, And Participating Club Commander Venues. To Edit Your Display Name, Contact Info, Or Bio, Visit Commander Profile > Edit Profile.`,
      },
      {
        question: 'How Do I Delete My Account?',
        answer: `To Delete Your Account:
1. Go To Profile > Settings > Account
2. Scroll To "Delete Account"
3. Confirm Your Decision

Warning: This Permanently Deletes:
- Your Play History
- Comp Balances
- All Personal Data

This Action Cannot Be Undone.`,
      },
    ],
  },
];

/**
 * Google's FAQPage rich result, built from the same questions the page renders
 * so the schema can never say something the page does not. Markdown emphasis
 * is stripped; line breaks and list markers are plain text and allowed.
 */
const FAQ_JSON_LD = {
  '@type': 'FAQPage',
  mainEntity: FAQ_CATEGORIES.flatMap((category) =>
    category.faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer.replace(/\*\*/g, '').trim() },
    }))
  ),
};


/** A DOM id for one answer panel, so the button can point at it with
 *  aria-controls. Questions carry punctuation and quotes; ids may not. */
function slugifyFaqKey(key) {
  return key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}

export default function PlayerFAQPage() {
  const [activeCategory, setActiveCategory] = useState('waitlist');
  const [expandedFAQ, setExpandedFAQ] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const { t } = usePlayerLocale();

  const toggleFAQ = (key) => {
    setExpandedFAQ(expandedFAQ === key ? null : key);
  };

  // Filter FAQs based on search
  const filteredCategories = searchTerm
    ? FAQ_CATEGORIES.map((cat) => ({
        ...cat,
        faqs: cat.faqs.filter(
          (faq) =>
            faq.question.toLowerCase().includes(searchTerm.toLowerCase()) ||
            faq.answer.toLowerCase().includes(searchTerm.toLowerCase())
        ),
      })).filter((cat) => cat.faqs.length > 0)
    : FAQ_CATEGORIES;

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Club Commander FAQ"
        description="Answers About Club Commander: Joining Poker Room Waitlists Remotely, Call Notifications, Tournament Registration, Home Games, Rewards And Comps, And Responsible Gaming Tools."
        canonical="/hub/commander/faq"
        jsonLd={[FAQ_JSON_LD, commanderBreadcrumbs('Club Commander FAQ', '/hub/commander/faq')]}
      />

      <div className="cmd-page min-h-screen">
        {/* Header */}
        <div className="cmd-back-row">
          <Link className="cmd-back-link" href="/hub/commander" aria-label="Back To Live Poker">
            <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            <span>Back</span>
          </Link>
        </div>
        <header className="cmd-header-bar sticky top-0 z-20">
          <div className="max-w-4xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-6 h-6 text-[#22D3EE]" />
                <h1 className="text-xl font-bold text-white">{t('faq_title')}</h1>
              </div>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9FB3C8]" />
              <input
                type="text"
                placeholder={t('faq_search_placeholder')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                onKeyDown={(e) => { if (e.key === 'Escape' && (searchTerm)) { e.preventDefault(); e.stopPropagation(); setSearchTerm(''); } }}
                className="cmd-input w-full pl-10 min-h-[44px] h-11 text-base"
              />
            </div>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-4 py-6">
          <div className="flex justify-end mb-4">
            <PlayerLocaleSwitcher />
          </div>

          {/* Category Tabs */}
          {!searchTerm && (
            <div className="flex gap-2 overflow-x-auto pb-4 mb-6 scrollbar-hide">
              {FAQ_CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.id);
                      setExpandedFAQ(null);
                    }}
                    className={`min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-lg whitespace-nowrap transition-colors ${
                      activeCategory === cat.id
                        ? 'cmd-tab cmd-tab--active'
                        : 'cmd-tab'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-sm font-medium">{t(`faq_cat_${cat.id}`) || cat.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Search Results Header */}
          {searchTerm && (
            <div className="mb-6">
              <p className="text-[#9FB3C8]">
                {filteredCategories.reduce((sum, cat) => sum + cat.faqs.length, 0)} Results For &quot;
                {searchTerm}&quot;
              </p>
            </div>
          )}

          {/* FAQ List.
              EVERY question and EVERY answer is in the DOM, always, shown and
              hidden with CSS rather than by mounting so crawlers see the full FAQ. */}
          <div className="space-y-4">
            {(searchTerm ? filteredCategories : FAQ_CATEGORIES).map((category) => {
              const visible = Boolean(searchTerm) || category.id === activeCategory;
              return (
                <div
                  key={category.id}
                  className="space-y-4"
                  style={visible ? undefined : { display: 'none' }}
                >
                  {category.faqs.map((faq) => {
                    const key = `${category.id}::${faq.question}`;
                    const open = expandedFAQ === key;
                    return (
                      <div key={key} className="cmd-panel overflow-hidden">
                        <button
                          onClick={() => toggleFAQ(key)}
                          aria-expanded={open}
                          aria-controls={`faq-answer-${slugifyFaqKey(key)}`}
                          className="w-full flex items-center justify-between p-4 text-left"
                        >
                          <span className="font-medium text-white pr-4">{faq.question}</span>
                          <ChevronDown
                            className={`w-5 h-5 text-[#9FB3C8] flex-shrink-0 transition-transform ${
                              open ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                        <div
                          id={`faq-answer-${slugifyFaqKey(key)}`}
                          className="px-4 pb-4"
                          style={open ? undefined : { display: 'none' }}
                        >
                          <div className="border-t border-[#374151] pt-4">
                            <div className="text-[#A9BDD1] whitespace-pre-line text-sm leading-relaxed">
                              {faq.answer}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>

          {/* No Results */}
          {searchTerm && filteredCategories.length === 0 && (
            <div className="text-center py-12">
              <HelpCircle className="w-12 h-12 text-[#8FA6BE] mx-auto mb-4" />
              <p className="text-[#9FB3C8]">No Questions Found Matching &quot;{searchTerm}&quot;</p>
              <button
                onClick={() => setSearchTerm('')}
                className="text-[#22D3EE] hover:underline mt-2"
              >
                {t('faq_clear_search')}
              </button>
            </div>
          )}

          {/* Contact Support */}
          <div className="mt-8 cmd-panel p-6 text-center">
            <h3 className="font-semibold text-white mb-2">{t('faq_still_questions')}</h3>
            <p className="text-[#9FB3C8] mb-4">
              {t('faq_contact_sub')}
            </p>
            <a
              href="mailto:support@smarter.poker"
              className="cmd-btn cmd-btn-primary min-h-[44px] inline-flex items-center gap-2"
            >
              {t('faq_contact_btn')}
            </a>
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

PlayerFAQPage.getLayout = commanderPageLayout;
