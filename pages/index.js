import { useRouter } from 'next/router';
import Link from 'next/link';
import SEOHead, { schemas } from '../src/components/seo/SEOHead';
import { BridgeHeader } from '../src/components/landing/BridgeAuthShell';
import LandingProductSummary from '../src/components/landing/LandingProductSummary';
import { signupHrefFor } from '../src/lib/pendingSignupCodes.mjs';

export default function LandingPage() {
  const router = useRouter();
  const signupHref = signupHrefFor(router.query.ref);

  return (
    <>
      <SEOHead
        title="Smarter.Poker: Free Poker Training, Clubs And Live Games"
        description="Smarter.Poker Is A Free Online Poker Platform: GTO Training, Private Poker Clubs In Poker Arena, Club Commander Room Management, Live Venue Discovery, Home Games And A Bankroll Manager. Free To Play. No Buy-In Necessary."
        ogDescription="Free Poker Platform: GTO Training, Private Clubs In Poker Arena, Live Venues & Bankroll Tools. Free To Play. No Buy-In Necessary."
        canonical="/"
        ogImageAlt="Smarter.Poker: Free GTO Poker Training, Private Poker Clubs And Live Games"
        jsonLd={[schemas.organization, schemas.website, schemas.softwareApp]}
      >
        <script
          key="home-speakable-jsonld"
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              '@id': 'https://smarter.poker/#webpage',
              url: 'https://smarter.poker/',
              name: 'Smarter.Poker: Free Poker Training, Clubs And Live Games',
              isPartOf: { '@id': 'https://smarter.poker/#website' },
              speakable: {
                '@type': 'SpeakableSpecification',
                cssSelector: ['h1', '#landing-summary-heading', 'section p:first-of-type'],
              },
            }),
          }}
        />
      </SEOHead>
      <div className="bridge-site bridge-home">
        <BridgeHeader home />
        <main>
          <section className="bridge-hero" aria-labelledby="bridge-headline">
            <div className="bridge-intro">
              <h1 id="bridge-headline" className="bridge-metal">Your Poker World, <span>Connected</span></h1>
              <p>Find Games. Study Hands. Meet Players.</p>
              <Link href={signupHref} className="bridge-primary bridge-join">Create Free Account</Link>
            </div>
            <picture className="bridge-scenery">
              <source media="(max-width: 540px)" srcSet="/images/bridge/glass-bridge-scene-620.webp 620w, /images/bridge/glass-bridge-scene-992.webp 992w" sizes="100vw" />
              <img src="/images/bridge/glass-bridge-scene-992.webp" width={992} height={912}
                fetchpriority="high" loading="eager" alt="An Illuminated Glass Bridge Leads To A Poker Table Beneath A Silver Spade" />
            </picture>
          </section>
          <details className="bridge-directory">
            <summary>Explore Smarter.Poker</summary>
            <LandingProductSummary />
          </details>
        </main>
        <footer className="bridge-footer">
          <span>© {new Date().getFullYear()} Smarter.Poker</span>
          <Link href="/hub/poker-academy">Free Poker Academy</Link>
          <Link href="/start/hub?utm_source=world_hub_nav&utm_medium=global_footer">Host A Poker Night (Free Clock &amp; Gala Kit)</Link>
          <Link href="/charity">Charity Poker</Link>
          <Link href="/leagues">Poker Leagues</Link>
          <Link href="/sitemap">Site Directory</Link>
          <Link href="/terms">Terms Of Service</Link>
          <Link href="/privacy">Privacy Policy</Link>
        </footer>
      </div>
    </>
  );
}
