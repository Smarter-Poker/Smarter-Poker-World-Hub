/**
 * Round 3 comparison pages. Competitor facts come from facts.js. Smarter.Poker
 * claims are limited to features this repository actually ships. Copy follows
 * round 3 rules: Title Case, no em dash, no banned phrases.
 */

import { PRODUCTS } from './facts.js';
import {
  CLUB_COMMANDER_PRICE_SENTENCE,
  NO_BUY_IN_SENTENCE,
  SIGNUP_DIAMONDS_SENTENCE,
} from '../../lib/seo/round3Copy.mjs';

const CHECKED = 'Checked December 27, 2026';

function cell(productId, key) {
  const product = PRODUCTS[productId];
  const fact = product?.facts?.[key];
  if (!fact) return 'Not Published';
  return fact.value;
}

export const ROUND3_COMPARE_PAGES = Object.freeze([
  {
    slug: 'clubgg-vs-smarter-poker',
    title: 'ClubGG Vs Smarter.Poker',
    h1: 'ClubGG Vs Smarter.Poker',
    description:
      'ClubGG And Smarter.Poker Compared On Clubs, Platforms, Training, Live Room Discovery And Price, Using Published Facts Only.',
    summary:
      `ClubGG Is A Club App From NSUS With Phone, Windows And Mac Apps. Smarter.Poker Runs Private Clubs In A Browser, Plus Live Room Discovery, Training And Club Commander. ${NO_BUY_IN_SENTENCE}`,
    columns: [
      { label: 'Maker', clubgg: cell('clubgg', 'maker'), smarter: 'Smarter.Poker' },
      { label: 'Price', clubgg: cell('clubgg', 'price'), smarter: `Free To Play. ${SIGNUP_DIAMONDS_SENTENCE}` },
      { label: 'Platforms', clubgg: cell('clubgg', 'platforms'), smarter: 'Browser On Phone And Computer' },
      { label: 'Clubs', clubgg: cell('clubgg', 'clubs'), smarter: 'Private Clubs And Unions In Club Arena' },
      { label: 'Live Rooms', clubgg: 'Not Published', smarter: 'Poker Near Me Directory Of Listed Rooms' },
      { label: 'Room Software', clubgg: 'Not Published', smarter: CLUB_COMMANDER_PRICE_SENTENCE },
    ],
    faqs: [
      {
        q: 'Is ClubGG The Same As Smarter.Poker?',
        a: 'No. ClubGG Is A Separate Club App. Smarter.Poker Is A Browser Platform With Clubs, Live Room Discovery, Training And Club Commander.',
      },
      {
        q: 'Does Smarter.Poker Require An App Store Download?',
        a: 'No. Club Arena And The World Hub Run In Safari, Chrome, Firefox And Edge.',
      },
      {
        q: 'Where Do The ClubGG Facts Come From?',
        a: 'ClubGG Facts Come From The ClubGG Site And Store Listings Named On The Existing Comparison Pages. A Fact Neither Source Publishes Says Not Published.',
      },
    ],
  },
  {
    slug: 'pppoker-vs-smarter-poker',
    title: 'PPPoker Vs Smarter.Poker',
    h1: 'PPPoker Vs Smarter.Poker',
    description:
      'PPPoker And Smarter.Poker Compared On Clubs, Games, Platforms And Price, With Only Features Each Product Publishes.',
    summary:
      `PPPoker Is A Club App With In App Purchases. Smarter.Poker Offers Private Clubs In A Browser, Live Room Discovery And Training. ${NO_BUY_IN_SENTENCE}`,
    columns: [
      { label: 'Maker', pppoker: cell('pppoker', 'maker'), smarter: 'Smarter.Poker' },
      { label: 'Price', pppoker: cell('pppoker', 'price'), smarter: `Free To Play. ${SIGNUP_DIAMONDS_SENTENCE}` },
      { label: 'Games', pppoker: cell('pppoker', 'games'), smarter: "Hold'em, Omaha, Short Deck And Pineapple In Club Arena" },
      { label: 'Platforms', pppoker: cell('pppoker', 'platforms'), smarter: 'Browser On Phone And Computer' },
      { label: 'Clubs', pppoker: cell('pppoker', 'clubs'), smarter: 'Private Clubs And Unions In Club Arena' },
    ],
    faqs: [
      {
        q: 'Is PPPoker The Same As Smarter.Poker?',
        a: 'No. PPPoker Is A Separate Club App. Smarter.Poker Is A Browser Platform With Clubs, Live Rooms, Training And Home Games.',
      },
      {
        q: 'Can I Play Smarter.Poker Without Buying Diamonds?',
        a: `Yes. ${SIGNUP_DIAMONDS_SENTENCE} ${NO_BUY_IN_SENTENCE}`,
      },
      {
        q: 'Where Do The PPPoker Facts Come From?',
        a: 'PPPoker Facts Come From The App Store And Google Play Listings Already Cited On Smarter.Poker Comparison Pages.',
      },
    ],
  },
  {
    slug: 'pokeratlas-alternative',
    title: 'PokerAtlas Alternative',
    h1: 'PokerAtlas Alternative',
    description:
      'Smarter.Poker As A PokerAtlas Alternative For Live Room Discovery, Tournament Schedules, Training And Club Commander.',
    summary:
      'PokerAtlas Lists Live Rooms, Waitlists And Series. Smarter.Poker Lists Live Rooms And Series, And Adds Training, A Bankroll Manager, Home Games And Club Commander.',
    columns: [
      { label: 'Maker', pokeratlas: cell('pokeratlas', 'maker'), smarter: 'Smarter.Poker' },
      { label: 'Price', pokeratlas: cell('pokeratlas', 'pricing'), smarter: `Free Room Discovery. ${SIGNUP_DIAMONDS_SENTENCE}` },
      { label: 'Venues', pokeratlas: cell('pokeratlas', 'venues'), smarter: 'Poker Near Me Directory Of Listed U.S. Rooms' },
      { label: 'Series', pokeratlas: cell('pokeratlas', 'series'), smarter: 'Live Series Schedules On Smarter.Poker' },
      { label: 'Room Software', pokeratlas: cell('pokeratlas', 'roomSoftware'), smarter: CLUB_COMMANDER_PRICE_SENTENCE },
      { label: 'Training', pokeratlas: cell('pokeratlas', 'gtoTraining'), smarter: 'GTO Training Games, Ranges And Odds Calculators' },
    ],
    faqs: [
      {
        q: 'Is Smarter.Poker A PokerAtlas Alternative?',
        a: 'Yes For Players Who Want Live Room Discovery Plus Training, Bankroll Tools And Home Games In One Account. PokerAtlas Remains A Dedicated Directory With TableCaptain For Participating Rooms.',
      },
      {
        q: 'Does Club Commander Cost The Same As TableCaptain?',
        a: `${CLUB_COMMANDER_PRICE_SENTENCE} TableCaptain Pricing Is Quoted On Request.`,
      },
      {
        q: 'Where Do The PokerAtlas Facts Come From?',
        a: 'PokerAtlas Facts Come From The PokerAtlas Site, Directory And TableCaptain Pages Already Cited On Smarter.Poker.',
      },
    ],
  },
  {
    slug: 'best-free-poker-club-software',
    title: 'Best Free Poker Club Software',
    h1: 'Best Free Poker Club Software',
    description:
      'ClubGG, PPPoker And Smarter.Poker Compared For Private Poker Clubs: Platforms, Games, Unions And Published Prices.',
    summary:
      'Players Comparing Club Apps Usually Look At ClubGG, PPPoker And Browser Clubs. This Page Lays Out Published Facts. Creating Or Joining A Smarter.Poker Club Is Free.',
    columns: [
      { label: 'Price', clubgg: cell('clubgg', 'price'), pppoker: cell('pppoker', 'price'), smarter: 'Free To Create And Join A Club' },
      { label: 'Platforms', clubgg: cell('clubgg', 'platforms'), pppoker: cell('pppoker', 'platforms'), smarter: 'Browser On Phone And Computer' },
      { label: 'Clubs', clubgg: cell('clubgg', 'clubs'), pppoker: cell('pppoker', 'clubs'), smarter: 'Private Clubs And Unions' },
      { label: 'Games', clubgg: cell('clubgg', 'games'), pppoker: cell('pppoker', 'games'), smarter: "Hold'em, Omaha, Short Deck And Pineapple" },
    ],
    faqs: [
      {
        q: 'Is Smarter.Poker Club Software Free?',
        a: 'Creating Or Joining A Club Is Free. The First 30 Days Of Running A Club Are Free, Then Operating Access Is Paid In Diamonds. Club Commander For Physical Rooms Is A Separate Paid Product.',
      },
      {
        q: 'Do Players Need To Download An App?',
        a: 'Not On Smarter.Poker. Club Arena Runs In The Browser. ClubGG And PPPoker Publish Store Apps.',
      },
      {
        q: 'Which Club App Should I Pick?',
        a: 'Pick The Product Whose Published Platforms, Games And Club Tools Match Your Group. This Page Does Not Rank Them With A Score.',
      },
    ],
  },
  {
    slug: 'best-home-game-poker-apps',
    title: 'Best Home Game Poker Apps',
    h1: 'Best Home Game Poker Apps',
    description:
      'Home Game Options Compared: Smarter.Poker Home Games, Club Arena Clubs, ClubGG And PPPoker, Using Published Facts.',
    summary:
      'A Home Game Can Be A Listed Live Game, A Private Online Club, Or A Store App. Smarter.Poker Lists Public Home Games By City And State, And Hides The Street Address Until A Seat Is Confirmed.',
    columns: [
      { label: 'Home Games', smarter: 'Public Home Game Directory With City And State Only', clubgg: 'Club Tables In The ClubGG App', pppoker: 'Club Tables In The PPPoker App' },
      { label: 'Address Privacy', smarter: 'Street Address Hidden Until The Host Confirms A Seat', clubgg: 'Not Published', pppoker: 'Not Published' },
      { label: 'Price', smarter: `Listing And Joining Are Free. ${SIGNUP_DIAMONDS_SENTENCE}`, clubgg: cell('clubgg', 'price'), pppoker: cell('pppoker', 'price') },
      { label: 'Host Tools', smarter: `Free Listing, Or Club Commander Home Game Plans. ${CLUB_COMMANDER_PRICE_SENTENCE}`, clubgg: cell('clubgg', 'clubs'), pppoker: cell('pppoker', 'clubs') },
    ],
    faqs: [
      {
        q: 'Does Smarter.Poker Show A Home Game Street Address?',
        a: 'No. Public Pages Show City And State Only. The Host Shares The Address After A Seat Is Confirmed.',
      },
      {
        q: 'Is Listing A Home Game Free?',
        a: 'Yes. Listing A Public Home Game In The Directory Is Free For Hosts And Players.',
      },
      {
        q: 'How Is This Page Different From Best Poker Home Game Apps?',
        a: 'This Page Uses The Requested Address And The Same Privacy Rule The Home Game Pages Apply. Both Pages Cite Published Facts Only.',
      },
    ],
  },
]);

export function getRound3ComparePage(slug) {
  return ROUND3_COMPARE_PAGES.find((page) => page.slug === slug) || null;
}

export function round3CompareJsonLd(page) {
  const url = `https://smarter.poker/compare/${page.slug}`;
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: page.h1,
      description: page.description,
      url,
      dateModified: '2026-12-27',
      author: { '@type': 'Organization', name: 'Smarter.Poker' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: page.faqs.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Comparisons', item: 'https://smarter.poker/compare' },
        { '@type': 'ListItem', position: 3, name: page.h1, item: url },
      ],
    },
  ];
}

export { CHECKED as ROUND3_COMPARE_CHECKED };
