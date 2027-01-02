import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAvatar } from '../../../../src/contexts/AvatarContext';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../../src/components/poker-near-me/PnmImageHeader';
import { ImportedListing } from '../../../../src/components/home-games/ImportedHomeGames';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../../src/lib/server/serviceRoleKey';

const SITE = 'https://smarter.poker';

// A bar or a league night is a public event, so its page has a name, a preview and one address for
// search engines. A private host's ad stays out of indexed HTML and previews, as does a listing that
// ended. What the page shows is always asked again from the public endpoint.
export async function getServerSideProps({ params, res }) {
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  try {
    const { isId, publicImports, pokerNightEvents } = await import('../../../../src/lib/home-games/importServer.mjs');
    if (!isId(params?.id)) { res.statusCode = 404; return { props: { bar: null } }; }
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, serviceRoleKeyOrNull('page:hub/home-games/imported/[id]'));
    const { listings: [row] } = await publicImports(db, { id: params.id, bars: true, offset: 0, limit: 1 });
    if (!row) { res.statusCode = 404; return { props: { bar: null } }; }
    if (!row.contact || row.contact.kind === 'home_group') return { props: { bar: null } };
    // Each night of a bar has an address of its own. The first of them speaks for the bar.
    const page = `${SITE}/hub/home-games/imported/${row.nights.map((night) => night.id).sort()[0]}`;
    return { props: { bar: { title: row.title, town: `${row.city}, ${row.state}`, nights: row.nights.map((night) => night.name), street: row.contact.address || null, page, events: pokerNightEvents([row], page) } } };
  } catch (error) {
    console.warn('[home-games/imported] preview failed:', error?.message || error);
    // Not a page that lost its game: a search engine that reads 503 comes back.
    res.statusCode = 503;
    res.setHeader('Cache-Control', 'private, no-store');
    return { props: { bar: null } };
  }
}

export default function PublicImportedGame({ bar = null }) {
  const router = useRouter();
  const { user } = useAvatar();
  const id = router.query.id;
  return <>
    {bar ? <SEOHead title={`${bar.title} In ${bar.town} | Poker Nights`} canonical={bar.page}
      description={`Poker ${bar.nights.join(', ')} At ${bar.street || bar.town}. See Who Is Going, What Players Say And How To Call Before You Go.`}
      ogImage={`${SITE}/api/og/tool-card?tool=pnm&title=${encodeURIComponent(bar.title)}&subtitle=${encodeURIComponent((bar.town + ' ' + bar.nights.join(' ')).slice(0, 120))}`}
      jsonLd={bar.events.length ? { '@context': 'https://schema.org', '@graph': bar.events } : undefined} />
      : <SEOHead noindex title="Unclaimed Home Game | Smarter.Poker"
        description="Review A Public Home Game Advertisement, Request Ownership Or Report A Problem." />}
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
