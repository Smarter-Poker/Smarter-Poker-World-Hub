// THE ONE SWITCH for the Weekly Games email. Off unless the Vercel production
// variable NEXT_PUBLIC_WEEKLY_GAMES_EMAIL is exactly "on" and the site has been
// built since. It opens the form, the menu rows and the weekly send together, so
// nobody can sign up for an email that is not sent. Confirm and Unsubscribe
// links already in a mailbox work either way.
export const weeklyGamesEmailOn = (env = process.env) => env.NEXT_PUBLIC_WEEKLY_GAMES_EMAIL === 'on';

/** For the browser, where only the whole name written out is replaced at build time. */
export const WEEKLY_GAMES_EMAIL_ON = process.env.NEXT_PUBLIC_WEEKLY_GAMES_EMAIL === 'on';
