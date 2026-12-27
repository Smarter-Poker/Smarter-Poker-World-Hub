import React from 'react';
import Round2PublicPage from '../src/components/seo/Round2PublicPage';

const BADGE = `<a href="https://smarter.poker/hub/poker-near-me/lobby">Find Us On Smarter.Poker</a>`;
const VENUE = `<iframe src="https://smarter.poker/embed/poker-venue/2499" width="100%" height="460" style="border:0" loading="lazy" title="Poker Room Schedule On Smarter.Poker"></iframe>
<p><a href="https://smarter.poker/hub/venues/2499">Find Us On Smarter.Poker</a></p>`;
const HOME = `<iframe src="https://smarter.poker/embed/home-game/saturday-night-poker-club" width="100%" height="280" style="border:0" loading="lazy" title="Home Game Invite On Smarter.Poker"></iframe>
<p><a href="https://smarter.poker/hub/home-games/saturday-night-poker-club">Find Us On Smarter.Poker</a></p>`;

export default function WidgetsPage() {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Find Us On Smarter.Poker Widgets',
    url: 'https://smarter.poker/widgets',
    description: 'Copy And Paste Free Badges And Embeds That Link Back To Smarter.Poker.',
  };
  return (
    <Round2PublicPage
      title="Find Us On Smarter.Poker Widgets"
      description="Copy Free Find Us On Smarter.Poker Badges, Poker Room Embeds And Home Game Invite Embeds. Each Snippet Includes A Link Back To Smarter.Poker."
      canonical="/widgets"
      heading="Find Us On Smarter.Poker Widgets"
      intro="Rooms, Clubs And Home Game Hosts Can Paste These Free Widgets On Their Own Sites. Each Snippet Includes A Follow Link Back To The Matching Smarter.Poker Page."
      schema={schema}
      primaryHref="/hub/poker-near-me/claim-venue"
      primaryLabel="Claim Or Update This Room"
      secondaryHref="/hub/home-games/host"
      secondaryLabel="Host A Game"
    >
      <section>
        <h2>Find Us On Smarter.Poker Badge</h2>
        <p>Use This Badge When You Want One Clear Link To The Poker Near Me Directory.</p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#0b1a2e', padding: 16 }}>{BADGE}</pre>
      </section>
      <section>
        <h2>Poker Room Embed</h2>
        <p>Replace The Venue Id With Your Own Room. The Iframe Shows The Live Schedule Widget. The Line Under It Is The Follow Link.</p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#0b1a2e', padding: 16 }}>{VENUE}</pre>
      </section>
      <section>
        <h2>Home Game Invite Embed</h2>
        <p>Public Home Games Can Share This Invite Card. Private Games Stay Off This Page.</p>
        <pre style={{ whiteSpace: 'pre-wrap', background: '#0b1a2e', padding: 16 }}>{HOME}</pre>
      </section>
    </Round2PublicPage>
  );
}
