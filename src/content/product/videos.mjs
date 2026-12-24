/**
 * The product demo videos: one record each, read by the player, its VideoObject
 * markup and the video sitemap, so the three always describe the same film.
 *
 * Made by scripts/product-video/ (storyboards, capture, render). `transcript`
 * is the narration, line for line the captions file.
 *
 * pages[0] is the video's one watch page: the address the sitemap and every
 * copy of the markup give. The other pages show the same video.
 *
 * revision  goes on each file's address; raise it whenever a file is replaced,
 *           because browsers keep these files for 30 days.
 * narrated  true once the file has its spoken track (render.mjs --sound).
 * youtubeId fill it in after an upload; the link and the markup follow it.
 *
 * Law: __tests__/product-videos-are-real-and-wired.law.test.mjs
 */
const video = (record) => Object.freeze({
  uploadDate: '2026-12-23',
  revision: 1,
  narrated: false,
  youtubeId: null,
  width: 1920,
  height: 1080,
  mp4: `/videos/product/${record.slug}.mp4`,
  poster: `/videos/product/${record.slug}.webp`,
  captions: `/videos/product/${record.slug}.vtt`,
  ...record,
  transcript: Object.freeze(record.transcript),
  pages: Object.freeze(record.pages),
});

export const PRODUCT_VIDEOS = Object.freeze([
  video({
    slug: 'plo5-plo6-odds-calculator',
    title: 'PLO5 And PLO6 Odds Calculator Demo',
    description: 'See How To Compare Five-Card And Six-Card Omaha Hands In The Free Smarter.Poker Odds Calculator: Pick The Game, Tap The Cards, Add The Flop And Read The Exact Equity.',
    duration: 'PT49S',
    sample: false,
    pages: ['/tools/poker-odds-calculator', '/features/poker-equity-calculators', '/compare/best-free-plo-trainers-and-calculators'],
    transcript: [
      'This Is One Of The Only PLO5 PLO6 Calculators On The Planet.',
      "Pick Hold'em, Four, Five Or Six Card Omaha, Stud Or Razz. Here We Choose PLO5.",
      'Tap An Empty Slot And Choose The Cards For Each Hand From The Deck.',
      'Before The Flop, The Equity Is An Estimate From Ten Thousand Random Deals.',
      'Add The Flop And The Answer Is Exact. All 741 Remaining Boards Are Counted, And This Hand Is Now 82.7 Percent.',
      'Switch To PLO6 And Compare Up To Four Hands Of Six Cards At Once.',
      'It Is Free, With No Account Needed. Study Your Hands Before And After You Play.',
    ],
  }),
  video({
    slug: 'poker-dealer-toke-tracker',
    title: 'Poker Dealer Toke Tracker Demo',
    description: 'See How A Poker Dealer Logs A Down And Its Tokes, Checks The Average Per Down, Compares Rooms And Opens The Annual Tax Summary. Shown With Sample Data.',
    duration: 'PT55S',
    sample: true,
    pages: ['/features/poker-dealer-toke-tracker'],
    transcript: [
      'This Is The Toke Tracker For Poker Dealers, Shown Here With Sample Data.',
      'Open An Event For The Room You Are Working And See Your Tokes, Downs And Hours On One Screen.',
      'Add A Down With The Game, The Stakes And The Table Number.',
      'When You Rotate, End The Down And Enter Your Tokes. The Total Updates Right Away.',
      'Analytics Shows Your Total Tokes, Hours Worked, Average Per Down And Best Event.',
      'Venue Intel Ranks What You Earned At Each Room You Deal In.',
      'At Tax Time, Open The Annual Summary And Print It Or Save It As A PDF.',
      'Down Logging, Earnings And The Annual Summary Are Free With An Account.',
    ],
  }),
  video({
    slug: 'home-poker-games',
    title: 'Home Poker Games Demo',
    description: 'See How A Player Reads A Home Game Listing And Locks Up A Seat, And How The Host Checks Players In From Game Night Mode. Shown With Sample Data.',
    duration: 'PT50S',
    sample: true,
    pages: ['/features/home-poker-games'],
    transcript: [
      'Find A Home Game, Or Host Your Own. This Demo Uses Sample Data.',
      'A Listing Shows The Stakes, The Schedule And The Buy-In Before You Ask To Join.',
      'Once You Are In The Group, Open The Game And Pick Your Seat.',
      'Tap An Open Seat And Lock It Up. It Is Now Reserved For You.',
      'The Host Sees Who Is Confirmed, How Many Seats Are Open And Who Has Checked In.',
      'When A Player Arrives, The Host Checks Them In, And The Table Shows They Are Here.',
      'Listing, Hosting And Joining Are Free. Smarter.Poker Takes No Rake And Handles No Money.',
    ],
  }),
]);

export const getProductVideo = (slug) => PRODUCT_VIDEOS.find((item) => item.slug === slug) || null;

/** Whole seconds of an ISO 8601 PT#M#S duration. */
export function videoSeconds(item) {
  const [, minutes, seconds] = /^PT(?:(\d+)M)?(?:(\d+)S)?$/.exec(item.duration);
  return Number(minutes || 0) * 60 + Number(seconds || 0);
}

/** A file's address, new whenever the file is replaced. */
export const videoFile = (item, kind) => `${item[kind]}?v=${item.revision}`;

export const youtubeUrl = (item) => (item.youtubeId ? `https://www.youtube.com/watch?v=${item.youtubeId}` : null);
