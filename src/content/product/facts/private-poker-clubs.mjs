/**
 * The operating rules live in the Club Arena repository:
 * supabase/migrations/20260922143541_club_and_union_diamond_commerce.sql (one
 * free 720-hour operating trial, then capacity bought in Diamonds, and no
 * permanent free tier) and src/services/VoiceSignalService.ts (the table mesh
 * opens audio with video: false). This repository cannot test them, so no
 * Diamond figure for a club is printed here.
 */
export default Object.freeze({
  id: 'private-poker-clubs',
  access: 'mixed',
  name: 'Private Poker Clubs And Union Hosting',
  price: 'Free To Create And Join; Free To Run For 30 Days, Then Paid In Diamonds',
  summary: 'Private Clubs And Unions With Cash Games, Tournaments, Agents, Rakeback Records And Table Voice Chat, In A Browser. Chips Are Play Credits With No Cash Value.',
  answer: 'Creating Or Joining A Club Is Free, And The First 30 Days Of Running One Are Free. After That, Club And Union Operating Access Is Priced In Diamonds, Shown On The Diamond Costs Page Before You Pay. Some Optional Table Extras Also Cost Diamonds.',
  features: Object.freeze([
    { title: 'Cash Games And Tournaments', description: "Run No-Limit Hold'em, PLO4, PLO5, PLO6, PLO8, Pineapple And Short Deck, With Your Own Blinds, Antes And Straddles." },
    { title: 'Multi-Club Unions', description: 'Join Clubs Into A Union So Their Members Share Tables And Tournaments.' },
    { title: 'Voice Chat At The Table', description: 'Players At A Table Can Talk By Voice. For Video, Call A Friend From Messenger.' },
    { title: 'Cashier, Agents And Rakeback', description: 'Give Agents Their Own Players, Set Rakeback, And Keep A Record Of Every Chip Movement.' },
    { title: 'No Download', description: 'Club Arena Runs In Safari, Chrome, Edge And Firefox On A Phone, Tablet Or Computer.' },
    { title: 'Free To Start', description: 'Create Or Join A Club Free. The First 30 Days Of Running A Club Are Free, Then Operating Access Is Paid In Diamonds.' },
  ]),
});
