/**
 * Short Vanity URL Redirect for Home Games:
 * https://smarter.poker/g/<slug> -> /hub/home-games/<slug>?utm_source=table_tent
 * Privacy invariant: redirects only; public page enforces visibility/pause/404.
 */
export async function getServerSideProps(context) {
  const rawSlug = String(context.params?.slug || '').trim();
  const safeSlug = rawSlug.replace(/[^a-zA-Z0-9-_]/g, '').slice(0, 120);
  if (!safeSlug) {
    return {
      redirect: {
        destination: '/hub/home-games',
        permanent: false,
      },
    };
  }
  return {
    redirect: {
      destination: `/hub/home-games/${encodeURIComponent(safeSlug)}?utm_source=table_tent`,
      permanent: false,
    },
  };
}

export default function HomeGameShortRedirect() {
  return null;
}
