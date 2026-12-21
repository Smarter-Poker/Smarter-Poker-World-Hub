// The menu widget sends only text. Give directions from a named starting point
// without assuming a signed-in account, club membership or a particular view.
import { HUB_SECTION_PORTALS } from '../../orbs/manifest/hubCardSections.js';

export const hubOverview = [
    'Tap Hub Beside Back To Return To The World Hub. Back Returns To The Previous Screen.',
    'Open Poker Arena For Clubs And Online Play.',
    'Choose ' + HUB_SECTION_PORTALS.training.label + ' For Poker Academy, Bankroll Manager And Poker Near Me.',
    'Choose ' + HUB_SECTION_PORTALS.media.label + ' For Trivia, Marketplace And Social Features.',
    'Swipe Or Drag The Cards To Explore. To Find A Feature By Name, Open The Three-Line Menu In The Upper Left And Use Search.',
].join('\n\n');

export const profileDirections = 'Tap Your Profile Photo On The Right Side Of The World Hub Header. On Your Profile, Choose Edit Profile.';
export const settingsDirections = 'On The World Hub, Open The Three-Line Menu In The Upper Left. Scroll To Settings Near The Bottom.';
export const messagesDirections = 'Tap The Speech Bubble In The World Hub Header To Open Messenger. To Start A Conversation, Choose New Message.';
export const walletDirections = 'Tap The Wallet Beside Your Profile Photo In The World Hub Header To Open Your Diamond Wallet. For Club Chips, Open Poker Arena. Use Player Wallet To See Your Chips Or Cashier For Club Requests.';
export const cashierDirections = 'Open Poker Arena And Sign In If Prompted. Choose Cashier And Check The Selected Club Before Viewing Its Balance. Your Options Depend On Your Membership And Role.';
export const joinDirections = 'Open Poker Arena And Sign In If Prompted. Choose Join A Club And Follow The Club Instructions. If You Have An Invitation, Open Its Link To Go Directly To That Club. Membership May Require Approval.';
