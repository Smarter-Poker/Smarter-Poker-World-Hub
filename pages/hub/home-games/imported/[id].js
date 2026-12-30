import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAvatar } from '../../../../src/contexts/AvatarContext';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../../src/components/poker-near-me/PnmImageHeader';
import { ImportedListing } from '../../../../src/components/home-games/ImportedHomeGames';

// Keep unclaimed listings out of indexed HTML, social previews and static caches.
// A direct link always asks the public endpoint for current publication.
export default function PublicImportedGame() {
  const router = useRouter();
  const { user } = useAvatar();
  const id = router.query.id;
  return <>
    <SEOHead noindex title="Unclaimed Home Game | Smarter.Poker"
      description="Review A Public Home Game Advertisement, Request Ownership Or Report A Problem." />
    <UniversalHeader pageDepth={2} />
    <PokerNearMeFamilyNav />
    <main className="mx-auto w-full max-w-2xl px-3 pb-32">
      <div className="smarterdesign pnm-sd-top">
        <PnmImageHeader route="home-games" title="Unclaimed Game" />
      </div>
      <Link href="/hub/home-games" className="inline-flex min-h-[44px] items-center text-sky-300 underline">All Home Games</Link>
      {router.isReady ? <ImportedListing key={id} id={id} userId={user?.id} /> : <p role="status">Loading Listing...</p>}
    </main>
  </>;
}
