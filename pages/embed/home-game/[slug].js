import React from 'react';
import Head from 'next/head';

export async function getServerSideProps({ params, req, res }) {
  const slug = String(params?.slug || '').trim();
  if (!slug) return { notFound: true };
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'smarter.poker').split(',')[0];
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  try {
    const apiRes = await fetch(`${proto}://${host}/api/public/home-games/${encodeURIComponent(slug)}`);
    if (apiRes.status === 404) return { notFound: true };
    if (!apiRes.ok) {
      res.statusCode = 503;
      return { props: { game: null } };
    }
    const json = await apiRes.json();
    const page = json?.data?.page;
    const group = json?.data?.group;
    if (!page?.name) return { notFound: true };
    if (group?.is_private) return { notFound: true };
    return {
      props: {
        game: {
          slug,
          name: page.name,
          city: page.city || '',
          state: page.state || '',
        },
      },
    };
  } catch (_) {
    res.statusCode = 503;
    return { props: { game: null } };
  }
}

export default function HomeGameInviteEmbed({ game }) {
  const href = game ? `https://smarter.poker/hub/home-games/${encodeURIComponent(game.slug)}` : 'https://smarter.poker/hub/home-games';
  return (
    <>
      <Head>
        <title>{game ? `${game.name} Invite` : 'Home Game Invite'}</title>
        <meta name="robots" content="noindex, follow" />
      </Head>
      <main style={{ fontFamily: 'Inter, Arial, sans-serif', background: '#06101f', color: '#e8eef7', padding: 16 }}>
        <h1 style={{ fontSize: 22, marginTop: 0 }}>{game ? game.name : 'Home Game Invite'}</h1>
        {game ? <p>{[game.city, game.state].filter(Boolean).join(', ')}</p> : <p>This Invite Is Unavailable Right Now.</p>}
        <p>
          <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: '#7dd3fc' }}>
            Find Us On Smarter.Poker
          </a>
        </p>
      </main>
    </>
  );
}
