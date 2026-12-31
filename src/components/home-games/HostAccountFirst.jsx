import React from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../seo/SEOHead';
import CommanderPageShell from '../commander/CommanderPageShell';
import { HOME_GAME_CREATE, homeGameDestination } from '../../lib/home-games/signupIntent.mjs';

/** The listing form for a visitor with no account: a free account, then back here. */
export default function HostAccountFirst() {
  const { asPath } = useRouter();
  const back = encodeURIComponent(homeGameDestination(asPath) || HOME_GAME_CREATE);
  return (
    <CommanderPageShell>
      <SEOHead title="List Your Home Game" description="List Your Poker Home Game Free On Smarter.Poker." noindex={true} />
      <main className="cmd-page max-w-2xl mx-auto px-4 py-8" data-pnm-home-games="true">
        <section className="cmd-panel p-6 space-y-4">
          <h1 className="text-xl font-semibold text-white">List Your Home Game</h1>
          <p className="text-[#A9BDD1]">Listing And Hosting Are Free. Create A Free Player Account And The Listing Form Opens Right Away.</p>
          <a className="cmd-btn cmd-btn-primary w-full h-12" href={'/auth/signup?redirect=' + back}>Create Free Account</a>
          <a className="cmd-btn cmd-btn-secondary w-full h-12" href={'/auth/login?redirect=' + back}>Sign In</a>
        </section>
      </main>
    </CommanderPageShell>
  );
}
